import assert from 'node:assert/strict';
import { test } from 'node:test';

import { lookup, lookupSimilar, parseProperties } from '../../site/address/ais.js';

const features = (...rows) => ({
  features: rows.map(([street_address, rubbish_recycle_day, secondary_rubbish_day = null]) => (
    { properties: { street_address, rubbish_recycle_day, secondary_rubbish_day } })),
});

test('an address that leaves out its direction has several matches', () => {
  // The city's answer for 1500 BROAD ST.
  const body = features(['1500 N BROAD ST', 'MON', 'THU'], ['1500 S BROAD ST', 'WED', 'SAT']);
  assert.deepEqual(parseProperties(body, '1500 BROAD ST'), [
    { address: '1500 N BROAD ST', days: 'mon-thu' },
    { address: '1500 S BROAD ST', days: 'wed-sat' },
  ]);
});

test('an exact match outranks its units', () => {
  const body = features(['1 S BROAD ST', 'WED', 'SAT'], ['1 S BROAD ST FL 12 FL', 'WED', 'SAT']);
  assert.deepEqual(parseProperties(body, '1 S BROAD ST'), [{ address: '1 S BROAD ST', days: 'wed-sat' }]);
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
  assert.deepEqual(await lookupSimilar('1216 N PENNOCK ST', fetchFn), [{ address: '1216 PENNOCK ST', days: 'mon-thu' }]);
  assert.deepEqual(await lookupSimilar('1216 PENNOCK ST', fetchFn), []);
  assert.deepEqual(await lookupSimilar('800 N ST', fetchFn), []);
  assert.deepEqual(asked, ['1216 PENNOCK ST']);
});
