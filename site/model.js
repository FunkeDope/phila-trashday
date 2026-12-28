// Turns an address's schedule into everything a design shows, so the designs
// only lay it out. Nothing here touches the page.

import { displayAddress } from './address.js';
import { explain, recordSource, setOut, SOURCES } from './explain.js';
import { checkedNote, closureNotice } from './status.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const at = (date) => Date.parse(`${date}T00:00:00Z`);
const addDays = (date, n) => new Date(at(date) + n * DAY_MS).toISOString().slice(0, 10);
const format = (options) => {
  const formatter = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options });
  return (date) => formatter.format(at(date));
};
const longDate = format({ weekday: 'long', month: 'long', day: 'numeric' });
const shortDate = format({ weekday: 'short', month: 'short', day: 'numeric' });

const NO_SECOND_IN_HOLIDAY_WEEK = 'No second trash day in holiday weeks.';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// describe names a date in the ways designs need. away is in days from today.
function describe(date, today) {
  const away = Math.round((at(date) - at(today)) / DAY_MS);
  let relative = `in ${away} days`;
  if (away === -1) {
    relative = 'yesterday';
  } else if (away === 0) {
    relative = 'today';
  } else if (away === 1) {
    relative = 'tomorrow';
  }
  return { date, long: longDate(date), short: shortDate(date), away, relative };
}

// hourInPhilly is the hour there, from 0 to 23.
const hourFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' });
const hourInPhilly = (now) => Number(hourFormat.format(now));

// setOutWindow is when bins go out for a pickup, and the evening they do.
function setOutWindow(date, centerCity, today, now) {
  const { evening, from, until } = setOut(date, centerCity);
  return {
    ...describe(evening, today),
    isTonight: evening === today,
    from,
    until,
    // The City's time has passed, though the truck may not have come.
    isPastUntil: date === today && hourInPhilly(now) >= Number.parseInt(until, 10),
    note: centerCity ? 'Center City hours: Vine St to Bainbridge St, river to river.' : '',
    source: SOURCES.rules,
  };
}

function pickup(item, data, closures, today, now) {
  const { text, source, isRegular, holiday } = explain(item, data.holidays);
  const notice = item.skipped ? null : closureNotice(item, closures);
  let state = 'regular';
  if (item.skipped) {
    state = 'canceled';
  } else if (item.status) {
    state = item.status;
  } else if (item.moved) {
    state = 'moved';
  }
  return {
    ...describe(item.date, today),
    state,
    kinds: item.skipped ? [] : item.kinds,
    isSecond: item.skipped || item.slot === 'secondary',
    usual: item.moved ? describe(item.scheduled_date, today) : null,
    // The holiday a pickup moved or was canceled for.
    holiday: holiday ?? null,
    goesOut: state === 'canceled' || state === 'suspended' ? null : setOutWindow(item.date, data.centerCity, today, now),
    reason: { text, source: isRegular ? recordSource(data.address) : source ?? null },
    alert: notice && { text: notice.text, title: notice.title, url: notice.url },
  };
}

// buildModel returns what a design shows. data is a schedule file with its
// address, days, centerCity and warning; now is in milliseconds and today is
// the date in Philadelphia.
export function buildModel({ data, closures, now, today }) {
  const pickups = [...data.collections, ...data.skipped.map((s) => ({ ...s, skipped: true }))]
    .filter((item) => item.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((item) => pickup(item, data, closures, today, now));

  const next = pickups.find((p) => p.state !== 'canceled' && p.state !== 'suspended') ?? null;
  const checked = checkedNote(closures, now);
  const record = recordSource(data.address);
  const day = (name, kinds) => ({ name, index: DAYS.indexOf(name), kinds });

  return {
    today,
    address: displayAddress(data.address),
    warning: data.warning,
    next,
    goesOut: next?.goesOut ?? null,
    // Pickups that would have come before next, but won't.
    missed: next ? pickups.slice(0, pickups.indexOf(next)) : pickups,
    pickups,
    closures: { isKnown: checked.known, text: checked.text, source: SOURCES.alerts },
    normal: {
      first: day(data.primary_day, ['trash', 'recycling']),
      second: data.secondary_day ? day(data.secondary_day, ['trash']) : null,
      record,
      lookup: SOURCES.lookup,
    },
    twice: {
      isEligible: Boolean(data.secondary_day),
      answer: data.secondary_day
        ? `Yes. The City’s record for this address lists ${data.secondary_day} as a second trash day.`
        : 'No. The City’s record for this address lists no second trash day.',
      answerSource: record,
      why: 'The City chose areas with high population density, many multi-family homes and limited room to store trash.',
      areas: [
        { name: 'South Philadelphia and Center City', bounds: 'Callowhill St to Pattison Ave, 30th St to Delaware Ave', source: SOURCES.twiceSouth },
        { name: 'North Philadelphia, west of Broad St', bounds: 'Vine St to Hunting Park Ave, Broad St to the Schuylkill', source: SOURCES.twice },
        { name: 'North Philadelphia, east of Broad St', bounds: 'Vine St to Glenwood Ave, Broad St to the Delaware', source: SOURCES.twice },
      ],
      rules: [
        { text: 'Recycling is only collected on the first day.', source: SOURCES.twice },
        { text: NO_SECOND_IN_HOLIDAY_WEEK, source: SOURCES.twice },
      ],
      holidayRule: NO_SECOND_IN_HOLIDAY_WEEK,
    },
    holidays: data.holidays.filter((h) => h.date >= today).map((h) => ({ ...describe(h.date, today), name: h.name || 'Holiday' })),
    holidayNote: 'The City may announce changes.',
    sources: [record, ...Object.values(SOURCES)],
  };
}

// weekOf returns the seven dates of the week, Sunday first, that date is in.
export function weekOf(date) {
  const sunday = addDays(date, -new Date(at(date)).getUTCDay());
  return Array.from({ length: 7 }, (_, i) => addDays(sunday, i));
}

export { addDays, shortDate, longDate };
