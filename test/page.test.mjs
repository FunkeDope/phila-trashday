import assert from 'node:assert/strict';
import { test } from 'node:test';

import { displayAddress, normalizeAddress } from '../site/address.js';
import { lookup, lookupSimilar, parseProperties } from '../site/ais.js';
import { sameLookup, Store } from '../site/saved.js';
import { checkedNote, closureNotice, today, webLink } from '../site/status.js';

const features = (...rows) => ({
  features: rows.map(([street_address, rubbish_recycle_day, secondary_rubbish_day = null]) => (
    { properties: { street_address, rubbish_recycle_day, secondary_rubbish_day } })),
});

test('addresses are written the way the city does', () => {
  assert.equal(normalizeAddress(' 1830 fitzwater  Street '), '1830 FITZWATER ST');
  assert.equal(normalizeAddress('1100 south 9th st.'), '1100 S 9TH ST');
  assert.equal(displayAddress('1100 S 9TH ST'), '1100 S 9th St');
  assert.equal(normalizeAddress('800 North Street'), '800 NORTH ST');
  assert.equal(normalizeAddress('800 north broad street'), '800 N BROAD ST');
});

test('an address that leaves out its direction has several matches', () => {
  // The city's answer for 1500 BROAD ST.
  const body = features(['1500 N BROAD ST', 'MON', 'THU'], ['1500 S BROAD ST', 'WED', 'SAT']);
  assert.deepEqual(parseProperties(body, '1500 BROAD ST'), [
    { address: '1500 N BROAD ST', days: 'mon-thu', centerCity: false },
    { address: '1500 S BROAD ST', days: 'wed-sat', centerCity: false },
  ]);
});

test('an exact match outranks its units', () => {
  const body = features(['1 S BROAD ST', 'WED', 'SAT'], ['1 S BROAD ST FL 12 FL', 'WED', 'SAT']);
  assert.deepEqual(parseProperties(body, '1 S BROAD ST'), [{ address: '1 S BROAD ST', days: 'wed-sat', centerCity: false }]);
});

test('days without a second pickup, or none at all', () => {
  assert.equal(parseProperties(features(['A', 'TUE']), 'A')[0].days, 'tue');
  assert.equal(parseProperties(features(['A', 'TUE', 'TUE']), 'A')[0].days, 'tue');
  assert.equal(parseProperties(features(['A', null]), 'A')[0].days, '');
  assert.deepEqual(parseProperties({}, 'A'), []);
});

test('lookup tells an unknown address from a failure', async () => {
  const answer = (status, body = {}) => async () => new Response(JSON.stringify(body), { status });
  assert.deepEqual(await lookup('9999 FAKE ST', answer(404)), []);
  await assert.rejects(lookup('1 MAIN ST', answer(503)), /503/);
  assert.equal((await lookup('A', answer(200, features(['A', 'TUE']))))[0].days, 'tue');
});

test('an unknown address is tried without its direction', async () => {
  const asked = [];
  const fetchFn = async (url) => {
    asked.push(decodeURIComponent(url.split('/').at(-1)));
    return new Response(JSON.stringify(features(['1216 PENNOCK ST', 'MON', 'THU'])));
  };
  assert.deepEqual(await lookupSimilar('1216 N PENNOCK ST', fetchFn), [{ address: '1216 PENNOCK ST', days: 'mon-thu', centerCity: false }]);
  assert.deepEqual(await lookupSimilar('1216 PENNOCK ST', fetchFn), []);
  assert.deepEqual(await lookupSimilar('800 N ST', fetchFn), []);
  assert.deepEqual(asked, ['1216 PENNOCK ST']);
});

function memory() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
}

test('saved addresses keep one default', () => {
  const store = new Store(memory());
  assert.ok(store.add('A', '  My   home '));
  store.add('B', '');
  store.add('A', 'again');
  assert.deepEqual(store.saved, [
    { address: 'A', label: 'My home', default: true },
    { address: 'B', label: '', default: false },
  ]);
  store.makeDefault('B');
  assert.deepEqual(store.saved.map((a) => a.default), [false, true]);
  store.remove('B');
  assert.deepEqual(store.saved.map((a) => [a.address, a.default]), [['A', true]]);
});

