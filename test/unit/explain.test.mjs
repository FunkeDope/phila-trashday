import assert from 'node:assert/strict';
import { test } from 'node:test';

import { explain, recordSource, SOURCES } from '../../site/schedule/explain.js';

const holidays = [
  { date: '2026-11-26', name: 'Thanksgiving' }, { date: '2026-11-27', name: 'Thanksgiving Friday' },
  { date: '2027-01-01', name: "New Year's Day" }, { date: '2027-01-18', name: 'Martin Luther King, Jr. Day' },
];
const pickup = (scheduled_date, date, rest = {}) => ({ scheduled_date, date, moved: date !== scheduled_date, slot: 'primary', ...rest });

const data = { address: '1 S BROAD ST', holidays };

test('a moved pickup names its holiday and the rule', () => {
  assert.deepEqual(explain(pickup('2027-01-01', '2027-01-02'), data), { source: SOURCES.holidays, holiday: "New Year's Day" });
  // The holiday is earlier in the week, not on the usual day.
  assert.equal(explain(pickup('2027-01-20', '2027-01-21'), data).holiday, 'Martin Luther King, Jr. Day');
});

test('Thanksgiving moves pickups two days, for both holidays', () => {
  for (const [from, to] of [['2026-11-26', '2026-11-28'], ['2026-11-27', '2026-11-29']]) {
    assert.deepEqual(explain(pickup(from, to), data), { source: SOURCES.thanksgiving, holiday: 'Thanksgiving and Thanksgiving Friday' });
  }
});

test('a canceled second pickup names the holiday that week', () => {
  assert.deepEqual(explain({ skipped: true, date: '2026-12-29', holiday: "New Year's Day" }, data), { source: SOURCES.twice, holiday: "New Year's Day" });
});

test('regular pickups cite the address record, and ones the City moved nothing', () => {
  assert.deepEqual(explain(pickup('2027-01-08', '2027-01-08'), data), { source: recordSource('1 S BROAD ST'), holiday: null });
  assert.deepEqual(explain(pickup('2027-01-05', '2027-01-07', { status: 'rescheduled' }), data), { source: null, holiday: null });
});

test('sources are secure links', () => {
  for (const { title, url } of [...Object.values(SOURCES), recordSource('1 S BROAD ST')]) {
    assert.ok(title);
    assert.equal(new URL(url).protocol, 'https:');
  }
  assert.match(recordSource('1 S BROAD ST').url, /1%20S%20BROAD%20ST$/);
});
