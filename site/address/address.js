// Reads and writes addresses the way the city's records do.

// Maps, so a street named Constructor isn't mistaken for a property every
// object has.
const STREET_TYPES = new Map(Object.entries({
  street: 'ST', avenue: 'AVE', boulevard: 'BLVD', drive: 'DR', road: 'RD',
  lane: 'LN', court: 'CT', place: 'PL', circle: 'CIR', terrace: 'TER',
  parkway: 'PKWY', square: 'SQ', trail: 'TRL', plaza: 'PLZ', alley: 'ALY',
  heights: 'HTS',
}));

// The other way around, so ST gives STREET.
const TYPE_NAMES = new Map([...STREET_TYPES].map(([name, type]) => [type, name.toUpperCase()]));

const DIRECTIONS = new Map(Object.entries({
  north: 'N', south: 'S', east: 'E', west: 'W',
  northeast: 'NE', northwest: 'NW', southeast: 'SE', southwest: 'SW',
}));

// The city, state and ZIP code after an address that was pasted or filled in.
const CITY = /[\s,]+(?:philadelphia|phila|philly)(?:[\s,]+(?:pa|pennsylvania))?(?:[\s,]+\d{5}(?:-\d{4})?)?[\s,]*$/i;

const isStreetType = (word) => STREET_TYPES.has(word.toLowerCase()) || TYPE_NAMES.has(word.toUpperCase());

// normalizeAddress writes an address the way the city's records do, so
// "1830 Fitzwater Street" finds "1830 FITZWATER ST". Adapted from opa-ai.
export function normalizeAddress(input) {
  return input
    .replaceAll('.', '')
    .replace(CITY, '')
    .replaceAll(',', ' ')
    .trim()
    .split(/\s+/)
    .map((word, i, words) => {
      const lower = word.toLowerCase();
      // North St is a street, not the start of one.
      const isStreet = i === words.length - 2 && isStreetType(words[i + 1]);
      if (DIRECTIONS.has(lower) && !isStreet) {
        return DIRECTIONS.get(lower);
      }
      if (STREET_TYPES.has(lower) && i > 0) {
        return STREET_TYPES.get(lower);
      }
      const ordinal = /^(\d+)(st|nd|rd|th)$/i.exec(word);
      if (ordinal && i > 0) {
        return ordinal[1] + ordinal[2].toUpperCase();
      }
      return word.toUpperCase();
    })
    .join(' ');
}

// displayAddress turns "2714 S MARVINE ST" into "2714 S Marvine St".
export function displayAddress(address) {
  return address
    .split(' ')
    .map((word) => {
      // A direction, or a number with a letter, like 1500R.
      if (/^(N|S|E|W|NE|NW|SE|SW|\d+[A-Z])$/.test(word)) {
        return word;
      }
      if (/^\d+(ST|ND|RD|TH)$/.test(word)) {
        return word.toLowerCase();
      }
      return word.charAt(0) + word.slice(1).toLowerCase();
    })
    .join(' ');
}

// expandType spells out a street type, so ST becomes STREET. Anything else is
// returned as it is.
export function expandType(word) {
  return TYPE_NAMES.get(word) ?? word;
}
