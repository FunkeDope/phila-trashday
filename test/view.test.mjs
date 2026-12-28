import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { buildModel } from '../site/model.js';
import { detail, movedFrom, noPickup, say } from '../site/parts.js';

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
    ['2026-12-29', 'Put trash and recycling out tonight (Tuesday)'],
    ['2026-12-28', 'Put trash and recycling out tomorrow night (Tuesday)'],
  ]) {
    assert.deepEqual(answer(today), [want, TRASH_DAY], today);
  }
});

test('days are counted from three out, for putting it out and for pickup', () => {
  for (const [today, out, pickup] of [
    ['2026-12-27', 'Dec 29', ' (pickup in 3 days)'],
    ['2026-12-26', 'Dec 29, in 3 days', ' (pickup in 4 days)'],
    ['2026-12-20', 'Dec 29, in 9 days', ' (pickup in 10 days)'],
  ]) {
    assert.deepEqual(answer(today), [`Put trash and recycling out Tuesday night (${out})`, TRASH_DAY + pickup], today);
  }
});

test('trash alone', () => {
  assert.deepEqual(answer('2026-12-29', { kinds: ['trash'] }), ['Put trash out tonight (Tuesday)', TRASH_DAY]);
});

test('trash day says to hurry all day, and never to wait', () => {
  // Philadelphia is five hours behind UTC in December.
  for (const time of ['05:00', '09:00', '12:00', '23:59']) {
    assert.deepEqual(answer('2026-12-30', { time }), ['Hurry! Put trash and recycling out today (Wednesday)', 'Pickup can come any time today'], time);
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
  const css = readFileSync(new URL('../site/looks/philly.css', import.meta.url), 'utf8');
  const menus = css.match(/\.menu > summary \{[^}]*\}/g).filter((rule) => /color:|background:/.test(rule));
  assert.equal(menus.length, 1);
  assert.match(menus[0], /background: var\(--orange\)/);
});

test('a usual trash day comes with the night before it', () => {
  for (const [name, night] of [['Friday', 'Thursday'], ['Tuesday', 'Monday'], ['Sunday', 'Saturday']]) {
    const { normal } = buildModel({
      data: { address: '1 MAIN ST', warning: '', primary_day: name, holidays: [], skipped: [], collections: [] },
      closures: null, now: 0, today: '2026-12-28',
    });
    assert.equal(normal.first.night, night);
  }
});
