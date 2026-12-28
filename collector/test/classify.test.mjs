import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { classify } from '../../site/alerts/classify.js';
import { normalize } from '../../site/alerts/oem.js';

// Real alerts from the feed, July 2025 to November 2026, with their HTML
// reduced to plain paragraphs.
const alerts = JSON.parse(readFileSync(new URL('fixtures/oem-alerts.json', import.meta.url))).map(normalize);

const brief = (closures) => closures.map((c) => `${c.kind} ${c.from} ${c.to}`);

// asOf classifies the alerts sent by a moment, which is what the page would
// have shown then.
function asOf(iso) {
  const now = Date.parse(iso);
  return classify(alerts.filter((a) => a.sentAt <= now), now);
}

test('replays the January 2026 storm', () => {
  assert.deepEqual(brief(asOf('2026-01-23T17:00-05:00')), []);
  // Declared Friday evening, for a suspension on Monday the 26th.
  assert.deepEqual(brief(asOf('2026-01-23T18:00-05:00')), ['possible 2026-01-24 2026-02-01']);
  assert.deepEqual(brief(asOf('2026-01-26T05:00-05:00')), ['possible 2026-01-24 2026-02-01']);
  // Lifted on Tuesday, with collections a day behind all week.
  assert.deepEqual(brief(asOf('2026-01-28T05:00-05:00')), ['possible 2026-01-24 2026-02-01']);
});

test('replays the February 2026 storm', () => {
  const january = 'possible 2026-01-24 2026-02-01';
  assert.deepEqual(brief(asOf('2026-02-22T08:00-05:00')), [january]);
  // Declared Sunday morning, for a suspension on Monday the 23rd.
  assert.deepEqual(brief(asOf('2026-02-22T09:00-05:00')), [january, 'possible 2026-02-22 2026-03-01']);
  const after = asOf('2026-02-25T05:00-05:00');
  assert.deepEqual(brief(after), [january, 'possible 2026-02-22 2026-03-01']);
  // The last alert has no link, so the closure keeps the one before it.
  assert.equal(after[1].title, 'Snow Emergency ends: Parking on routes can resume');
  assert.equal(after[1].url, 'https://bit.ly/4kUuQs6');
});

test('replays the July 2026 smoke suspension', () => {
  const closures = asOf('2026-07-17T05:35-04:00').slice(2);
  assert.deepEqual(closures, [{
    id: 'oem-2625772816801171',
    kind: 'suspended',
    from: '2026-07-17',
    to: '2026-07-17',
    title: 'Air Quality Alert issued for unhealthy air. Trash suspended. Pools/spraygrounds closed.',
    url: 'https://tinyurl.com/bddmrtsd',
    sentAt: '2026-07-17T09:31:00.726Z',
    moves: [],
  }]);
});

test('finds nothing in unrelated alerts', () => {
  const unrelated = alerts.filter((a) => !/snow emergency|trash suspended/i.test(a.title));
  // Among them: "Sanitation compactors", a canceled parade, delayed school
  // openings and suspended SEPTA service.
  assert.equal(unrelated.length, 14);
  assert.deepEqual(classify(unrelated, Date.parse('2026-12-27T12:00-05:00')), []);
});

// say makes an alert with one message, sent on a Thursday morning unless
// told otherwise.
let nextId = 1;
function say(message, sent = '2026-07-16T09:00-04:00') {
  return normalize({ notificationId: nextId++, title: 'Notice', textMessage: message, notificationSendDate: Date.parse(sent) });
}

const thursday = Date.parse('2026-07-16T12:00-04:00');

for (const [message, want] of [
  ['Trash collection is suspended.', ['suspended 2026-07-16 2026-07-16']],
  ['Trash and recycling collections are suspended for Monday, July 20 and Tuesday, July 21.', ['suspended 2026-07-20 2026-07-21']],
  ['Trash collection is suspended Monday through Wednesday.', ['suspended 2026-07-20 2026-07-22']],
  ['There will be no trash or recycling pick-up tomorrow.', ['suspended 2026-07-17 2026-07-17']],
  ['Trash pickup is cancelled Friday and will resume Monday.', ['suspended 2026-07-17 2026-07-17']],
  ['Trash collection is suspended until Monday, July 20.', ['suspended 2026-07-16 2026-07-19']],
  ['Recycling collection suspended 7/17 and 7/21.', ['suspended 2026-07-17 2026-07-17', 'suspended 2026-07-21 2026-07-21']],
  ['Trash collection will be one day behind for the rest of the week.', ['possible 2026-07-16 2026-07-19']],
  ['Trash collection is not suspended.', []],
  ['Trash collection is running with no delays.', []],
  ['Trash collection is on schedule. Bus service is suspended.', []],
]) {
  test(`reads "${message}"`, () => {
    assert.deepEqual(brief(classify([say(message)], thursday)), want);
  });
}

test('an open-ended suspension lasts until collection resumes', () => {
  const start = say('Trash collection is suspended until further notice.');
  const at = (day) => Date.parse(`2026-07-${day}T12:00-04:00`);

  assert.deepEqual(brief(classify([start], at(16))), ['suspended 2026-07-16 2026-07-22']);
  assert.deepEqual(brief(classify([start], at(20))), ['suspended 2026-07-16 2026-07-26']);
  assert.deepEqual(brief(classify([start], at(23))), ['unknown 2026-07-16 2026-07-29']);
  assert.deepEqual(classify([start], Date.parse('2026-08-15T12:00-04:00')), []);

  // An update without a date isn't a restart, but does keep it current.
  const waiting = say('Trash collections will resume once air quality conditions improve.', '2026-07-17T09:00-04:00');
  assert.deepEqual(brief(classify([start, waiting], at(17))), ['suspended 2026-07-16 2026-07-23']);

  const resumed = say('Trash collection resumes Monday, July 20.', '2026-07-18T09:00-04:00');
  assert.deepEqual(brief(classify([start, waiting, resumed], at(18))), ['suspended 2026-07-16 2026-07-19']);
});

test('separate storms are separate closures', () => {
  const snow = (sent) => normalize({ notificationId: nextId++, title: 'Snow Emergency declared', notificationSendDate: Date.parse(sent) });
  assert.deepEqual(
    brief(classify([snow('2026-01-06T08:00-05:00'), snow('2026-02-03T14:00-05:00')], Date.parse('2026-02-04T08:00-05:00'))),
    ['possible 2026-01-06 2026-01-11', 'possible 2026-02-04 2026-02-08'],
  );
});

test('dates cross the new year', () => {
  const notice = say('Trash collection is suspended Monday, January 4.', '2026-12-31T09:00-05:00');
  assert.deepEqual(brief(classify([notice], Date.parse('2026-12-31T12:00-05:00'))), ['suspended 2027-01-04 2027-01-04']);
});
