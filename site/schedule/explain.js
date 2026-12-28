// Says which City page each pickup's date comes from, and which holiday
// changed it.

import { mondayOf, daysBetween } from '../lib/dates.js';

// SOURCES are the City's pages the rules come from.
export const SOURCES = {
  // "Trash and recyclables are not collected on City holidays. … will be one
  // day behind schedule for the rest of the week after a holiday."
  holidays: {
    title: 'City holidays and closures',
    url: 'https://www.phila.gov/city-holidays-and-closures/',
  },
  // "Thursday's materials picked up on Saturday and Friday's materials picked
  // up on Sunday, November 29."
  thanksgiving: {
    title: 'Thanksgiving notice, Nov 2026',
    url: 'https://www.phila.gov/2026-11-25-thanksgiving-holiday-trash-and-recycling-collection-schedule-2/',
  },
  // Callowhill St to Pattison Ave, 30th St to Delaware Ave.
  twiceSouth: {
    title: 'Twice-weekly notice, Dec 2024',
    url: 'https://www.phila.gov/2024-12-02-city-of-philadelphia-announces-twice-a-week-trash-collection-in-south-philadelphia-and-center-city/',
  },
  // North Philadelphia, both sides of Broad St. "There will be NO second
  // collections during a City-observed holiday week."
  twice: {
    title: 'Twice-weekly notice, Jan 2026',
    url: 'https://www.phila.gov/2026-01-06-phase-2-of-twice-weekly-trash-collection-launches-in-north-philadelphia/',
  },
  rules: {
    title: 'Trash and recycling rules',
    url: 'https://www.phila.gov/departments/department-of-sanitation/about/rules-and-regulations/residential-trash-and-recycling-rules/',
  },
  lookup: {
    title: 'City’s collection day lookup',
    url: 'https://www.phila.gov/services/trash-recycling-city-upkeep/find-your-trash-and-recycling-collection-day/',
  },
  // The data feed itself, not a web page.
  alerts: {
    title: 'Emergency Management alerts',
    url: 'https://member.everbridge.net/nixle/eventSubscription/453003085612339/60423/page?pageNo=1&pageSize=100',
  },
};

// recordSource is the City's record for an address, which has its days.
export function recordSource(address) {
  return { title: 'City address record', url: `https://api.phila.gov/ais/v1/addresses/${encodeURIComponent(address)}` };
}

// explain returns the page a pickup's date comes from, or null for a date the
// City gave in an alert, and the holiday that moved or canceled the pickup.
export function explain(item, { address, holidays }) {
  if (item.skipped) {
    return { source: SOURCES.twice, holiday: item.holiday };
  }
  if (!item.moved) {
    return { source: recordSource(address), holiday: null };
  }
  if (item.status === 'rescheduled') {
    return { source: null, holiday: null };
  }
  const monday = mondayOf(item.scheduled_date);
  const cause = holidays.filter((h) => h.date >= monday && h.date < item.date);
  return {
    // Only Thanksgiving's two holidays move a pickup more than a day.
    source: daysBetween(item.scheduled_date, item.date) === 1 ? SOURCES.holidays : SOURCES.thanksgiving,
    holiday: cause.map((h) => h.name).join(' and ') || null,
  };
}
