// Keeps addresses in this browser's storage: the one being viewed, the saved
// ones, and what the city last said about each. Nothing is sent anywhere.

const KEYS = {
  current: 'phila-trashday.address',
  alarm: 'phila-trashday.alarm',
  saved: 'phila-trashday.saved',
  lookups: 'phila-trashday.lookups',
  design: 'phila-trashday.design',
};

const MAX_LOOKUPS = 20;

export class Store {
  // storage is the browser's local storage, and session its session storage,
  // which lasts as long as the tab.
  constructor(storage, session = null) {
    this.storage = storage;
    this.session = session;
  }

  // Storage can throw in private windows or with site data blocked, and the
  // page works without it.
  #get(key, storage = this.storage) {
    try {
      return storage.getItem(key) || '';
    } catch {
      return '';
    }
  }

  #set(key, value, storage = this.storage) {
    try {
      storage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  #getList(key) {
    try {
      const value = JSON.parse(this.#get(key));
      // Something else on this host could have written anything here.
      return Array.isArray(value) ? value.filter((item) => typeof item?.address === 'string') : [];
    } catch {
      return [];
    }
  }

  // first is the address to open with. Reloading a tab keeps the one it was
  // showing. A new visit opens the saved address set to open first, or else
  // the last one looked at.
  get first() {
    return this.#get(KEYS.current, this.session) || this.saved.find((a) => a.default)?.address || this.#get(KEYS.current);
  }

  // view keeps the address being shown.
  view(address) {
    this.#set(KEYS.current, address);
    this.#set(KEYS.current, address, this.session);
  }

  get alarm() {
    return this.#get(KEYS.alarm);
  }

  set alarm(alarm) {
    this.#set(KEYS.alarm, alarm);
  }

  get design() {
    return this.#get(KEYS.design);
  }

  set design(id) {
    this.#set(KEYS.design, id);
  }

  // saved returns the saved addresses, oldest first.
  get saved() {
    return this.#getList(KEYS.saved);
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
    const others = this.#getList(KEYS.lookups).filter((l) => l.address !== property.address);
    this.#set(KEYS.lookups, JSON.stringify([{ ...property, at: now }, ...others].slice(0, MAX_LOOKUPS)));
  }

  recall(address) {
    return this.#getList(KEYS.lookups).find((l) => l.address === address);
  }

  // forget drops what the city last said about an address, once it says
  // something else: the page opens with what's remembered.
  forget(address) {
    const lookups = this.#getList(KEYS.lookups);
    if (lookups.some((l) => l.address === address)) {
      this.#set(KEYS.lookups, JSON.stringify(lookups.filter((l) => l.address !== address)));
    }
  }
}

// sameLookup tells whether two answers from the city give an address the
// same schedule, so a page showing one needn't be redrawn for the other.
export function sameLookup(a, b) {
  return a.address === b.address && a.days === b.days;
}
