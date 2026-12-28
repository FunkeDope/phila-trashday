// Reads and writes addresses the way the city's records do.

const STREET_TYPES = {
  street: 'ST', avenue: 'AVE', boulevard: 'BLVD', drive: 'DR', road: 'RD',
  lane: 'LN', court: 'CT', place: 'PL', circle: 'CIR', terrace: 'TER',
  parkway: 'PKWY', square: 'SQ', trail: 'TRL', plaza: 'PLZ', alley: 'ALY',
  heights: 'HTS',
};

const DIRECTIONS = {
  north: 'N', south: 'S', east: 'E', west: 'W',
  northeast: 'NE', northwest: 'NW', southeast: 'SE', southwest: 'SW',
};

function isStreetType(word) {
  return Object.hasOwn(STREET_TYPES, word.toLowerCase()) || Object.values(STREET_TYPES).includes(word.toUpperCase());
}

// normalizeAddress writes an address the way the city's records do, so
// "1830 Fitzwater Street" finds "1830 FITZWATER ST". Adapted from opa-ai.
export function normalizeAddress(input) {
  return input
    .trim()
    .replaceAll('.', '')
    .split(/\s+/)
    .map((word, i, words) => {
      const lower = word.toLowerCase();
      // North St is a street, not the start of one.
      const isStreet = i === words.length - 2 && isStreetType(words[i + 1]);
      if (DIRECTIONS[lower] && !isStreet) {
        return DIRECTIONS[lower];
      }
      if (STREET_TYPES[lower] && i > 0) {
        return STREET_TYPES[lower];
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
      if (/^(N|S|E|W|NE|NW|SE|SW)$/.test(word)) {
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
  const type = Object.keys(STREET_TYPES).find((t) => STREET_TYPES[t] === word);
  return type ? type.toUpperCase() : word;
}
