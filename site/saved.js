// Keeps addresses in this browser's local storage: the one being viewed, the
// saved ones, and what the city last said about each. Nothing is sent
// anywhere.

const KEYS = {
  current: 'phila-trashday.address',
  alarm: 'phila-trashday.alarm',
  saved: 'phila-trashday.saved',
  lookups: 'phila-trashday.lookups',
  layout: 'phila-trashday.design',
};

const MAX_LOOKUPS = 20;

export class Store {
  constructor(storage) {
    this.storage = storage;
  }

  // Storage can throw in private windows or with site data blocked, and the
  // page works without it.
  #get(key) {
    try {
      return this.storage.getItem(key) || '';
    } catch {
      return '';
    }
  }

  #set(key, value) {
    try {
      this.storage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  #getJSON(key, fallback) {
    try {
      const value = JSON.parse(this.#get(key));
      return Array.isArray(value) ? value : fallback;
    } catch {
      return fallback;
    }
  }

  get current() {
    return this.#get(KEYS.current);
  }

  set current(address) {
    this.#set(KEYS.current, address);
  }

  get alarm() {
    return this.#get(KEYS.alarm);
  }

  set alarm(alarm) {
    this.#set(KEYS.alarm, alarm);
  }

  get layout() {
    return this.#get(KEYS.layout);
  }

  set layout(id) {
    this.#set(KEYS.layout, id);
  }

  // saved returns the saved addresses, oldest first.
  get saved() {
    return this.#getJSON(KEYS.saved, []).filter((a) => typeof a?.address === 'string');
  }

  // The methods that change the saved addresses return false if the browser
  // didn't keep the change.

  add(address, label) {
    const saved = this.saved;
    if (saved.some((a) => a.address === address)) {
      return true;
    }
    return this.#set(KEYS.saved, JSON.stringify([
      ...saved, { address, label: label.trim().replace(/\s+/g, ' '), default: saved.length === 0 },
    ]));
  }

  makeDefault(address) {
    return this.#set(KEYS.saved, JSON.stringify(this.saved.map((a) => ({ ...a, default: a.address === address }))));
  }

  // remove forgets an address. If it was the default, the oldest one left
  // becomes the default.
  remove(address) {
    const saved = this.saved.filter((a) => a.address !== address);
    if (saved.length > 0 && !saved.some((a) => a.default)) {
      saved[0].default = true;
    }
    return this.#set(KEYS.saved, JSON.stringify(saved));
  }

  // remember keeps a lookup, for when the city's records don't answer.
  remember(property, now) {
    const others = this.#getJSON(KEYS.lookups, []).filter((l) => l.address !== property.address);
    this.#set(KEYS.lookups, JSON.stringify([{ ...property, at: now }, ...others].slice(0, MAX_LOOKUPS)));
  }

  recall(address) {
    return this.#getJSON(KEYS.lookups, []).find((l) => l.address === address);
  }

  // forget drops what the city last said about an address, once it says
  // something else: the page opens with what's remembered.
  forget(address) {
    const lookups = this.#getJSON(KEYS.lookups, []);
    if (lookups.some((l) => l.address === address)) {
      this.#set(KEYS.lookups, JSON.stringify(lookups.filter((l) => l.address !== address)));
    }
  }
}

// sameLookup tells whether two answers from the city give an address the
// same schedule, so a page showing one needn't be redrawn for the other.
export function sameLookup(a, b) {
  return a.address === b.address && a.days === b.days && Boolean(a.centerCity) === Boolean(b.centerCity);
}
