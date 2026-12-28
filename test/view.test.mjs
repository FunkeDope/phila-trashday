import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildModel } from '../site/model.js';
import { detail, title } from '../site/parts.js';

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
  return [title(model), detail(model)].map((text) => text.replaceAll('\u00a0', ' '));
};
const TRASH_DAY = 'Trash day: Wed, Dec 30';

test('the answer always names the day', () => {
  for (const [today, want] of [
    ['2026-12-29', 'Put trash and recycling out tonight (Tuesday)'],
    ['2026-12-28', 'Put trash and recycling out tomorrow night (Tuesday)'],
    ['2026-12-27', 'Put trash and recycling out Tuesday night (Dec 29)'],
    ['2026-12-20', 'Put trash and recycling out Tuesday night (Dec 29)'],
  ]) {
    assert.deepEqual(answer(today), [want, TRASH_DAY], today);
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
