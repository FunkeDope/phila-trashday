import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addressesAt, parseQuery, recordsQuery, Suggester } from '../../site/address/suggest.js';

// Written the way the city's records are.
const records = [
  '1500-10 N BROAD ST', '1500 S BROAD ST', '1500 N 2ND ST', '1500 N 18TH ST', '1500 S 18TH ST', '1500R N 18TH ST',
  '1500 N SAINT BERNARD ST', '1500 MCKEAN ST', '1500 W SOMERSET ST', '1500 SOUTH ST', '1500 SPRUCE ST',
  '1500 OLD YORK RD', '1500 1/2 SHURS LN', '1498-02 RACE ST', '1484-98 VINE ST',
];

const answer = (rows, status = 200) => async () => new Response(JSON.stringify({ rows: rows.map((location) => ({ location })) }), { status });
const search = (query, rows = records) => new Suggester(answer(rows)).suggest(query);

test('a query needs a number and a space', () => {
  assert.equal(parseQuery('1500'), null);
  assert.equal(parseQuery('broad st'), null);
  assert.deepEqual(parseQuery('1500 '), { number: 1500, suffix: '', street: '' });
  assert.deepEqual(parseQuery('1500-10 n br'), { number: 1500, suffix: '', street: 'n br' });
  assert.deepEqual(parseQuery('1500r 18th'), { number: 1500, suffix: 'R', street: '18th' });
  assert.deepEqual(parseQuery('149 1/2 shurs'), { number: 149, suffix: ' 1/2', street: 'shurs' });
});

test('the query covers ranges that could include the number', () => {
  const sql = recordsQuery(1504);
  assert.match(sql, /house_number = '1504'/);
  assert.match(sql, /'1502','1500',/);
  assert.match(sql, /'1406'\)/);
  assert.doesNotMatch(sql, /'1503'/);
  assert.doesNotMatch(recordsQuery(1), / OR /);
});

test('ranges include the numbers inside them', () => {
  assert.deepEqual(addressesAt(1504, ['1500-10 N BROAD ST', '1500-02 RACE ST']).map((a) => a.address), ['1504 N BROAD ST']);
  assert.deepEqual(addressesAt(1502, ['1498-02 RACE ST']).map((a) => a.address), ['1502 RACE ST']);
  assert.deepEqual(addressesAt(5305, ['5301R-23 BELFIELD AVE']).map((a) => a.address), ['5305 BELFIELD AVE']);
});

test('nothing is left out', async () => {
  const many = Array.from({ length: 300 }, (_, i) => `1500 N ${i + 1}TH ST`);
  assert.equal((await search('1500 n', many)).length, 300);
  assert.equal((await search('1500 ')).length, records.length - 1);
});

for (const [query, want] of [
  ['1500 n broad', ['1500 N BROAD ST']],
  ['1500 North Broad Street', ['1500 N BROAD ST']],
  ['1500 broad', ['1500 N BROAD ST', '1500 S BROAD ST']],
  ['1500 18th st', ['1500 N 18TH ST', '1500R N 18TH ST', '1500 S 18TH ST']],
  ['1500 18th stre', ['1500 N 18TH ST', '1500R N 18TH ST', '1500 S 18TH ST']],
  ['1500r 18th', ['1500R N 18TH ST']],
  ['1500 n st. bernard', ['1500 N SAINT BERNARD ST']],
  ['1500 st bern', ['1500 N SAINT BERNARD ST']],
  ['1500 bernard', ['1500 N SAINT BERNARD ST']],
  ['1500 mckean', ['1500 MCKEAN ST']],
  ['1500 mc kean', ['1500 MCKEAN ST']],
  ['1500 york road', ['1500 OLD YORK RD']],
  ['1500 south st', ['1500 SOUTH ST']],
  ['1500 1/2 shurs', ['1500 1/2 SHURS LN']],
  // The records have no direction for these, or another one.
  ['1500 n mck', ['1500 MCKEAN ST']],
  ['1500 n old york', ['1500 OLD YORK RD']],
  ['1500 n somerset st', ['1500 W SOMERSET ST']],
  ['1500 s sp', ['1500 SPRUCE ST']],
  ['1500 vine', []],
  ['1500 n broad st, philadelphia, pa 19121', ['1500 N BROAD ST']],
]) {
  test(`"${query}" suggests ${want.length > 0 ? want.join(', ') : 'nothing'}`, async () => {
    assert.deepEqual(await search(query), want);
  });
}

test('streets that start with the words come first, in number order', async () => {
  assert.deepEqual((await search('1500 n')).slice(0, 4), ['1500 N 2ND ST', '1500 N 18TH ST', '1500R N 18TH ST', '1500 N BROAD ST']);
  // Then S 18TH, whose direction was typed, before any later word.
  assert.deepEqual((await search('1500 s')).slice(0, 2), ['1500 S 18TH ST', '1500 S BROAD ST']);
});

test('each number is loaded once, and again after a failure', async () => {
  let calls = 0;
  const suggester = new Suggester(async (...args) => {
    calls++;
    return answer(records, calls === 1 ? 503 : 200)(...args);
  }, [0]);
  await assert.rejects(suggester.suggest('1500 n'));
  await suggester.suggest('1500 n');
  await suggester.suggest('1500 n b');
  assert.equal(calls, 2);
  assert.equal(await suggester.suggest('1500'), null);
  assert.equal(calls, 2);
});

test('a slow or failed answer is asked for again', async () => {
  for (const first of [answer(records, 400), () => new Promise(() => {})]) {
    let calls = 0;
    const suggester = new Suggester((...args) => {
      calls++;
      return calls === 1 ? first(...args) : answer(records)(...args);
    }, [0, 5, 10_000]);
    assert.ok((await suggester.suggest('1500 n')).length > 0);
    assert.equal(calls, 2);
  }
});
