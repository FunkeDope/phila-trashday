import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SOURCES } from '../site/explain.js';
import { addMonths, buildModel, daysFrom, monthFrom, weekOf } from '../site/model.js';

const primary = (scheduled_date, rest = {}) => ({
  date: scheduled_date, scheduled_date, moved: false, slot: 'primary', kinds: ['trash', 'recycling'], ...rest,
});

// 1216 Palethorp St, collected on Fridays and Tuesdays, over New Year's.
const data = {
  address: '1216 PALETHORP ST',
  days: 'fri-tue',
  warning: '',
  primary_day: 'Friday',
  secondary_day: 'Tuesday',
  holidays: [{ date: '2026-12-25', name: 'Christmas Day' }, { date: '2027-01-01', name: "New Year's Day" }],
  collections: [
    primary('2026-12-25', { date: '2026-12-26', moved: true }),
    primary('2027-01-01', { date: '2027-01-02', moved: true }),
    primary('2027-01-05', { slot: 'secondary', kinds: ['trash'] }),
    primary('2027-01-08'),
  ],
  skipped: [{ date: '2026-12-29', holiday: "New Year's Day" }],
};
const closures = (list = []) => ({ sources: { oem: { lastSuccessAt: '2026-12-28T00:15:00Z' } }, closures: list });
const build = (changes = {}, file = closures(), today = '2026-12-27') => (
  buildModel({ data: { ...data, ...changes }, closures: file, now: Date.parse('2026-12-28T00:30:00Z'), today }));

test('the next pickup, and what it replaces', () => {
  const m = build();
  assert.equal(m.address, '1216 Palethorp St');
  assert.deepEqual([m.next.date, m.next.long, m.next.relative, m.next.state], ['2027-01-02', 'Saturday, January 2', 'in 6 days', 'moved']);
  assert.equal(m.next.usual.date, '2027-01-01');
  assert.equal(m.next.reason.source, SOURCES.holidays);
  assert.deepEqual(m.missed.map((p) => [p.date, p.state, p.kinds, p.holiday]), [['2026-12-29', 'canceled', [], "New Year's Day"]]);
  assert.equal(m.next.holiday, "New Year's Day");
  assert.deepEqual([m.goesOut.date, m.goesOut.isTonight], ['2027-01-01', false]);
  // Each pickup that will happen has its own evening.
  assert.deepEqual(m.pickups.map((p) => p.goesOut?.date ?? null), [null, '2027-01-01', '2027-01-04', '2027-01-07']);
  // Past pickups are gone.
  assert.equal(m.pickups.length, 4);
});

test('tonight, tomorrow and today', () => {
  const eve = build({}, closures(), '2027-01-01');
  assert.deepEqual([eve.next.relative, eve.goesOut.isTonight, eve.missed.length], ['tomorrow', true, 0]);
  assert.equal(build({}, closures(), '2027-01-02').next.relative, 'today');
});

test('a suspended pickup is missed, not next', () => {
  const collections = [primary('2027-01-01', { status: 'suspended', closure_id: 'oem-1' }), primary('2027-01-08')];
  const m = build({ collections, skipped: [] }, closures([{ id: 'oem-1', title: 'Trash suspended', url: 'https://example.com/a' }]));
  assert.equal(m.next.date, '2027-01-08');
  assert.deepEqual(m.missed.map((p) => p.state), ['suspended']);
  assert.deepEqual(m.missed[0].alert, { text: 'Suspended. No new date yet.', title: 'Trash suspended', url: 'https://example.com/a' });
});

test('a regular pickup cites the address record', () => {
  const m = build({ collections: [primary('2027-01-08')], skipped: [] });
  assert.equal(m.next.reason.text, 'Regular Friday pickup.');
  assert.match(m.next.reason.source.url, /1216%20PALETHORP%20ST$/);
});

test('twice a week follows the address record', () => {
  assert.equal(build().twice.isEligible, true);
  const once = build({ secondary_day: undefined });
  assert.equal(once.twice.isEligible, false);
  assert.equal(once.normal.second, null);
  assert.match(once.twice.answer, /^No\./);
});

test('nothing ahead, and closures that couldn’t be read', () => {
  const m = build({ collections: [], skipped: [] }, null);
  assert.equal(m.next, null);
  assert.equal(m.goesOut, null);
  assert.deepEqual([m.closures.isKnown, m.closures.text], [false, 'Closure status unknown.']);
});

test('each day says what happens on it', () => {
  const marks = daysFrom(build(), '2026-12-27', 14).map((d) => [
    d.day, d.away, d.pickup?.state ?? '', d.goesOut?.date ?? '', d.holiday,
  ]).filter(([, , ...what]) => what.some(Boolean));
  assert.deepEqual(marks, [
    [29, 2, 'canceled', '', ''],
    [1, 5, '', '2027-01-02', "New Year's Day"],
    [2, 6, 'moved', '', ''],
    [4, 8, '', '2027-01-05', ''],
    [5, 9, 'regular', '', ''],
    [7, 11, '', '2027-01-08', ''],
    [8, 12, 'regular', '', ''],
  ]);
});

test('a month has only the weeks that aren’t over', () => {
  const december = monthFrom(build(), '2026-12');
  assert.equal(december.name, 'December 2026');
  assert.deepEqual(december.weeks.map((week) => week.map((d) => d.day)), [[27, 28, 29, 30, 31, 1, 2]]);
  assert.deepEqual(december.weeks[0].map((d) => d.isOutside), [false, false, false, false, false, true, true]);
  const january = monthFrom(build(), '2027-01');
  assert.deepEqual([january.weeks.length, january.weeks[0][0].date, january.weeks.at(-1)[0].date], [6, '2026-12-27', '2027-01-31']);
  // February 2026 starts on a Sunday and fills four weeks exactly.
  assert.equal(monthFrom(build({}, closures(), '2026-02-01'), '2026-02').weeks.length, 4);
  assert.deepEqual([addMonths('2026-12', 1), addMonths('2027-01', -1), addMonths('2026-01', 14)], ['2027-01', '2026-12', '2027-03']);
});

test('weeks start on Sunday', () => {
  assert.deepEqual([weekOf('2027-01-02')[0], weekOf('2027-01-02')[6], weekOf('2027-01-03')[0]], ['2026-12-27', '2027-01-02', '2027-01-03']);
});
