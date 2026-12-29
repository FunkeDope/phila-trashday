// Calendar dates in Philadelphia, as YYYY-MM-DD strings, which sort and
// compare correctly. Everything on the site and in the collector that works
// with dates uses these, so none of it depends on where the browser is.

const DAY_MS = 24 * 60 * 60 * 1000;

const parts = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit',
});

// local returns the date and hour in Philadelphia at a time in milliseconds.
export function local(ms) {
  const p = Object.fromEntries(parts.formatToParts(ms).map(({ type, value }) => [type, value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

const at = (date) => Date.parse(`${date}T00:00:00Z`);

export function addDays(date, n) {
  return new Date(at(date) + n * DAY_MS).toISOString().slice(0, 10);
}

// daysBetween returns how many days to is after from, negative if it's before.
export function daysBetween(from, to) {
  return Math.round((at(to) - at(from)) / DAY_MS);
}

// weekday is 0 for Sunday to 6 for Saturday.
export function weekday(date) {
  return new Date(at(date)).getUTCDay();
}

// Collection weeks run from Monday to Sunday, as the City's holiday rules do.

export function mondayOf(date) {
  return addDays(date, -((weekday(date) + 6) % 7));
}

export function endOfWeek(date) {
  return addDays(mondayOf(date), 6);
}

function formatter(options) {
  const format = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options });
  return (date) => format.format(at(date));
}

// longDate is like "Saturday, January 2".
export const longDate = formatter({ weekday: 'long', month: 'long', day: 'numeric' });
// shortDate is like "Sat, Jan 2".
export const shortDate = formatter({ weekday: 'short', month: 'short', day: 'numeric' });

// clockTime writes a time like "18:05" as "6:05 PM".
export function clockTime(time) {
  const [hour, minute] = time.split(':');
  return `${hour % 12 || 12}:${minute} ${hour < 12 ? 'AM' : 'PM'}`;
}
