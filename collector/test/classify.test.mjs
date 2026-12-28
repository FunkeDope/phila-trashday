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
  // Days.
  ['Trash collection is suspended July 20-22.', ['suspended 2026-07-20 2026-07-22']],
  ['Trash collection is suspended through Saturday.', ['suspended 2026-07-16 2026-07-18']],
  ['Trash collection is suspended Monday through Wednesday, starting early.', ['suspended 2026-07-20 2026-07-22']],
  ['Trash collection is suspended for the rest of the week.', ['suspended 2026-07-16 2026-07-19']],
  ['Trash collection is suspended Friday and the rest of this week.', ['suspended 2026-07-17 2026-07-19']],
  ['Trash collection is suspended on Fri., Jul. 17.', ['suspended 2026-07-17 2026-07-17']],
  ['Trash collection is suspended Mon. and Tues.', ['suspended 2026-07-20 2026-07-21']],
  ['Trash collection is suspended from 7 a.m. Friday.', ['suspended 2026-07-17 2026-07-17']],
  ['As was announced at tonight’s press conference, trash pickup is suspended on Friday, July 17.', ['suspended 2026-07-17 2026-07-17']],
  ['Because of Tuesday\'s storm, trash collection is suspended today.', ['suspended 2026-07-16 2026-07-16']],
  // When it starts again.
  ['Trash collection is suspended and will resume Monday.', ['suspended 2026-07-16 2026-07-19']],
  ['Trash collection is suspended. Trash collection will resume Monday, July 20.', ['suspended 2026-07-16 2026-07-19']],
  ['Trash collection is suspended Friday and resumes Saturday without delay.', ['suspended 2026-07-17 2026-07-17']],
  ['Trash collection is suspended Friday, but will resume Saturday.', ['suspended 2026-07-17 2026-07-17']],
  ['Suspended trash collections resume today.', []],
  ['The suspension of trash collection has been lifted.', []],
  ['Trash collection resumes today after being suspended Wednesday.', ['suspended 2026-07-15 2026-07-15']],
  ['Trash collection will resume Monday after being suspended today.', ['suspended 2026-07-16 2026-07-16']],
  // What already happened.
  ['Trash collection was suspended Wednesday and is now one day behind.', ['suspended 2026-07-15 2026-07-15', 'possible 2026-07-16 2026-07-19']],
  ['Trash collection was suspended today.', ['suspended 2026-07-16 2026-07-16']],
  ['Trash collection was suspended today and remains suspended tomorrow.', ['suspended 2026-07-16 2026-07-17']],
  // Other wordings of a stop.
  ['Trash won’t be collected Friday.', ['suspended 2026-07-17 2026-07-17']],
  ['There is no trash pick up tomorrow.', ['suspended 2026-07-17 2026-07-17']],
  // Not a stop.
  ['Trash collection isn\'t suspended.', []],
  ['Trash collection is not canceled, suspended or delayed.', []],
  ['Trash collection is not behind schedule.', []],
  ['There are no trash collection changes this week.', []],
  ['SEPTA service is suspended, but trash collection is on schedule.', []],
  ['Many services are suspended. Some are canceled: https://www.phila.gov/trash/', []],
  ['Trash collection may be suspended Monday.', ['possible 2026-07-20 2026-07-26']],
  // A stop and what happens on other days.
  ['Trash is suspended Friday and delayed Saturday through Monday.', ['suspended 2026-07-17 2026-07-17', 'possible 2026-07-18 2026-07-19']],
  ['Trash is suspended Friday, and one day behind the rest of the week.', ['suspended 2026-07-17 2026-07-17', 'possible 2026-07-17 2026-07-19']],
  ['Trash is suspended today due to delays.', ['suspended 2026-07-16 2026-07-16']],
  ['Trash collection is canceled Friday and will be collected on Monday.', ['suspended 2026-07-17 2026-07-17']],
  // Delays.
  ['Trash collection will be delayed on Monday, July 20.', ['possible 2026-07-20 2026-07-26']],
  ['Trash collection will be delayed until Saturday.', ['possible 2026-07-16 2026-07-19']],
]) {
  test(`reads "${message}"`, () => {
    assert.deepEqual(brief(classify([say(message)], thursday)), want);
  });
}

