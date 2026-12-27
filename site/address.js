// Reads and writes addresses the way the city's records do.

const STREET_TYPES = {
  street: 'ST', avenue: 'AVE', boulevard: 'BLVD', drive: 'DR', road: 'RD',
  lane: 'LN', court: 'CT', place: 'PL', circle: 'CIR', terrace: 'TER',
  parkway: 'PKWY', square: 'SQ', trail: 'TRL',
};

const DIRECTIONS = {
  north: 'N', south: 'S', east: 'E', west: 'W',
  northeast: 'NE', northwest: 'NW', southeast: 'SE', southwest: 'SW',
};

// normalizeAddress writes an address the way the city's records do, so
// "1830 Fitzwater Street" finds "1830 FITZWATER ST". Adapted from opa-ai.
export function normalizeAddress(input) {
  return input
    .trim()
    .replaceAll('.', '')
    .split(/\s+/)
    .map((word, i) => {
      const lower = word.toLowerCase();
      if (DIRECTIONS[lower]) {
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

// searchPrefixes turns an address still being typed into the prefixes to
// look for. When the last word could be the start of a street type, like
// "str" or "aven", the abbreviated form is tried too, since the records say
// ST and AVE and would never match STR. The literal form stays, because
// "1830 S STR" could just as well be the start of STRAWBERRY.
export function searchPrefixes(query) {
  const words = query.trim().split(/\s+/);
  const prefixes = [normalizeAddress(words.join(' '))];
  const last = words.at(-1).toLowerCase();
  if (words.length > 2 && last.length >= 3) {
    const type = Object.keys(STREET_TYPES).find((t) => t.startsWith(last));
    if (type) {
      const abbreviated = normalizeAddress([...words.slice(0, -1), STREET_TYPES[type]].join(' '));
      if (abbreviated !== prefixes[0]) {
        prefixes.push(abbreviated);
      }
    }
  }
  return prefixes.map((p) => p.replace(/[^A-Z0-9 ,'#/&-]/g, '')).filter((p) => p.length >= 3);
}
