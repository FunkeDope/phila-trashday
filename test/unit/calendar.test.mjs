import assert from 'node:assert/strict';
import test from 'node:test';

import { clockTime } from '../../site/lib/dates.js';
import { device } from '../../site/page/add.js';
import { feedPath, googleEvent, isAlarm, withAlarm } from '../../site/page/calendar.js';

test('only times and off are reminders', () => {
  for (const alarm of ['00:00', '18:07', '23:59', 'off']) {
    assert.ok(isAlarm(alarm), alarm);
  }
  for (const alarm of ['', '24:00', '18:60', '6:00', '18:00:00', 'on']) {
    assert.ok(!isAlarm(alarm), alarm);
  }
});

test('the feed for a time is the last quarter of an hour', () => {
  assert.deepEqual(['00:00', '18:00', '18:14', '23:59', 'off'].map((a) => feedPath('tue', a)), [
    'calendars/tue/0000.ics', 'calendars/tue/1800.ics', 'calendars/tue/1800.ics', 'calendars/tue/2345.ics', 'calendars/tue/off.ics',
  ]);
});

test('every reminder in a feed is moved, and nothing else', () => {
  const feed = 'A\r\nTRIGGER:-PT6H\r\nB\r\nTRIGGER:-PT6H\r\n';
  assert.equal(withAlarm(feed, '18:07'), 'A\r\nTRIGGER:-PT353M\r\nB\r\nTRIGGER:-PT353M\r\n');
  assert.equal(withAlarm(feed, 'off'), feed);
});

test('times are written with AM and PM', () => {
  assert.deepEqual(['00:05', '09:30', '12:00', '18:45'].map(clockTime), ['12:05 AM', '9:30 AM', '12:00 PM', '6:45 PM']);
});

test('Google’s weekly event starts on a usual night, not one a holiday moved', () => {
  const link = (alarm, pickups) => googleEvent({ alarm, pickups, usual: { first: { night: 'Tuesday' }, second: null }, page: 'https://example.com/' });
  const moved = { usual: {}, goesOut: { date: '2026-12-30' } };
  const pickups = [moved, { usual: null, goesOut: null }, { usual: null, goesOut: { date: '2027-01-05' } }];
  const params = new URL(link('19:07', pickups)).searchParams;
  assert.equal(params.get('dates'), '20270105T190700/20270105T190700');
  assert.equal(params.get('recur'), 'RRULE:FREQ=WEEKLY;BYDAY=TU');
  assert.equal(params.get('text'), 'Put out trash and recycling');
  assert.equal(new URL(link('off', pickups)).searchParams.get('dates'), '20270105/20270106');
  assert.equal(link('19:07', [moved]), null);
});

test('an iPad that says it’s a Mac is told from one', () => {
  const userAgent = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari';
  assert.deepEqual(device({ userAgent, maxTouchPoints: 5 }), { isApple: true, isPhone: true });
  assert.deepEqual(device({ userAgent, maxTouchPoints: 0 }), { isApple: true, isPhone: false });
});
