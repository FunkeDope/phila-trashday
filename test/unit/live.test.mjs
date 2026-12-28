import assert from 'node:assert/strict';
import { test } from 'node:test';

import { RELAY_URL } from '../../site/alerts/oem.js';
import { applyClosures, readLive, shareLive } from '../../site/schedule/live.js';
import { buildModel, showsSame } from '../../site/schedule/model.js';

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

test('a pickup the City gave a new date keeps it', () => {
  const moved = pickup('2026-07-18', { status: 'rescheduled', closure_id: 'oem-1' });
  const out = applyClosures({ collections: [moved] }, [{ id: 'oem-2', kind: 'possible', from: '2026-07-18', to: '2026-07-18', sentAt: '2026-07-17T09:31:00Z' }]);
  assert.deepEqual(out.collections, [moved]);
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

test('one reading of the alerts serves every address for a while, and a failed one is tried again', async () => {
  const MINUTE = 60 * 1000;
  let answer = () => Promise.reject(new Error('relay down'));
  const asked = [];
  const live = shareLive(5 * MINUTE, (now) => {
    asked.push(now);
    return answer(now);
  });

  // The page draws without waiting: there's no value until the answer is in.
  const failed = live(0);
  assert.equal(failed.value, null);
  assert.equal(live(1), failed, 'an address looked up meanwhile shares the check');
  await assert.rejects(failed.promise);
  assert.equal(failed.value, null);

  answer = (now) => Promise.resolve({ closures: [], generatedAt: now });
  const first = live(2);
  assert.notEqual(first, failed, 'a check that failed is made again');
  assert.equal(first.value, null);
  assert.deepEqual(await first.promise, { closures: [], generatedAt: 2 });
  assert.deepEqual(first.value, { closures: [], generatedAt: 2 }, 'the next address is drawn with it at once');
  assert.equal(live(5 * MINUTE), first);
  assert.notEqual(live(5 * MINUTE + 3), first, 'too old to go on using');
  assert.deepEqual(asked, [0, 2, 5 * MINUTE + 3]);
});

test('a failed check doesn\'t undo the one made after it', async () => {
  let fail;
  const answers = [new Promise((_, reject) => { fail = reject; }), Promise.resolve({ closures: [] })];
  const live = shareLive(10, () => answers.shift());
  const slow = live(0);
  const next = live(11);
  fail(new Error('timed out'));
  await assert.rejects(slow.promise);
  await next.promise;
  assert.equal(live(12), next);
});

// Mondays in January, with the model the page would build for them.
const mondays = { address: '100 TEST ST', days: 'mon', warning: '', primary_day: 'Monday', holidays: [], skipped: [],
  collections: [pickup('2027-01-04', { kinds: ['trash', 'recycling'] }), pickup('2027-01-11', { kinds: ['trash', 'recycling'] })] };
const checked = (lastSuccessAt, closures = []) => ({ sources: { oem: { lastSuccessAt } }, closures });
const model = (file, now = '2027-01-04T15:00:00Z') => buildModel({
  data: file ? applyClosures(mondays, file.closures) : mondays, closures: file, now: Date.parse(now), today: '2027-01-04',
});

test('newer alerts that say the same don\'t redraw the page', () => {
  const published = checked('2027-01-04T14:50:00Z');
  const fresh = checked('2027-01-04T15:00:00Z');
  assert.notEqual(model(published).closures.text, model(fresh).closures.text, 'only the time they were checked differs');
  assert.ok(showsSame(model(published), model(fresh)));
  // An old closure that touches none of this address's pickups.
  const july = { id: 'oem-1', kind: 'suspended', from: '2026-07-17', to: '2026-07-17', sentAt: '2026-07-17T09:31:00Z' };
  assert.ok(showsSame(model(published), model(checked('2027-01-04T15:00:00Z', [july]))));
});

test('alerts that change a pickup, or what\'s known, do redraw it', () => {
  const published = checked('2027-01-04T14:50:00Z');
  const today = { id: 'oem-2', kind: 'suspended', from: '2027-01-04', to: '2027-01-04', title: 'Trash suspended today', sentAt: '2027-01-04T14:55:00Z' };
  const suspended = checked('2027-01-04T15:00:00Z', [today]);
  assert.ok(!showsSame(model(published), model(suspended)), 'today\'s pickup is suspended');
  assert.ok(!showsSame(model(suspended), model(checked('2027-01-04T15:00:00Z', [{ ...today, title: 'Collections suspended citywide' }]))), 'the alert it links to changed');
  assert.ok(!showsSame(model(null), model(published)), 'the published copy didn\'t load, then the alerts did');
  // A published copy too old to trust says so on the page, with its time.
  const stale = checked('2027-01-04T09:00:00Z');
  assert.ok(!showsSame(model(stale), model(published)));
  assert.ok(!showsSame(model(stale), model(checked('2027-01-04T10:00:00Z'))), 'still unknown, but the time shown changed');
});
