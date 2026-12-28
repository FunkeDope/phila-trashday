// Suggests addresses from the city's property records as one is typed.
//
// One house number has a few hundred addresses at most, so they're all loaded
// once and matched here. That way none are left out, and typing the street
// doesn't wait for the network.

import { expandType, normalizeAddress } from './address.js';

const CARTO_URL = 'https://phl.carto.com/api/v2/sql';
const TIMEOUT_MS = 15_000;

// The records usually answer in under a second, but the same question can also
// take ten or fail. It's asked again at these times until there's an answer.
const ASK_AT_MS = [0, 1500, 4000];

// The records keep a property that covers several numbers as a range, like
// 1500-10 N BROAD ST. None covers more than a hundred.
const LONGEST_RANGE = 98;

const LOCATION = /^(\d+)([A-Z]?)(?:-(\d+)[A-Z]?)?( 1\/2)? (.+)$/;

// parseQuery splits what's been typed into a house number and the start of a
// street. It returns null until there's a space after the number, because
// until then it could be the start of a longer one.
export function parseQuery(query) {
  const match = /^\s*0*(\d{1,5})([a-z]?)(?:-\d+)?( 1\/2)?\s+(.*)$/i.exec(query);
  if (!match) {
    return null;
  }
  const [, number, letter, half, street] = match;
  return { number: Number(number), suffix: letter.toUpperCase() + (half ?? ''), street: street.trim() };
}

// recordsQuery returns the SQL for the properties at a number, and the ranges
// that could include it. number is a number, so there's nothing to escape.
export function recordsQuery(number) {
  const starts = [];
  for (let n = number - 2; n > 0 && n >= number - LONGEST_RANGE; n -= 2) {
    starts.push(`'${n}'`);
  }
  const ranges = starts.length > 0 ? ` OR (house_extension IS NOT NULL AND house_number IN (${starts.join(',')}))` : '';
  return `SELECT DISTINCT location FROM opa_properties_public WHERE house_number = '${number}'${ranges}`;
}

// addressesAt turns records into the addresses at a number, each with its
// street, sorted by street. An address inside a range is written on its own.
export function addressesAt(number, locations) {
  const found = new Map();
  for (const location of locations) {
    const [, start, letter, end, half, street] = LOCATION.exec(location) ?? [];
    if (!street) {
      continue;
    }
    const first = Number(start);
    if (first !== number && !(end && number > first && number <= rangeEnd(first, Number(end)))) {
      continue;
    }
    // A range's letter belongs to its first number.
    const suffix = (first === number ? letter : '') + (half ?? '');
    const address = `${number}${suffix} ${street}`;
    found.set(address, { address, suffix, street });
  }
  return [...found.values()].sort((a, b) => (
    a.street.localeCompare(b.street, 'en', { numeric: true }) || a.suffix.localeCompare(b.suffix)));
}

// rangeEnd returns a range's last number. The records shorten it to its last
// digits: 1500-10 ends at 1510, and 1498-02 at 1502.
function rangeEnd(first, end) {
  const last = end >= 100 ? end : first - (first % 100) + end;
  return last < first ? last + 100 : last;
}

// matchAddresses returns the addresses that fit what's been typed, best first.
// The direction can be left out: "18th" finds both N and S 18TH ST. It can
// also be one the records don't have, like N Pennock St, which is PENNOCK ST
// in them. Streets with a different direction are only offered when nothing
// else fits.
export function matchAddresses(addresses, { suffix, street }) {
  const words = normalizeAddress(street).replace(/[^A-Z0-9 ]/g, '').split(/\s+/).filter(Boolean);
  const ranked = addresses
    .filter((a) => a.suffix.startsWith(suffix))
    .map((a) => ({ ...a, rank: rank(words, a.street.replace(/[^A-Z0-9 ]/g, '').split(' ')) }))
    .filter((a) => a.rank < Infinity)
    // The sort is stable, so streets stay in order within a rank.
    .sort((a, b) => a.rank - b.rank);
  const fit = ranked.filter((a) => a.rank < OTHER_DIRECTION);
  return (fit.length > 0 ? fit : ranked).map((a) => a.address);
}

const NO_DIRECTION = 3;
const OTHER_DIRECTION = 4;

// rank says how well typed words fit a street: 0 from its start, 1 from after
// its direction, and 2 from a later word, like "bernard" in SAINT BERNARD.
// The rest are for a street that fits apart from the direction typed.
function rank(words, street) {
  if (words.length === 0) {
    return 0;
  }
  const afterDirection = isDirection(street[0]) && street.length > 1 ? 1 : 0;
  // The last word is the type of street, which doesn't narrow anything down.
  for (let i = 0; i < Math.max(1, street.length - 1); i++) {
    if (fits(words, street.slice(i))) {
      return i === 0 ? 0 : i === afterDirection ? 1 : 2;
    }
  }
  if (isDirection(words[0]) && words.length > 1 && fits(words.slice(1), street.slice(afterDirection))) {
    return afterDirection ? OTHER_DIRECTION : NO_DIRECTION;
  }
  return Infinity;
}

const isDirection = (word) => /^[NSEW]$/.test(word);

// fits reports whether street starts with words, of which the last may be
// unfinished.
function fits(words, street) {
  const isWord = (word, i) => word === street[i] || (word === 'ST' && street[i] === 'SAINT');
  const whole = words.slice(0, -1);
  const last = words.at(-1);
  const next = street[whole.length];
  if (next !== undefined && whole.every(isWord)
    && (isWord(last, whole.length) || next.startsWith(last) || expandType(next).startsWith(last))) {
    return true;
  }
  // Names are spaced differently in places, like MCKEAN and MC KEAN.
  return words.length > 1 && last.length > 1 && whole.join('').length > 1 && street.join('').startsWith(words.join(''));
}

// Suggester remembers the addresses at each number it has loaded.
export class Suggester {
  #loaded = new Map();

  constructor(fetchFn = (...args) => fetch(...args), askAt = ASK_AT_MS) {
    this.fetchFn = fetchFn;
    this.askAt = askAt;
  }

  // suggest returns the addresses that fit query, or null if there's no
  // number and street to go on. It throws if the records don't answer.
  async suggest(query) {
    const parsed = parseQuery(query);
    if (!parsed) {
      return null;
    }
    const { number } = parsed;
    if (!this.#loaded.has(number)) {
      const loading = this.#load(number);
      this.#loaded.set(number, loading);
      // A failure isn't remembered, so the next key tries again.
      loading.catch(() => this.#loaded.delete(number));
    }
    return matchAddresses(await this.#loaded.get(number), parsed);
  }

  // #load takes the first answer, and drops the other tries.
  async #load(number) {
    const done = new AbortController();
    const timers = [setTimeout(() => done.abort(), TIMEOUT_MS)];
    try {
      return await Promise.any(this.askAt.map(async (ms) => {
        if (ms > 0) {
          await new Promise((resolve) => {
            timers.push(setTimeout(resolve, ms));
          });
        }
        return this.#ask(number, done.signal);
      }));
    } finally {
      timers.forEach(clearTimeout);
      done.abort();
    }
  }

  async #ask(number, signal) {
    const res = await this.fetchFn(`${CARTO_URL}?q=${encodeURIComponent(recordsQuery(number))}`, {
      signal,
    });
    if (!res.ok) {
      throw new Error(`Carto answered ${res.status}`);
    }
    const { rows } = await res.json();
    return addressesAt(number, rows.map((row) => row.location ?? ''));
  }
}
