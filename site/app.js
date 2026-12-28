// Finds an address's schedule and hands it to view.js. The city's
// records give an address's pickup days, and the schedule for those days is a
// file on this site. Closures are checked live (live.js).

import { displayAddress, normalizeAddress } from './address.js';
import { lookup, lookupSimilar } from './ais.js';
import { h, sourceLink } from './dom.js';
import { SOURCES } from './explain.js';
import { applyClosures, readLive } from './live.js';
import { buildModel } from './model.js';
import { Store } from './saved.js';
import { today } from './status.js';
import { Suggester } from './suggest.js';
import { LAYOUTS, render as draw } from './view.js';

const DEFAULT_ALARM = '20:00';
const ALARMS = [
  ['18:00', '6 PM'], ['19:00', '7 PM'], ['20:00', '8 PM'], ['21:00', '9 PM'], ['22:00', '10 PM'], ['off', 'No reminder'],
].map(([value, label]) => ({ value, label }));

// How many addresses to offer when one could mean several.
const MAX_CHOICES = 10;

// How long to wait for more typing before asking the city's lookup.
const LOOKUP_PAUSE_MS = 500;

const $ = (id) => document.getElementById(id);

// siteURL returns the address of one of the site's files, wherever the site
// is hosted.
const siteURL = (path) => new URL(path, document.baseURI);

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const store = new Store(storage());

const state = {
  // data is the schedule being shown, with its address and days.
  data: null,
  // closures is closures.json, or null if it couldn't be read.
  closures: null,
};

// copyField copies a text field's value and reports whether it worked. The
// Clipboard API only exists on HTTPS pages, and on the network this page is
// usually plain HTTP, so it falls back to selecting the text and copying the
// selection, which browsers still allow there. If that fails too, the text
// is left selected so a keyboard shortcut copies it.
async function copyField(field) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(field.value);
      return true;
    } catch {
      // Denied, so try the selection.
    }
  }
  field.focus();
  field.setSelectionRange(0, field.value.length);
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  if (copied) {
    field.setSelectionRange(0, 0);
    field.blur();
  }
  return copied;
}

// What the page shows and does

function calendarLinks() {
  const alarm = ALARMS.some((a) => a.value === store.alarm) ? store.alarm : DEFAULT_ALARM;
  const url = siteURL(`calendars/${state.data.days}/${alarm.replace(':', '')}.ics`).toString();
  return { alarm, url, webcal: url.replace(/^https?:/, 'webcal:'), json: siteURL(`schedules/${state.data.days}.json`).toString() };
}

function savedAddresses() {
  return store.saved.map((a) => ({
    id: a.address, label: a.label, address: displayAddress(a.address), isDefault: a.default, isCurrent: a.address === state.data?.address,
  }));
}

function currentModel() {
  const now = Date.now();
  const model = buildModel({ data: state.data, closures: state.closures, now, today: isoDate(today(now)) });
  const saved = savedAddresses();
  return { ...model, calendar: { alarms: ALARMS, ...calendarLinks() }, saved, savedAs: saved.find((a) => a.isCurrent) ?? null };
}

