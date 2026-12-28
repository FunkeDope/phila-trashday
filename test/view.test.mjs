import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildModel } from '../site/model.js';
import { details, title } from '../site/view.js';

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
  return [title(model), ...details(model)].map((text) => text.replaceAll('\u00a0', ' '));
};
const REST = ['5 PM – 7 AM', 'Trash day: Wed, Dec 30'];

test('the answer always names the day', () => {
  for (const [today, want, rest = REST] of [
    ['2026-12-30', 'Put trash and recycling out by 7 AM today (Wednesday)', []],
    ['2026-12-29', 'Put trash and recycling out tonight (Tuesday)'],
    ['2026-12-28', 'Put trash and recycling out tomorrow night (Tuesday)'],
    ['2026-12-27', 'Put trash and recycling out Tuesday night (Dec 29)'],
    ['2026-12-20', 'Put trash and recycling out Tuesday night (Dec 29)'],
  ]) {
    assert.deepEqual(answer(today), [want, ...rest], today);
  }
});

test('trash alone, and Center City’s hours', () => {
  assert.deepEqual(answer('2026-12-29', { kinds: ['trash'], centerCity: true }), [
    'Put trash out tonight (Tuesday)', '6 PM – 6 AM', 'Trash day: Wed, Dec 30',
  ]);
});
