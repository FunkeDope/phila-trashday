// Looks up addresses in the city's Address Information System (AIS).

import { inCenterCity } from './explain.js';

const AIS_URL = 'https://api.phila.gov/ais/v1/addresses/';
const TIMEOUT_MS = 20_000;

const DAYS = new Set(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);

// lookup returns the properties an address could mean: none if the city
// doesn't know it, and several if it leaves something out, like North or
// South Broad St. It throws if the city doesn't answer.
export async function lookup(address, fetchFn = fetch) {
  // No headers are set, so browsers send this without a CORS preflight.
  const res = await fetchFn(AIS_URL + encodeURIComponent(address), { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status === 404) {
    return [];
  }
  if (!res.ok) {
    throw new Error(`AIS answered ${res.status}`);
  }
  return parseProperties(await res.json(), address);
}

// lookupSimilar returns the properties at an address without its direction,
// for one the city doesn't know: N Pennock St is PENNOCK ST in its records.
export async function lookupSimilar(address, fetchFn = fetch) {
  const without = address.replace(/^(\S+) [NSEW] (?=\S+ \S)/, '$1 ');
  return without === address ? [] : lookup(without, fetchFn);
}

// parseProperties returns the properties in an AIS response, as an address
// the name of its days' schedule file, and whether it has Center City's hours. days is empty when the city lists
// no collection day.
export function parseProperties(body, query) {
  const properties = [];
  for (const { properties: p, geometry } of body.features ?? []) {
    if (p?.street_address && !properties.some((q) => q.address === p.street_address)) {
      properties.push({ address: p.street_address, days: daysOf(p), centerCity: inCenterCity(geometry?.coordinates) });
    }
  }
  // A building also matches each of its units, so an exact match is the one
  // that was meant.
  const exact = properties.find((p) => p.address === query);
  return exact ? [exact] : properties;
}

function daysOf({ rubbish_recycle_day: primary, secondary_rubbish_day: secondary }) {
  const [first, second] = [primary, secondary].map((d) => String(d ?? '').toLowerCase());
  if (!DAYS.has(first)) {
    return '';
  }
  return DAYS.has(second) && second !== first ? `${first}-${second}` : first;
}
