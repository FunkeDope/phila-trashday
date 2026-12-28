import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addDays, daysBetween, endOfWeek, local, longDate, mondayOf, shortDate, weekday } from '../../site/lib/dates.js';

test('the date and hour are Philadelphia’s', () => {
  assert.deepEqual(local(Date.parse('2026-07-18T03:59:00Z')), { date: '2026-07-17', hour: 23 });
  assert.deepEqual(local(Date.parse('2026-07-18T04:00:00Z')), { date: '2026-07-18', hour: 0 });
  assert.deepEqual(local(Date.parse('2027-01-01T04:59:00Z')), { date: '2026-12-31', hour: 23 });
});

test('days are counted across months, years and clock changes', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
  // The clocks change on March 8 and November 1, 2026.
  assert.equal(addDays('2026-03-07', 2), '2026-03-09');
  assert.equal(daysBetween('2026-10-31', '2026-11-02'), 2);
  assert.equal(daysBetween('2027-01-02', '2026-12-31'), -2);
});

test('collection weeks run from Monday to Sunday', () => {
  for (const date of ['2026-12-28', '2026-12-31', '2027-01-03']) {
    assert.deepEqual([mondayOf(date), endOfWeek(date)], ['2026-12-28', '2027-01-03']);
  }
  assert.equal(weekday('2027-01-03'), 0);
});

test('dates are written out the same wherever the browser is', () => {
  assert.equal(longDate('2027-01-02'), 'Saturday, January 2');
  assert.equal(shortDate('2027-01-02'), 'Sat, Jan 2');
});
