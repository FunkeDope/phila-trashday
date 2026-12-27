// Calendar dates in Philadelphia, as YYYY-MM-DD strings, which sort and
// compare correctly.

const parts = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit',
});

// local returns the date and hour in Philadelphia at a time in milliseconds.
export function local(ms) {
  const p = Object.fromEntries(parts.formatToParts(ms).map(({ type, value }) => [type, value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// weekday is 0 for Sunday to 6 for Saturday.
export function weekday(date) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

// endOfWeek returns the Sunday of date's Monday to Sunday week.
export function endOfWeek(date) {
  return addDays(date, (7 - weekday(date)) % 7);
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

const MONTH_DAY = /\b(jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*\.? (\d{1,2})(?!\d)/gi;
const NUMERIC = /\b(\d{1,2})\/(\d{1,2})(?!\d)/g;
const WEEKDAY = new RegExp(`\\b(${WEEKDAYS.join('|')})\\b`, 'gi');

// datesIn returns the dates a sentence names, sorted. sent is the day it was
// sent, which settles the year and what a bare weekday or "tomorrow" means.
export function datesIn(sentence, sent) {
  let dates = [
    ...[...sentence.matchAll(MONTH_DAY)].map(([, m, d]) => nearest(MONTHS.indexOf(m.slice(0, 3).toLowerCase()) + 1, Number(d), sent)),
    ...[...sentence.matchAll(NUMERIC)].map(([, m, d]) => nearest(Number(m), Number(d), sent)),
  ].filter(Boolean);
  if (dates.length === 0) {
    dates = [...sentence.matchAll(WEEKDAY)].map(([, name]) => {
      const ahead = (WEEKDAYS.indexOf(name.toLowerCase()) - weekday(sent) + 7) % 7;
      return addDays(sent, ahead);
    });
  }
  if (/\btomorrow\b/i.test(sentence)) {
    dates.push(addDays(sent, 1));
  }
  if (/\b(today|tonight)\b/i.test(sentence)) {
    dates.push(sent);
  }
  dates = [...new Set(dates)].sort();
  if (dates.length === 2 && /\b(through|thru)\b|\d\s*[-–]\s*\w/i.test(sentence)) {
    const [first, last] = dates;
    dates = [];
    for (let d = first; d <= last; d = addDays(d, 1)) {
      dates.push(d);
    }
  }
  return dates;
}

// nearest returns the date with a month and day closest to sent, so an alert
// in December can name a day in January.
function nearest(month, day, sent) {
  const year = Number(sent.slice(0, 4));
  const pad = (n) => String(n).padStart(2, '0');
  const distance = (d) => Math.abs(Date.parse(d) - Date.parse(sent));
  return [year - 1, year, year + 1]
    .map((y) => `${y}-${pad(month)}-${pad(day)}`)
    // Dates that don't exist, like 2/30, don't survive the round trip.
    .filter((d) => !Number.isNaN(Date.parse(d)) && addDays(d, 0) === d)
    .sort((a, b) => distance(a) - distance(b))[0];
}
