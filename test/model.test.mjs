import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';

import { DESIGNS } from '../site/designs/index.js';
import { SOURCES } from '../site/explain.js';
import { buildModel, weekOf } from '../site/model.js';

const primary = (scheduled_date, rest = {}) => ({
  date: scheduled_date, scheduled_date, moved: false, slot: 'primary', kinds: ['trash', 'recycling'], ...rest,
});

// 1216 Palethorp St, collected on Fridays and Tuesdays, over New Year's.
const data = {
  address: '1216 PALETHORP ST',
  days: 'fri-tue',
  centerCity: false,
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
  assert.deepEqual(m.missed.map((p) => [p.date, p.state, p.kinds]), [['2026-12-29', 'canceled', []]]);
  assert.deepEqual([m.goesOut.date, m.goesOut.from, m.goesOut.until, m.goesOut.isTonight], ['2027-01-01', '5 PM', '7 AM', false]);
  // Each pickup that will happen has its own window.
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
  assert.deepEqual(m.missed[0].alert, { text: 'Collection suspended. New date not announced.', title: 'Trash suspended', url: 'https://example.com/a' });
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

test('weeks start on Sunday', () => {
  assert.deepEqual([weekOf('2027-01-02')[0], weekOf('2027-01-02')[6], weekOf('2027-01-03')[0]], ['2026-12-27', '2027-01-02', '2027-01-03']);
});

test('every design in the menu has its files', () => {
  for (const { id } of DESIGNS) {
    for (const file of ['design.js', 'style.css']) {
      assert.ok(existsSync(new URL(`../site/designs/${id}/${file}`, import.meta.url)), `${id}/${file}`);
    }
  }
});