function isoDate(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// change redraws after a change to the saved addresses, and returns whether
// the browser kept it.
function change(kept) {
  if (kept) {
    render();
  }
  return kept;
}

const actions = {
  // setAlarm changes the reminder and returns the new calendar links.
  setAlarm(value) {
    store.alarm = value;
    return calendarLinks();
  },
  copy: copyField,
  save: (label) => change(store.add(state.data.address, label)),
  makeDefault: () => change(store.makeDefault(state.data.address)),
  remove: () => change(store.remove(state.data.address)),
  show: (id) => showAddress(id),
};

// Views

function render() {
  if (!state.data) {
    clear('');
    $('intro').hidden = false;
    const saved = savedAddresses();
    $('intro-saved').hidden = saved.length === 0;
    $('intro-saved').replaceChildren(...saved.map((a) => (
      h('button', { type: 'button', onclick: () => actions.show(a.id) }, a.label ? `${a.label}: ${a.address}` : a.address))));
    return;
  }
  clear('');
  const model = currentModel();
  $('address').value = model.address;
  $('result').hidden = false;
  draw($('result'), model, actions, layout());
  document.title = `${model.address}: Philadelphia trash day`;
}

// clear hides everything below the search and shows a message, if there is
// one.
function clear(message) {
  $('intro').hidden = true;
  $('result').hidden = true;
  $('choices').hidden = true;
  $('search-error').hidden = !message;
  $('search-error').textContent = message;
  document.title = 'Philadelphia trash day';
}

function showError(message) {
  state.data = null;
  clear(message);
}

// showChoices asks which of several addresses was meant.
function showChoices(properties) {
  showError('');
  $('choices').hidden = false;
  $('choices-more').hidden = properties.length <= MAX_CHOICES;
  $('choices-list').replaceChildren(...properties.slice(0, MAX_CHOICES).map((p) => (
    h('button', { type: 'button', onclick: () => showProperty(p, '') }, displayAddress(p.address)))));
}

async function showAddress(address) {
  $('show').disabled = true;
  try {
    let properties;
    let similar = [];
    try {
      properties = await lookup(address);
      if (properties.length === 0) {
        similar = await lookupSimilar(address);
      }
    } catch {
      const last = store.recall(address);
      if (!last) {
        showError('The City’s address records didn’t answer. Try again in a few minutes.');
        return;
      }
      const when = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(last.at);
      await showProperty(last, `The City’s address records didn’t answer, so these pickup days are from ${when}.`);
      return;
    }
    if (similar.length > 0) {
      // It isn't quite what was typed, so it's offered rather than shown.
      showChoices(similar);
    } else if (properties.length === 0) {
      showError(`The City has no property at ${displayAddress(address)}. Write it like 1830 Fitzwater St.`);
    } else if (properties.length > 1) {
      showChoices(properties);
    } else {
      await showProperty(properties[0], '');
    }
  } finally {
    $('show').disabled = false;
  }
}

async function getJSON(path) {
  const res = await fetch(siteURL(path), { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error(`${path} answered ${res.status}`);
  }
  return res.json();
}

// readClosures checks the City's alerts now, or falls back to the copy
// published with the site.
async function readClosures() {
  try {
    return await readLive(Date.now());
  } catch {
    return getJSON('data/closures.json');
  }
}

// showProperty shows the schedule for a property's days. warning is set when
// they're from an older lookup.
async function showProperty(property, warning) {
  const { address, days, centerCity } = property;
  if (!days) {
    showError(`The City lists no collection day for ${displayAddress(address)}.`);
    return;
  }
  const [schedule, closures] = await Promise.allSettled([getJSON(`schedules/${days}.json`), readClosures()]);
  if (schedule.status === 'rejected') {
    showError('The schedule didn\'t load. Check your connection and try again.');
    return;
  }
  if (!warning) {
    store.remember({ address, days, centerCity }, Date.now());
  }
  store.current = address;
  state.closures = closures.status === 'fulfilled' ? closures.value : null;
  const data = state.closures ? applyClosures(schedule.value, state.closures.closures) : schedule.value;
  state.data = { ...data, address, days, centerCity, warning };
  render();
}

// The address search box: a combobox over the city's records.

function wireSearch() {
  const input = $('address');
  const list = $('suggestions');
  const suggester = new Suggester();
  let options = [];
  let active = -1;
  // searches counts what's been typed or closed, so an answer that arrives
  // after either is ignored.
  let searches = 0;

  function close() {
    searches++;
    list.hidden = true;
    $('suggest-note').textContent = '';
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  }

  function highlight(i) {
    active = i;
    [...list.children].forEach((li, j) => li.setAttribute('aria-selected', String(j === i)));
    if (i < 0) {
      input.removeAttribute('aria-activedescendant');
      return;
    }
    const li = list.children[i];
    input.setAttribute('aria-activedescendant', li.id);
    // Only the list scrolls, not the page.
    if (li.offsetTop < list.scrollTop) {
      list.scrollTop = li.offsetTop;
    } else if (li.offsetTop + li.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = li.offsetTop + li.offsetHeight - list.clientHeight;
    }
  }

  function choose(address) {
    input.value = displayAddress(address);
    close();
    showAddress(address);
  }

  function open(addresses) {
    options = addresses;
    list.replaceChildren(...addresses.map((address, i) => {
      const li = document.createElement('li');
      li.id = `suggestion-${i}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', 'false');
      li.textContent = displayAddress(address);
      li.addEventListener('click', () => choose(address));
      li.addEventListener('mousemove', () => {
        if (active !== i) {
          highlight(i);
        }
      });
      return li;
    }));
    list.hidden = false;
    list.scrollTop = 0;
    // Fit the list in what's left of the window, if that's enough to use.
    const room = window.innerHeight - input.getBoundingClientRect().bottom - 24;
    list.style.maxHeight = `min(22rem, ${Math.max(room, 200)}px)`;
    input.setAttribute('aria-expanded', 'true');
    highlight(-1);
  }

  // Clicking the list, or its scrollbar, leaves the address focused.
  list.addEventListener('mousedown', (e) => e.preventDefault());

  // find returns the addresses that fit what's been typed, or null if there
  // isn't enough to go on. isCurrent tells whether it's still wanted.
  async function find(query, isCurrent) {
    let addresses = [];
    try {
      addresses = await suggester.suggest(query);
    } catch {
      // The city's lookup below may still know it.
    }
    if (addresses === null || addresses.length > 0) {
      return addresses;
    }
    // Some addresses aren't in the property records, like a building's second
    // entrance. The city's lookup knows them, but only once they're complete,
    // so it's asked after a pause.
    await new Promise((resolve) => {
      setTimeout(resolve, LOOKUP_PAUSE_MS);
    });
    if (!isCurrent()) {
      return null;
    }
    try {
      const address = normalizeAddress(query);
      const properties = await lookup(address);
      return (properties.length > 0 ? properties : await lookupSimilar(address)).slice(0, MAX_CHOICES).map((p) => p.address);
    } catch {
      return null;
    }
  }

  input.addEventListener('input', async () => {
    $('search-error').hidden = true;
    $('choices').hidden = true;
    const search = ++searches;
    const isCurrent = () => search === searches;
    const addresses = await find(input.value, isCurrent);
    if (!isCurrent()) {
      return;
    }
    if (addresses?.length > 0) {
      $('suggest-note').textContent = '';
      open(addresses);
      return;
    }
    close();
    if (addresses) {
      $('suggest-note').textContent = `The City has no address starting with “${input.value.trim()}”. Check the number and direction.`;
    }
  });

  input.addEventListener('keydown', (e) => {
    if (list.hidden) {
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      highlight(Math.min(active + 1, options.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      highlight(Math.max(active - 1, 0));
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      choose(options[active]);
    } else if (e.key === 'Escape') {
      close();
    }
  });

  // The last address is still in the box, so typing starts over.
  input.addEventListener('focus', () => input.select());
  input.addEventListener('blur', close);

  $('search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    close();
    const address = normalizeAddress(input.value);
    if (address === '') {
      showError('Enter an address, like 1830 Fitzwater St.');
      return;
    }
    showAddress(address);
  });
}

// The layout switch, in the header's menu.

function layout() {
  return LAYOUTS.some((l) => l.id === store.layout) ? store.layout : LAYOUTS[0].id;
}

function wireLayouts() {
  const menu = $('menu');
  const buttons = LAYOUTS.map(({ id, name }) => h('button', {
    type: 'button',
    'aria-pressed': String(id === layout()),
    onclick: () => {
      store.layout = id;
      buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(LAYOUTS[j].id === id)));
      document.documentElement.dataset.layout = id;
      menu.open = false;
      if (state.data) {
        render();
      }
    },
  }, name));
  $('layouts').replaceChildren(h('span', {}, 'Layout'), ...buttons);
  document.documentElement.dataset.layout = layout();

  // The menu closes on a click outside it, and on Escape.
  document.addEventListener('click', (e) => {
    if (!menu.contains(e.target)) {
      menu.open = false;
    }
  });
  menu.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menu.open) {
      menu.open = false;
      menu.querySelector('summary').focus();
    }
  });
}

// The parts of the page around the search that a layout may show: a copy of
// About for a bar at the top, and links to the City's own pages.
function wireChrome() {
  const about = $('about').cloneNode(true);
  about.removeAttribute('id');
  $('utility').append(about);
  $('city-lookup').href = SOURCES.lookup.url;
  $('city-links').replaceChildren(...[SOURCES.holidays, SOURCES.rules, SOURCES.lookup, SOURCES.alerts].map((source) => (
    h('li', {}, sourceLink(source)))));
}

async function start() {
  wireSearch();
  wireLayouts();
  wireChrome();
  const address = store.current || store.saved.find((a) => a.default)?.address;
  if (address) {
    await showAddress(address);
  } else {
    render();
    $('address').focus();
  }
}

start();