test('numbers in a link aren\'t dates', () => {
  const notice = say('Trash collection is suspended, see https://www.phila.gov/2026/7/22/trash.');
  const [closure, ...others] = classify([notice], thursday);
  assert.deepEqual(brief([closure, ...others]), ['suspended 2026-07-16 2026-07-16']);
  assert.equal(closure.url, 'https://www.phila.gov/2026/7/22/trash');
});

test('a date cut off at the end of a text message isn\'t read', () => {
  const sms = `${'Unhealthy air is expected in all of the city. '.repeat(2)}Trash collection is suspended on Monday, July 2`;
  const notice = { ...say('Trash collection is suspended on Monday, July 20.'), sms };
  assert.deepEqual(brief(classify([notice], thursday)), ['suspended 2026-07-20 2026-07-20']);
  assert.deepEqual(brief(classify([{ ...notice, sms: 'Trash collection is suspended July 21' }], thursday)), ['suspended 2026-07-20 2026-07-21']);
});

for (const [message, want] of [
  ['More: HTTPS://phila.gov/a', 'HTTPS://phila.gov/a'],
  ['More: bit.ly/trash-news.', 'https://bit.ly/trash-news'],
  ['More: https://[broken', ''],
]) {
  test(`links "${message}" to "${want}"`, () => {
    assert.equal(classify([say(`Trash collection is suspended. ${message}`)], thursday)[0].url, want);
  });
}

