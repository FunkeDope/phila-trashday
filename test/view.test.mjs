import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildModel } from '../site/model.js';
import { lede, title } from '../site/view.js';

// The page's answer on a day, for one Wednesday trash day.
const answer = (today, { kinds = ['trash', 'recycling'], centerCity = false } = {}) => {
  const date = '2026-12-30';
  const model = buildModel({
    data: {
      address: '1 MAIN ST', centerCity, warning: '', primary_day: 'Wednesday', holidays: [], skipped: [],
      collections: [{ date, scheduled_date: date, moved: false, slot: 'primary', kinds }],
    },
    closures: null, now: Date.parse(`${today}T17:00:00Z`), today,
  });
  // Some spaces are ones that don't break.
  return [title(model), lede(model)].map((text) => text.replaceAll('\u00a0', ' '));
};
const HOURS = 'Put it out between 5 PM Tuesday and 7 AM Wednesday. Trash day is Wednesday, December 30.';

test('the answer always names the day', () => {
  for (const [today, want, hours = HOURS] of [
    ['2026-12-30', 'Trash and recycling day is Wednesday (today)', 'Have it out by 7 AM.'],
    ['2026-12-29', 'Trash and recycling go out Tuesday night (tonight)'],
    ['2026-12-28', 'Trash and recycling go out Tuesday night (tomorrow)'],
    ['2026-12-23', 'Trash and recycling go out Tuesday night (in 6 days)'],
    // A week off or more, the weekday alone could be the wrong one.
    ['2026-12-22', 'Trash and recycling go out Tuesday night, December 29 (in 7 days)'],
  ]) {
    assert.deepEqual(answer(today), [want, hours], today);
  }
});

test('trash alone, and Center City’s hours', () => {
  assert.deepEqual(answer('2026-12-28', { kinds: ['trash'], centerCity: true }), [
    'Trash goes out Tuesday night (tomorrow)',
    'Put it out between 6 PM Tuesday and 6 AM Wednesday. Trash day is Wednesday, December 30.',
  ]);
});
