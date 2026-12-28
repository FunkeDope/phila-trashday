// Says why each pickup is when it is, and which City page says so.

// SOURCES are the City's pages the rules come from, with their own words.
export const SOURCES = {
  holidays: {
    title: 'City holidays and closures',
    url: 'https://www.phila.gov/city-holidays-and-closures/',
    quote: 'Trash and recyclables are not collected on City holidays. … will be one day behind schedule for the rest of the week after a holiday.',
  },
  thanksgiving: {
    title: 'Thanksgiving notice, Nov 2026',
    url: 'https://www.phila.gov/2026-11-25-thanksgiving-holiday-trash-and-recycling-collection-schedule-2/',
    quote: 'Thursday’s materials picked up on Saturday and Friday’s materials picked up on Sunday, November 29.',
  },
  twiceSouth: {
    title: 'Twice-weekly notice, Dec 2024',
    url: 'https://www.phila.gov/2024-12-02-city-of-philadelphia-announces-twice-a-week-trash-collection-in-south-philadelphia-and-center-city/',
    quote: 'Callowhill Street to Pattison Avenue, between the Schuylkill Expressway (30th Street) and Delaware Avenue.',
  },
  twice: {
    title: 'Twice-weekly notice, Jan 2026',
    url: 'https://www.phila.gov/2026-01-06-phase-2-of-twice-weekly-trash-collection-launches-in-north-philadelphia/',
    quote: 'These communities were selected due to their high population density, numerous multi-family residences, and limited waste storage capacity. … There will be NO second collections during a City-observed holiday week.',
  },
  rules: {
    title: 'Trash and recycling rules',
    url: 'https://www.phila.gov/departments/department-of-sanitation/about/rules-and-regulations/residential-trash-and-recycling-rules/',
  },
  lookup: {
    title: 'City’s collection day lookup',
    url: 'https://www.phila.gov/services/trash-recycling-city-upkeep/find-your-trash-and-recycling-collection-day/',
  },
  alerts: {
    title: 'Emergency Management alerts',
    url: 'https://member.everbridge.net/nixle/eventSubscription/453003085612339/60423/page?pageNo=1&pageSize=100',
    note: 'Closures come from these alerts. This is the data feed itself, not a web page.',
  },
};

// recordSource is the City's record for an address, which has its days.
export function recordSource(address) {
  return { title: 'City address record', url: `https://api.phila.gov/ais/v1/addresses/${encodeURIComponent(address)}` };
}

const DAY_MS = 24 * 60 * 60 * 1000;
const at = (date) => Date.parse(`${date}T00:00:00Z`);
const addDays = (date, n) => new Date(at(date) + n * DAY_MS).toISOString().slice(0, 10);
const mondayOf = (date) => addDays(date, -((new Date(at(date)).getUTCDay() + 6) % 7));
const format = (options) => {
  const formatter = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options });
  return (date) => formatter.format(at(date));
};
const weekday = format({ weekday: 'long' });
const shortDate = format({ weekday: 'short', month: 'short', day: 'numeric' });

const named = (holidays) => holidays.map((h) => `${h.name} (${shortDate(h.date)})`).join(' and ');

// explain gives the reason for a pickup, or for one that's skipped, with the
// source that says so. isRegular marks ones whose source is the address's
// record, which has their days.
export function explain(item, holidays) {
  if (item.skipped) {
    const monday = mondayOf(item.date);
    const cause = holidays.filter((h) => h.name === item.holiday && mondayOf(h.date) === monday);
    return {
      text: `Second pickup canceled: ${cause.length > 0 ? named(cause) : item.holiday} is a City holiday that week.`,
      source: SOURCES.twice,
      holiday: item.holiday,
    };
  }
  const usual = weekday(item.scheduled_date);
  if (item.moved && item.status !== 'rescheduled') {
    const days = (at(item.date) - at(item.scheduled_date)) / DAY_MS;
    const monday = mondayOf(item.scheduled_date);
    const cause = holidays.filter((h) => h.date >= monday && h.date < item.date);
    return {
      text: `Moved from ${usual}, ${days === 1 ? '1 day' : `${days} days`} later: ${named(cause)}.`,
      source: days === 1 ? SOURCES.holidays : SOURCES.thanksgiving,
      holiday: cause.map((h) => h.name).join(' and '),
    };
  }
  if (item.moved) {
    return { text: `Moved from ${usual} by the City.` };
  }
  return { text: item.slot === 'secondary' ? `Regular ${usual} second pickup.` : `Regular ${usual} pickup.`, isRegular: true };
}