// Sent on Tuesday, January 27, the day after a storm.
for (const [message, want] of [
  // Past tense about days ahead.
  ['Trash and recycling collections were canceled for Wednesday, Jan. 28.', ['suspended 2026-01-28 2026-01-28']],
  ['Trash collection was canceled for tomorrow because of the storm.', ['suspended 2026-01-28 2026-01-28']],
  ['Wednesday\'s trash collection was cancelled by the City.', ['suspended 2026-01-28 2026-01-28']],
  ['Trash collection was suspended today and Wednesday.', ['suspended 2026-01-27 2026-01-28']],
  ['Trash collection was suspended until Thursday.', ['suspended 2026-01-27 2026-01-28']],
  // And behind.
  ['Trash collection was suspended Monday.', ['suspended 2026-01-26 2026-01-26']],
  ['Trash collection was suspended Monday but crews are out today.', ['suspended 2026-01-26 2026-01-26']],
  ['Trash collection was suspended yesterday and is on schedule today.', ['suspended 2026-01-26 2026-01-26']],
  ['Trash collection has been suspended since Monday.', ['suspended 2026-01-26 2026-01-27']],
  ['Trash collection has been suspended since yesterday.', ['suspended 2026-01-26 2026-01-27']],
  ['Trash collection is being suspended Friday.', ['suspended 2026-01-30 2026-01-30']],
  // It doesn't say whether it still is.
  ['Trash collection was suspended.', ['possible 2026-01-27 2026-02-01']],
  ['Trash collection was suspended earlier this week.', ['possible 2026-01-27 2026-02-01']],
  // The day of the storm isn't the day of the suspension.
  ['Due to the storm on Monday, trash collection is suspended.', ['suspended 2026-01-27 2026-01-27']],
  ['Due to the storm on Monday, January 26, trash collection is suspended Wednesday.', ['suspended 2026-01-28 2026-01-28']],
  ['Due to the storm, on Wednesday, January 28, trash collection is suspended.', ['suspended 2026-01-28 2026-01-28']],
  // Plain, in other words.
  ['The City has suspended trash and recycling collection for Wednesday.', ['suspended 2026-01-28 2026-01-28']],
  ['Trash collection will not take place Wednesday.', ['suspended 2026-01-28 2026-01-28']],
  ['There will be no collections of trash Wednesday.', ['suspended 2026-01-28 2026-01-28']],
  ['Trash collection has been called off for Wednesday.', ['suspended 2026-01-28 2026-01-28']],
  ['Trash collection is halted.', ['suspended 2026-01-27 2026-01-27']],
  ['Trash collection is paused this week.', ['suspended 2026-01-27 2026-02-01']],
  ['Trash collection is on hold until further notice.', ['suspended 2026-01-27 2026-02-02']],
  ['Trash will not be collected as scheduled Wednesday.', ['suspended 2026-01-28 2026-01-28']],
  ['Pools are closed and trash collection is suspended Wednesday.', ['suspended 2026-01-28 2026-01-28']],
  ['Street sweeping is suspended, and trash collection is suspended Wednesday.', ['suspended 2026-01-28 2026-01-28']],
  // Something else is suspended.
  ['Street sweeping is suspended and trash collection is on schedule.', []],
  ['Street sweeping is suspended Wednesday, trash collection is on schedule.', []],
  ['SEPTA buses are suspended and trash collection is delayed one day.', ['possible 2026-01-27 2026-02-01']],
  ['Trash is on schedule, but SEPTA is suspended.', ['possible 2026-01-27 2026-02-01']],
  ['All programs are canceled Wednesday except trash collection.', ['possible 2026-01-28 2026-02-01']],
  ['Trash collection will continue as scheduled despite suspended bus service.', ['possible 2026-01-27 2026-02-01']],
  ['Trash truck crash on I-76: bus service suspended until further notice.', ['possible 2026-01-27 2026-02-01']],
  ['Recycling event canceled due to heat.', ['possible 2026-01-27 2026-02-01']],
  ['No trash collection issues are expected Wednesday.', []],
  // It isn't clear for which of them the day is.
  ['On Wednesday, buses are suspended and trash collection is suspended.', ['possible 2026-01-28 2026-02-01']],
  ['Trash is suspended Friday, and pools are closed until further notice.', ['suspended 2026-01-30 2026-01-30']],
  // Other ways to say it.
  ['Trash collection will not occur Wednesday.', ['suspended 2026-01-28 2026-01-28']],
  ['There won’t be trash collection Wednesday.', ['suspended 2026-01-28 2026-01-28']],
  ['There will not be any trash or recycling pickup Wednesday.', ['suspended 2026-01-28 2026-01-28']],
  ['There won’t be trash collection delays Wednesday.', []],
  ['Trash collection is suspended for the next two days.', ['suspended 2026-01-27 2026-01-28']],
  ['Trash collection is suspended for 3 days starting Wednesday.', ['suspended 2026-01-28 2026-01-30']],
  // Something else after it has days of its own.
  ['Trash is suspended today and schools are closed Wednesday.', ['suspended 2026-01-27 2026-01-27']],
  ['Trash is suspended today, and all City buildings are closed until Friday.', ['suspended 2026-01-27 2026-01-27']],
  ['Trash is suspended today and buses are on schedule Wednesday.', ['suspended 2026-01-27 2026-01-27']],
  ['Trash is suspended today and recycling will be collected Wednesday.', ['suspended 2026-01-27 2026-01-27']],
  ['Schools are closed Wednesday and trash is suspended today.', ['suspended 2026-01-27 2026-01-27']],
  // And these are still about trash.
  ['Trash is suspended today and recycling is suspended Wednesday.', ['suspended 2026-01-27 2026-01-28']],
  ['Trash is suspended today and Wednesday because roads are icy.', ['suspended 2026-01-27 2026-01-28']],
  ['Trash is suspended until further notice and crews will resume Friday.', ['suspended 2026-01-27 2026-02-02']],
  ['Trash and recycling are suspended Wednesday.', ['suspended 2026-01-28 2026-01-28']],
  ['Buses are suspended and trash is too.', ['possible 2026-01-27 2026-02-01']],
  ['The City canceled buses and will resume trash collection Friday.', []],
  ['Buses are suspended until crews resume trash collection.', ['possible 2026-01-27 2026-02-01']],
  // It isn't decided.
  ['Trash collection will be suspended Wednesday if snow exceeds 6 inches.', ['possible 2026-01-28 2026-02-01']],
  ['The City will decide tonight whether trash collection will be suspended.', ['possible 2026-01-27 2026-02-01']],
  ['Trash collection will likely be suspended Wednesday.', ['possible 2026-01-28 2026-02-01']],
  ['Is trash collection suspended? No.', []],
  ['Trash collection is neither delayed nor suspended.', []],
]) {
  test(`the day after a storm, reads "${message}"`, () => {
    const sent = '2026-01-27T09:00-05:00';
    assert.deepEqual(brief(classify([say(message, sent)], Date.parse(sent))), want);
  });
}

