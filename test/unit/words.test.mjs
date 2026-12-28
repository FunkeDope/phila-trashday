import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { change, changeSource, detail, kindsText, movedFrom, noPickup, notices, offReason, say, upcoming } from '../../site/designs/words.js';
import { SOURCES } from '../../site/schedule/explain.js';
import { buildModel } from '../../site/schedule/model.js';

// The page's answer on a day, for one Wednesday trash day.
const answer = (today, { time = '17:00', kinds = ['trash', 'recycling'] } = {}) => {
  const date = '2026-12-30';
  const model = buildModel({
    data: {
      address: '1 MAIN ST', warning: '', primary_day: 'Wednesday', holidays: [], skipped: [],
      collections: [{ date, scheduled_date: date, moved: false, slot: 'primary', kinds }],
    },
    closures: null, now: Date.parse(`${today}T${time}:00Z`), today,
  });
  // Some spaces are ones that don't break.
  const { what, when, day } = say(model);
  return [`${what} ${when} (${day})`, detail(model)].map((text) => text.replaceAll('\u00a0', ' '));
};
const TRASH_DAY = 'Trash day: Wed, Dec 30';

test('the answer always names the day', () => {
  for (const [today, want] of [
    ['2026-12-29', 'Put Trash and Recycling Out Tonight (Tuesday)'],
    ['2026-12-28', 'Put Trash and Recycling Out Tomorrow Night (Tuesday)'],
  ]) {
    assert.deepEqual(answer(today), [want, TRASH_DAY], today);
  }
});

test('days are counted from three out, for putting it out and for pickup', () => {
  for (const [today, out, pickup] of [
    ['2026-12-27', 'Dec 29', ' (pickup in 3 days)'],
    ['2026-12-26', 'Dec 29, in 3 Days', ' (pickup in 4 days)'],
    ['2026-12-20', 'Dec 29, in 9 Days', ' (pickup in 10 days)'],
  ]) {
    assert.deepEqual(answer(today), [`Put Trash and Recycling Out Tuesday Night (${out})`, TRASH_DAY + pickup], today);
  }
});

test('trash alone', () => {
  assert.deepEqual(answer('2026-12-29', { kinds: ['trash'] }), ['Put Trash Out Tonight (Tuesday)', TRASH_DAY]);
});

test('trash day says to hurry all day, and never to wait', () => {
  // Philadelphia is five hours behind UTC in December.
  for (const time of ['05:00', '09:00', '12:00', '23:59']) {
    assert.deepEqual(answer('2026-12-30', { time }), ['Hurry! Put Trash and Recycling Out Today (Wednesday)', 'Pickup can come any time today'], time);
  }
});

test('no hours are shown: the City’s aren’t when the truck comes', () => {
  for (const today of ['2026-12-28', '2026-12-29', '2026-12-30']) {
    assert.doesNotMatch(answer(today).join(' '), /\d ?[AP]M/);
  }
});

// The holiday is often on another day of the week, so it's never put beside a
// date as if it were that day.
test('a change says what the holiday did, not that the day is one', () => {
  const holiday = 'Martin Luther King, Jr. Day';
  assert.equal(noPickup({ holiday }), 'No trash pickup (holiday week)');
  assert.equal(noPickup({}), 'No trash pickup');
  assert.equal(movedFrom({ usual: { long: 'Tuesday, January 19' }, holiday }), `Moved from Tuesday for ${holiday}`);
});

test('every Philly design has the City’s header, with the orange menu', () => {
  const css = readFileSync(new URL('../../site/looks/philly.css', import.meta.url), 'utf8');
  const menus = css.match(/\.menu > summary \{[^}]*\}/g).filter((rule) => /color:|background:/.test(rule));
  assert.equal(menus.length, 1);
  assert.match(menus[0], /background: var\(--orange\)/);
});

test('a usual pickup day comes with the night before it', () => {
  for (const [name, night] of [['Friday', 'Thursday'], ['Sunday', 'Saturday']]) {
    const { usual } = buildModel({
      data: { address: '1 MAIN ST', warning: '', primary_day: name, holidays: [], skipped: [], collections: [] },
      closures: null, now: 0, today: '2026-12-28',
    });
    assert.equal(usual.first.night, night);
  }
});

const alert = { text: 'May be delayed or suspended.', title: 'Snow emergency', url: 'https://example.com/a' };
const usual = { short: 'Fri, Jan 1', long: 'Friday, January 1' };

test('a change is the City’s alert first, then what a holiday did', () => {
  assert.equal(change({ state: 'possible', alert, usual }), alert.text);
  assert.equal(change({ state: 'canceled', holiday: 'Christmas Day' }), 'No trash pickup (holiday week)');
  assert.equal(change({ state: 'moved', usual, holiday: null }), 'Moved from Friday');
  assert.equal(change({ state: 'regular', usual: null }), '');
});

test('a change links to its alert, or the list of alerts if it has no link', () => {
  assert.deepEqual(changeSource({ alert }), { title: 'Snow emergency', url: alert.url });
  assert.equal(changeSource({ alert: { ...alert, title: '' } }).title, 'City alert');
  assert.equal(changeSource({ alert: { ...alert, url: '' } }), SOURCES.alerts);
  assert.equal(changeSource({ source: SOURCES.twice }), SOURCES.twice);
});

test('notices are the changes up to the next pickup, and what couldn’t be checked', () => {
  const missed = { short: 'Mon, Jan 4', state: 'suspended', alert };
  const next = { short: 'Thu, Jan 7', state: 'regular' };
  const known = { isKnown: true, text: 'Closures last checked now.' };
  assert.deepEqual(notices({ missed: [missed], next, closures: known, warning: '' }), {
    changes: [{ day: 'Mon, Jan 4', text: alert.text, source: { title: alert.title, url: alert.url } }], doubts: [],
  });
  const { changes, doubts } = notices({ missed: [], next: null, closures: { isKnown: false, text: 'Unknown.' }, warning: 'Old.' });
  assert.deepEqual(changes, []);
  assert.deepEqual(doubts.map((d) => d.text), ['Unknown.', 'Old.']);
});

test('upcoming starts with the next pickup', () => {
  const pickups = [{ date: 'a' }, { date: 'b' }, { date: 'c' }, { date: 'd' }];
  assert.deepEqual(upcoming({ pickups, next: pickups[1] }, 2), pickups.slice(1, 3));
  assert.deepEqual(upcoming({ pickups, next: null }, 2), []);
});

test('kinds and reasons', () => {
  assert.equal(kindsText(['trash', 'recycling']), 'Trash + recycling');
  assert.equal(kindsText(['trash']), 'Trash only');
  assert.equal(offReason({ alert }), alert.text);
  assert.equal(offReason({ holiday: 'Labor Day' }), 'Holiday week: Labor Day');
  assert.equal(offReason({}), '');
});
