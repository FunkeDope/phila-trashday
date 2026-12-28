import assert from 'node:assert/strict';
import { test } from 'node:test';

// search.js reads the page when it's used, and screen.js once, when it loads.
globalThis.document = { querySelector: () => null };
const { finder } = await import('../../site/page/search.js');

const find = ({ suggest, ask = async () => [], askSimilar = async () => [], isCurrent = () => true }) => (
  finder({ suggest }, { ask, askSimilar, wait: 0 })('1 main street', isCurrent));
const fails = (message) => async () => { throw new Error(message); };

test('the records’ addresses are used if there are any, without asking further', async () => {
  const ask = () => assert.fail('asked');
  assert.deepEqual(await find({ suggest: async () => ['1 MAIN ST'], ask }), ['1 MAIN ST']);
  assert.equal(await find({ suggest: async () => null, ask }), null, 'not enough typed');
});

test('the lookup is asked for what the records don’t have', async () => {
  const asked = [];
  const ask = async (address) => {
    asked.push(address);
    return Array.from({ length: 12 }, (_, i) => ({ address: `${i} MAIN ST` }));
  };
  assert.equal((await find({ suggest: async () => [], ask })).length, 10);
  assert.deepEqual(asked, ['1 MAIN ST']);
  assert.deepEqual(await find({ suggest: fails('Carto'), askSimilar: async () => [{ address: 'B' }] }), ['B']);
});

test('nothing more is asked once something else is typed', async () => {
  assert.equal(await find({ suggest: async () => [], ask: () => assert.fail('asked'), isCurrent: () => false }), null);
});

test('no matches is only said when both answered', async () => {
  assert.deepEqual(await find({ suggest: async () => [] }), []);
  await assert.rejects(find({ suggest: fails('Carto') }), /Carto/);
  await assert.rejects(find({ suggest: async () => [], ask: fails('AIS') }), /AIS/);
});
