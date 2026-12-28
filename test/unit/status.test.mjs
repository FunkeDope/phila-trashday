import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkedNote, closureNotice } from '../../site/schedule/status.js';

test('old or missing closures are unknown', () => {
  const now = Date.parse('2026-07-17T14:00:00Z');
  const file = (lastSuccessAt) => ({ sources: { oem: { lastSuccessAt } } });
  assert.deepEqual(checkedNote(file('2026-07-17T13:45:00Z'), now), { isKnown: true, text: 'Closures last checked Jul 17, 9:45 AM.' });
  assert.deepEqual(checkedNote(file('2026-07-17T11:59:00Z'), now), { isKnown: false, text: 'Closure status unknown. Last checked Jul 17, 7:59 AM.' });
  assert.equal(checkedNote(file(null), now).isKnown, false);
  assert.equal(checkedNote(null, now).text, 'Closure status unknown.');
});

test('a closure notice names its source', () => {
  const file = { closures: [{ id: 'oem-1', title: 'Trash suspended', url: 'https://example.com/a' }] };
  assert.equal(closureNotice({}, file), null);
  assert.deepEqual(closureNotice({ status: 'suspended', closure_id: 'oem-1' }, file), {
    text: 'Suspended. No new date yet.', title: 'Trash suspended', url: 'https://example.com/a',
  });
  // The schedule's status still shows if closures.json didn't load.
  assert.deepEqual(closureNotice({ status: 'possible', closure_id: 'oem-1' }, null), {
    text: 'May be delayed or suspended.', title: '', url: '',
  });
});

test('each kind of closure has its own words', () => {
  for (const [status, text] of [
    ['suspended', 'Suspended. No new date yet.'], ['possible', 'May be delayed or suspended.'],
    ['unknown', 'May still be suspended.'], ['rescheduled', 'Moved by the City.'],
  ]) {
    assert.equal(closureNotice({ status }, null).text, text);
  }
});
