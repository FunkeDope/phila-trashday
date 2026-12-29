// The calendar for an address: a file to add with a reminder at any time, and
// a link to subscribe to. The site has a feed for a reminder at each quarter
// of an hour, and the file is a feed with the exact time put in.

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
