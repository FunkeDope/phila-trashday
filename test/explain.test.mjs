import assert from 'node:assert/strict';
import { test } from 'node:test';

import { explain, recordSource, SOURCES } from '../site/explain.js';

const holidays = [
  { date: '2026-11-26', name: 'Thanksgiving' }, { date: '2026-11-27', name: 'Thanksgiving Friday' },
  { date: '2027-01-01', name: "New Year's Day" }, { date: '2027-01-18', name: 'Martin Luther King, Jr. Day' },
];
const pickup = (scheduled_date, date, rest = {}) => ({ scheduled_date, date, moved: date !== scheduled_date, slot: 'primary', ...rest });

test('a moved pickup names its holiday and the rule', () => {
  assert.deepEqual(explain(pickup('2027-01-01', '2027-01-02'), holidays), {
    text: "Moved from Friday, 1 day later: New Year's Day (Fri, Jan 1).", source: SOURCES.holidays, holiday: "New Year's Day",
  });
  // The holiday is earlier in the week, not on the usual day.
  assert.match(explain(pickup('2027-01-20', '2027-01-21'), holidays).text, /^Moved from Wednesday, 1 day later: Martin Luther King, Jr\. Day \(Mon, Jan 18\)\.$/);
});

test('Thanksgiving moves pickups two days, for both holidays', () => {
  for (const [from, to, day] of [['2026-11-26', '2026-11-28', 'Thursday'], ['2026-11-27', '2026-11-29', 'Friday']]) {
    assert.deepEqual(explain(pickup(from, to), holidays), {
      text: `Moved from ${day}, 2 days later: Thanksgiving (Thu, Nov 26) and Thanksgiving Friday (Fri, Nov 27).`,
      source: SOURCES.thanksgiving,
      holiday: "Thanksgiving and Thanksgiving Friday",
    });
  }
});

test('a canceled second pickup names the holiday that week', () => {
  assert.deepEqual(explain({ skipped: true, date: '2026-12-29', holiday: "New Year's Day" }, holidays), {
    text: "Second pickup canceled: New Year's Day (Fri, Jan 1) is a City holiday that week.", source: SOURCES.twice, holiday: "New Year's Day",
  });
});

test('regular pickups and ones the City moved', () => {
  assert.deepEqual(explain(pickup('2027-01-08', '2027-01-08'), holidays), { text: 'Regular Friday pickup.', isRegular: true });
  assert.deepEqual(explain(pickup('2027-01-05', '2027-01-05', { slot: 'secondary' }), holidays), { text: 'Regular Tuesday second pickup.', isRegular: true });
  assert.deepEqual(explain(pickup('2027-01-05', '2027-01-07', { status: 'rescheduled' }), holidays), { text: 'Moved from Tuesday by the City.' });
});

test('sources are secure links', () => {
  for (const { title, url } of [...Object.values(SOURCES), recordSource('1 S BROAD ST')]) {
    assert.ok(title);
    assert.equal(new URL(url).protocol, 'https:');
  }
  assert.match(recordSource('1 S BROAD ST').url, /1%20S%20BROAD%20ST$/);
});
