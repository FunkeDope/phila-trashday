import assert from 'node:assert/strict';
import { test } from 'node:test';

import { sameLookup, Store } from '../../site/page/store.js';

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
  const shown = { address: 'A', days: 'fri-tue', at: 5, collections: [] };
  assert.ok(sameLookup(shown, { address: 'A', days: 'fri-tue' }));
  assert.ok(!sameLookup(shown, { address: 'A', days: 'fri' }), 'the second day was dropped');
  assert.ok(!sameLookup(shown, { address: 'A UNIT 2', days: 'fri-tue' }));
  assert.ok(!sameLookup(shown, { address: 'A', days: '' }), 'the city lists no day now');
});

test('the page works without storage', () => {
  const blocked = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  for (const store of [new Store(null), new Store(blocked, blocked)]) {
    assert.equal(store.first, '');
    assert.deepEqual(store.saved, []);
    assert.equal(store.add('A', ''), false);
    store.remember({ address: 'A', days: 'tue' }, 1);
    store.forget('A');
    assert.equal(store.recall('A'), undefined);
    store.view('A');
    store.design = 'curb';
    store.alarm = 'off';
    assert.deepEqual([store.design, store.alarm], ['', '']);
  }
});

test('a new visit opens the address set to open first, and a reload the one on screen', () => {
  const storage = memory();
  const tab = new Store(storage, memory());
  assert.equal(tab.first, '');
  tab.view('A');
  assert.equal(new Store(storage, memory()).first, 'A', 'with nothing saved, the last one looked at');
  tab.add('HOME', 'Home');
  tab.view('B');
  assert.equal(tab.first, 'B');
  assert.equal(new Store(storage, memory()).first, 'HOME');
  tab.remove('HOME');
  assert.equal(new Store(storage, memory()).first, 'B');
});

test('what isn\'t a list of addresses is ignored', () => {
  for (const junk of ['{', '{"address":"A"}', '[null, 1, "A", {"label":"x"}]']) {
    const storage = memory();
    storage.setItem('phila-trashday.saved', junk);
    storage.setItem('phila-trashday.lookups', junk);
    const store = new Store(storage);
    assert.deepEqual(store.saved, []);
    assert.equal(store.recall('A'), undefined);
    store.remember({ address: 'A', days: 'tue' }, 1);
    assert.equal(store.recall('A').days, 'tue');
  }
});

test('the reminder and design are kept', () => {
  const storage = memory();
  const store = new Store(storage);
  store.alarm = '19:00';
  store.design = 'curb';
  assert.deepEqual([new Store(storage).alarm, new Store(storage).design], ['19:00', 'curb']);
});