for (const [message, dated, open] of [
  ['Trash collection resumes Thursday.', ['suspended 2026-01-28 2026-01-28'], ['suspended 2026-01-27 2026-01-28']],
  ['Trash collection will be back on schedule Thursday.', ['suspended 2026-01-28 2026-01-28'], ['suspended 2026-01-27 2026-01-28']],
  ['Trash collection will return to its normal schedule Thursday.', ['suspended 2026-01-28 2026-01-28'], ['suspended 2026-01-27 2026-01-28']],
  ['Trash collection will not be suspended Wednesday.', [], ['suspended 2026-01-27 2026-01-27']],
  ['The trash collection suspension has been lifted.', [], []],
  ['Trash collection is back to normal.', [], []],
]) {
  test(`"${message}" ends an earlier suspension`, () => {
    const sent = '2026-01-27T15:00-05:00';
    const after = (first) => brief(classify([say(first, '2026-01-27T09:00-05:00'), say(message, sent)], Date.parse(sent)));
    assert.deepEqual(after('Trash collection is suspended Wednesday through Friday.'), dated);
    assert.deepEqual(after('Trash collection is suspended until further notice.'), open);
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

test('an open-ended suspension starts on the day it names', () => {
  const start = say('Trash collection is suspended starting Monday until further notice.');
  assert.deepEqual(brief(classify([start], thursday)), ['suspended 2026-07-20 2026-07-26']);

  const still = say('Trash collection is suspended until further notice.', '2026-07-22T09:00-04:00');
  assert.deepEqual(brief(classify([start, still], Date.parse('2026-07-23T12:00-04:00'))), ['suspended 2026-07-20 2026-07-29']);

  // Called off before it started.
  const off = say('Trash collection is no longer suspended.', '2026-07-17T09:00-04:00');
  assert.deepEqual(classify([start, off], Date.parse('2026-07-17T12:00-04:00')), []);
});

for (const [message, want] of [
  ['The suspension of trash collection has been lifted.', ['suspended 2026-07-16 2026-07-20']],
  ['On Thursday, July 23, trash collection will resume.', ['suspended 2026-07-16 2026-07-22']],
  ['As announced today, trash collection resumes Thursday.', ['suspended 2026-07-16 2026-07-22']],
  // Sent on Tuesday, so it isn't the Monday ahead.
  ['Trash collection resumed Monday.', ['suspended 2026-07-16 2026-07-19']],
  // It can't have resumed on a day ahead.
  ['Trash collection resumed Friday.', ['suspended 2026-07-16 2026-07-20']],
  ['Trash collection will resume Thursday after a week without any.', ['suspended 2026-07-16 2026-07-22']],
  ['Trash collection is suspended today and will resume Thursday.', ['suspended 2026-07-16 2026-07-22', 'suspended 2026-07-21 2026-07-21']],
  ['Trash collection resumes Thursday, with delays.', ['suspended 2026-07-16 2026-07-22', 'possible 2026-07-23 2026-07-26']],
  // None of these are a restart.
  ['Trash collection will resume after the smoke clears.', ['suspended 2026-07-16 2026-07-27']],
  ['Hold your trash until the suspension is lifted.', ['suspended 2026-07-16 2026-07-27', 'possible 2026-07-21 2026-07-26']],
  ['Trash collection may resume Thursday.', ['suspended 2026-07-16 2026-07-27']],
  ['Trash collection is not back to normal.', ['suspended 2026-07-16 2026-07-27']],
  ['Recycling is on schedule. Trash collection is suspended Friday.', ['suspended 2026-07-16 2026-07-27', 'suspended 2026-07-24 2026-07-24']],
  ['The suspension of trash collection has not been lifted.', ['suspended 2026-07-16 2026-07-27', 'suspended 2026-07-21 2026-07-21']],
]) {
  test(`after an open-ended suspension, reads "${message}"`, () => {
    const start = say('Trash collection is suspended until further notice.');
    const closures = classify([start, say(message, '2026-07-21T09:00-04:00')], Date.parse('2026-07-21T12:00-04:00'));
    assert.deepEqual(brief(closures), want);
  });
}

test('a restart changes suspensions and nothing else', () => {
  const sent = '2026-01-27T15:00-05:00';
  const closures = classify([
    say('Trash collection was suspended Monday.', '2026-01-27T08:00-05:00'),
    say('Trash collection is delayed.', '2026-01-27T09:00-05:00'),
    say('Trash collection is suspended Wednesday.', '2026-01-27T10:00-05:00'),
    say('Trash collection is back to normal.', sent),
  ], Date.parse(sent));
  assert.deepEqual(brief(closures), ['suspended 2026-01-26 2026-01-26', 'possible 2026-01-27 2026-02-01']);
});

test('a suspension in the week the clocks change', () => {
  // Clocks go back on Sunday, November 1, 2026.
  const notice = say('Trash collection is suspended Saturday through Monday.', '2026-10-30T23:30-04:00');
  assert.deepEqual(brief(classify([notice], Date.parse('2026-10-30T23:45-04:00'))), ['suspended 2026-10-31 2026-11-02']);
});

const snow = (sent, title = 'Snow Emergency declared') => normalize({ notificationId: nextId++, title, notificationSendDate: Date.parse(sent) });

for (const [title, want] of [
  // Sent on a Friday, so one that isn't over reaches the week after.
  ['Over 6 inches expected: Snow Emergency declared', ['possible 2026-01-23 2026-02-01']],
  ['Snow Emergency over: Parking on routes can resume', ['possible 2026-01-23 2026-01-25']],
  ['Snow Emergency is over', ['possible 2026-01-23 2026-01-25']],
  ['No Snow Emergency declared', []],
  ['City has not declared a Snow Emergency', []],
]) {
  test(`reads "${title}"`, () => {
    const sent = '2026-01-23T08:00-05:00';
    assert.deepEqual(brief(classify([snow(sent, title)], Date.parse(sent))), want);
  });
}

test('a snow emergency lifted on a Sunday afternoon has no pickups left to affect', () => {
  const sent = '2026-01-25T14:00-05:00';
  assert.deepEqual(classify([snow(sent, 'Snow Emergency lifted')], Date.parse(sent)), []);
});

test('separate storms are separate closures', () => {
  assert.deepEqual(
    brief(classify([snow('2026-01-06T08:00-05:00'), snow('2026-02-03T14:00-05:00')], Date.parse('2026-02-04T08:00-05:00'))),
    ['possible 2026-01-06 2026-01-11', 'possible 2026-02-04 2026-02-08'],
  );
});

test('dates cross the new year', () => {
  const notice = say('Trash collection is suspended Monday, January 4.', '2026-12-31T09:00-05:00');
  assert.deepEqual(brief(classify([notice], Date.parse('2026-12-31T12:00-05:00'))), ['suspended 2027-01-04 2027-01-04']);
});
