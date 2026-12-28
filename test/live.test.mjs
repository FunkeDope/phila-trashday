import assert from 'node:assert/strict';
import { test } from 'node:test';

import { RELAY_URL } from '../site/alerts/oem.js';
import { applyClosures, readLive } from '../site/live.js';

const pickup = (date, extra = {}) => ({ id: `${date}-primary`, date, scheduled_date: date, moved: false, slot: 'primary', kinds: ['trash'], ...extra });

test('a closure marks the pickups it covers, and only those', () => {
  const schedule = { collections: [pickup('2026-07-16'), pickup('2026-07-17'), pickup('2026-07-18')] };
  const out = applyClosures(schedule, [{ id: 'oem-1', kind: 'suspended', from: '2026-07-17', to: '2026-07-17', sentAt: '2026-07-17T09:31:00Z' }]);
  assert.deepEqual(out.collections.map((c) => [c.date, c.status, c.closure_id]), [
    ['2026-07-16', undefined, undefined], ['2026-07-17', 'suspended', 'oem-1'], ['2026-07-18', undefined, undefined]]);
});

test('a suspension outranks a newer possible closure, and live closures replace the build’s', () => {
  const schedule = { collections: [pickup('2026-01-26', { status: 'possible', closure_id: 'old' }), pickup('2026-02-02', { status: 'suspended', closure_id: 'gone' })] };
  const out = applyClosures(schedule, [
    { id: 'snow', kind: 'possible', from: '2026-01-24', to: '2026-02-01', sentAt: '2026-01-25T12:00:00Z' },
    { id: 'stop', kind: 'suspended', from: '2026-01-26', to: '2026-01-26', sentAt: '2026-01-24T12:00:00Z' },
  ]);
  assert.deepEqual(out.collections.map((c) => [c.status, c.closure_id]), [['suspended', 'stop'], [undefined, undefined]]);
});

test('the live check reads the relay, and fails rather than report no closures', async () => {
  let asked = '';
  const ok = async (url) => {
    asked = url;
    return new Response(JSON.stringify({ data: [{ notificationId: 1, title: 'Trash suspended today', notificationSendDate: Date.parse('2026-07-17T13:31:00Z') }] }));
  };
  const got = await readLive(Date.parse('2026-07-17T14:00:00Z'), ok);
  assert.equal(asked, RELAY_URL);
  assert.equal(got.sources.oem.lastSuccessAt, '2026-07-17T14:00:00.000Z');
  assert.deepEqual(got.closures.map((c) => [c.kind, c.from, c.to]), [['suspended', '2026-07-17', '2026-07-17']]);
  await assert.rejects(readLive(Date.now(), async () => new Response('{"data":[]}')));
  await assert.rejects(readLive(Date.now(), async () => new Response('nope', { status: 502 })));
});
