import assert from 'node:assert/strict';
import { test } from 'node:test';

import { explain, inCenterCity, recordSource, setOut, SOURCES } from '../site/explain.js';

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

test('set-out hours follow the evening’s season and the area', () => {
  assert.deepEqual(setOut('2027-01-02', false), { evening: '2027-01-01', from: '5 PM', until: '7 AM' });
  assert.deepEqual(setOut('2027-01-02', true), { evening: '2027-01-01', from: '6 PM', until: '6 AM' });
  assert.deepEqual(setOut('2027-04-01', false), { evening: '2027-03-31', from: '5 PM', until: '7 AM' });
  assert.deepEqual(setOut('2027-04-02', true), { evening: '2027-04-01', from: '8 PM', until: '6 AM' });
  assert.deepEqual(setOut('2027-10-01', false), { evening: '2027-09-30', from: '7 PM', until: '7 AM' });
});

// Where the city's records put these addresses.
for (const [address, coordinates, want] of [
  ['1 S BROAD ST', [-75.16349, 39.95117], true],
  ['201 VINE ST', [-75.14258, 39.95563], true],
  ['1301 VINE ST', [-75.16032, 39.95797], true],
  ['240 N 22ND ST', [-75.17599, 39.9589], true],
  ['101 BAINBRIDGE ST', [-75.14431, 39.94012], true],
  ['1301 BAINBRIDGE ST', [-75.16382, 39.94262], true],
  ['2601 SOUTH ST', [-75.18332, 39.94608], true],
  ['2400 CHESTNUT ST', [-75.17972, 39.95248], true],
  ['401 N 21ST ST', [-75.17316, 39.96212], false],
  ['723 S BROAD ST', [-75.16538, 39.94217], false],
  ['3000 MARKET ST', [-75.18392, 39.95447], false],
  ['2929 ARCH ST', [-75.18248, 39.95738], false],
  ['3101 WALNUT ST', [-75.18639, 39.95211], false],
]) {
  test(`${address} is ${want ? '' : 'not '}in Center City`, () => {
    assert.equal(inCenterCity(coordinates), want);
  });
}

test('an address without a location has the usual hours', () => {
  assert.equal(inCenterCity(undefined), false);
});

test('sources are secure links', () => {
  for (const { title, url } of [...Object.values(SOURCES), recordSource('1 S BROAD ST')]) {
    assert.ok(title);
    assert.equal(new URL(url).protocol, 'https:');
  }
  assert.match(recordSource('1 S BROAD ST').url, /1%20S%20BROAD%20ST$/);
});
