import assert from 'node:assert/strict';
import { test } from 'node:test';

import { datesIn } from '../../site/alerts/dates.js';

// Sent on Thursday, July 16, 2026 unless told otherwise. Dates are shown
// without the year.
for (const [sentence, want, sent = '2026-07-16'] of [
  ['Nothing here', []],
  ['July 20 and July 22', ['07-20', '07-22']],
  ['Jul. 20th', ['07-20']],
  ['7/20/2026', ['07-20']],
  ['open 24/7, or on 2/30', []],
  ['July 200', []],
  // Ranges.
  ['July 20-22', ['07-20', '07-21', '07-22']],
  ['July 20 – 22', ['07-20', '07-21', '07-22']],
  ['July 20-22, 2026', ['07-20', '07-21', '07-22']],
  ['7/20-22', ['07-20', '07-21', '07-22']],
  ['July 20 through the 22nd', ['07-20', '07-21', '07-22']],
  ['Monday, July 20 through Wednesday, July 22', ['07-20', '07-21', '07-22']],
  ['7AM 7/20 to 7PM 7/22', ['07-20', '07-21', '07-22']],
  ['July 20-7/22', ['07-20', '07-21', '07-22']],
  ['July 31-August 2', ['07-31', '08-01', '08-02']],
  ['Monday-Wednesday', ['07-20', '07-21', '07-22']],
  ['today through Saturday', ['07-16', '07-17', '07-18']],
  ['July 16 through July 18 and July 20', ['07-16', '07-17', '07-18', '07-20']],
  ['Monday through Wednesday, July 22', ['07-20', '07-21', '07-22']],
  ['Monday-Wednesday July 22', ['07-20', '07-21', '07-22']],
  ['Friday through Monday, July 20', ['07-17', '07-18', '07-19', '07-20']],
  ['Monday, Tuesday and Friday, July 24', ['07-20', '07-21', '07-24']],
  // The weekday isn't the date's, so there's no telling what they mean.
  ['Monday through Tuesday, July 22', ['07-22']],
  // Sent during the days it names, and before them.
  ['Wednesday through Friday', ['07-15', '07-16', '07-17']],
  ['December 31 through January 2', ['12-31', '01-01', '01-02'], '2026-12-30'],
  // Lists.
  ['July 20 and 21', ['07-20', '07-21']],
  ['July 20, 22 and 24', ['07-20', '07-22', '07-24']],
  // Numbers after a date that aren't days.
  ['July 20 and July 22 - stay home', ['07-20', '07-22']],
  ['July 2 - 12 inches of rain', ['07-02']],
  ['July 20 and 22 pools', ['07-20']],
  ['July 20, 5.', ['07-20']],
  ['July 30-31, 32.', ['07-30', '07-31']],
  // Weekdays and relative days.
  ['Friday, July 24', ['07-24']],
  ['Thursday', ['07-16']],
  ['next Thursday', ['07-23']],
  ['next Friday', ['07-17']],
  ['Fri and Sat', ['07-17', '07-18']],
  ['tonight and tomorrow', ['07-16', '07-17']],
  ['tonight\'s press conference and Tuesday’s storm', []],
  ['today\'s and tomorrow\'s collections', ['07-16', '07-17']],
  ['Friday\'s trash', ['07-17']],
  // The nearest year.
  ['January 4', ['01-04'], '2026-12-31'],
  ['December 31', ['12-31'], '2027-01-02'],
  ['February 29', ['02-29'], '2027-12-01'],
]) {
  test(`finds the dates in "${sentence}"`, () => {
    assert.deepEqual(datesIn(sentence, sent).map((d) => d.slice(5)), want);
  });
}

test('the year is the one nearest to when it was sent', () => {
  assert.deepEqual(datesIn('January 4', '2026-12-31'), ['2027-01-04']);
  assert.deepEqual(datesIn('December 31', '2027-01-02'), ['2026-12-31']);
});

test('a weekday in the past is the nearest', () => {
  // Sent on a Tuesday.
  assert.deepEqual(datesIn('Monday, Wednesday and Friday', '2026-01-27', true), ['2026-01-26', '2026-01-28', '2026-01-30']);
  assert.deepEqual(datesIn('Saturday', '2026-01-27', true), ['2026-01-24']);
});