test('lookups are remembered, newest first and only so many', () => {
  const store = new Store(memory());
  for (let i = 0; i < 25; i++) {
    store.remember({ address: `${i} MAIN ST`, days: 'tue' }, i);
  }
  assert.equal(store.recall('0 MAIN ST'), undefined);
  assert.deepEqual(store.recall('24 MAIN ST'), { address: '24 MAIN ST', days: 'tue', at: 24 });
});

test('a lookup is forgotten once the city says something else, and only that one', () => {
  const store = new Store(memory());
  store.remember({ address: 'A', days: 'tue' }, 1);
  store.remember({ address: 'B', days: 'wed' }, 2);
  store.forget('A');
  store.forget('NEVER LOOKED UP');
  assert.equal(store.recall('A'), undefined);
  assert.deepEqual(store.recall('B'), { address: 'B', days: 'wed', at: 2 });
});

test('a remembered lookup matches the city\'s answer only if the page would show the same', () => {
  // What's remembered has the time it was looked up, and the schedule on
  // screen has much more; neither matters.
  const shown = { address: 'A', days: 'fri-tue', centerCity: false, at: 5, collections: [] };
  assert.ok(sameLookup(shown, { address: 'A', days: 'fri-tue', centerCity: false }));
  assert.ok(sameLookup({ address: 'A', days: 'fri-tue' }, { address: 'A', days: 'fri-tue', centerCity: false }), 'an older lookup has no Center City flag');
  assert.ok(!sameLookup(shown, { address: 'A', days: 'fri', centerCity: false }), 'the second day was dropped');
  assert.ok(!sameLookup(shown, { address: 'A', days: 'fri-tue', centerCity: true }), 'Center City has other hours');
  assert.ok(!sameLookup(shown, { address: 'A UNIT 2', days: 'fri-tue', centerCity: false }));
  assert.ok(!sameLookup(shown, { address: 'A', days: '', centerCity: false }), 'the city lists no day now');
});

test('the page works without storage', () => {
  const blocked = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  for (const store of [new Store(null), new Store(blocked)]) {
    assert.equal(store.current, '');
    assert.deepEqual(store.saved, []);
    assert.equal(store.add('A', ''), false);
    store.remember({ address: 'A', days: 'tue' }, 1);
    store.forget('A');
    assert.equal(store.recall('A'), undefined);
    store.current = 'A';
  }
});

test('old or missing closures are unknown', () => {
  const now = Date.parse('2026-07-17T14:00:00Z');
  const file = (lastSuccessAt) => ({ sources: { oem: { lastSuccessAt } } });
  assert.deepEqual(checkedNote(file('2026-07-17T13:45:00Z'), now), { known: true, text: 'Closures last checked Jul 17, 9:45 AM.' });
  assert.deepEqual(checkedNote(file('2026-07-17T11:59:00Z'), now), { known: false, text: 'Closure status unknown. Last checked Jul 17, 7:59 AM.' });
  assert.equal(checkedNote(file(null), now).known, false);
  assert.equal(checkedNote(null, now).text, 'Closure status unknown.');
});

test('a closure notice names its source', () => {
  const file = { closures: [{ id: 'oem-1', title: 'Trash suspended', url: 'https://example.com/a' }] };
  assert.equal(closureNotice({}, file), null);
  assert.deepEqual(closureNotice({ status: 'suspended', closure_id: 'oem-1' }, file), {
    text: 'Collection suspended. New date not announced.', title: 'Trash suspended', url: 'https://example.com/a',
  });
  // The schedule's status still shows if closures.json didn't load.
  assert.deepEqual(closureNotice({ status: 'possible', closure_id: 'oem-1' }, null), {
    text: 'Collection may be delayed or suspended.', title: '', url: '',
  });
});

test('only web links are kept', () => {
  assert.equal(webLink('https://bit.ly/x'), 'https://bit.ly/x');
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'bit.ly/x', '', undefined]) {
    assert.equal(webLink(bad), '');
  }
});

test("today is Philadelphia's date", () => {
  // 11 PM on July 17 there is already July 18 in UTC.
  const d = today(Date.parse('2026-07-18T03:00:00Z'));
  assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate()], [2026, 6, 17]);
});
