// The calendar for an address: links that add it to Google's and Apple's, a
// file with a reminder at any time, and a link to subscribe to. The site has a feed for a reminder at each quarter
// of an hour, and the file is a feed with the exact time put in.

import { addDays } from '../lib/dates.js';

export const DEFAULT_ALARM = '18:00';

// isAlarm tells whether value is a time, like "18:05", or "off".
export const isAlarm = (value) => value === 'off' || /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

// feedAlarm is the reminder of the feed for alarm: the last quarter of an
// hour by then, so it's never late.
export function feedAlarm(alarm) {
  if (alarm === 'off') {
    return alarm;
  }
  const [hour, minute] = alarm.split(':');
  return `${hour}:${String(minute - minute % 15).padStart(2, '0')}`;
}

export const feedPath = (days, alarm) => `calendars/${days}/${feedAlarm(alarm).replace(':', '')}.ics`;

// withAlarm returns a feed with its reminders moved to alarm, the day before
// each pickup.
export function withAlarm(feed, alarm) {
  if (alarm === 'off') {
    return feed;
  }
  const [hour, minute] = alarm.split(':').map(Number);
  return feed.replace(/^TRIGGER:.*$/gm, `TRIGGER:-PT${24 * 60 - hour * 60 - minute}M`);
}

// appleLink subscribes to a feed in Apple's Calendar.
export const appleLink = (url) => url.replace(/^https?:/, 'webcal:');

// googleLink subscribes to a feed in Google Calendar on a computer. Its phone
// apps can't subscribe to one, so googleEvent is for those.
export const googleLink = (url) => `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(appleLink(url))}`;

// googleEvent opens Google Calendar with a weekly event filled in, for the
// nights the bins usually go out, at the reminder's time. Google can't be
// given the weeks a holiday moves, so the event says to check the page. It
// starts from a pickup on its usual day, and is null if there isn't one.
export function googleEvent({ alarm, pickups, usual, page }) {
  const first = pickups.find((p) => p.goesOut && !p.usual);
  if (!first) {
    return null;
  }
  const nights = [usual.first, usual.second].filter(Boolean).map((day) => day.night);
  const stamp = (date, time = '') => `${date.replaceAll('-', '')}${time && `T${time.replace(':', '')}00`}`;
  const start = first.goesOut.date;
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({
    action: 'TEMPLATE',
    text: usual.second ? 'Put out trash' : 'Put out trash and recycling',
    details: `${usual.second ? `Recycling goes out ${usual.first.night} night only. ` : ''}Holidays can move or cancel a pickup. Check ${page}`,
    // A timed event starts and ends at the reminder, and one without a
    // reminder takes the whole day.
    dates: alarm === 'off' ? `${stamp(start)}/${stamp(addDays(start, 1))}` : `${stamp(start, alarm)}/${stamp(start, alarm)}`,
    ctz: 'America/New_York',
    recur: `RRULE:FREQ=WEEKLY;BYDAY=${nights.map((night) => night.slice(0, 2).toUpperCase()).join(',')}`,
  })}`;
}

// saveFile downloads text as a calendar file.
export function saveFile(text, name) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Some browsers read it only after asking whether to download it.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
