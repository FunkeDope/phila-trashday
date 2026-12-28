// Finds an address's schedule and hands it to the chosen design. The city's
// records give an address's pickup days; the schedule for those days, and any
// closures, are files on this site.

import { displayAddress, normalizeAddress } from './address.js';
import { lookup, lookupSimilar } from './ais.js';
import { DESIGNS } from './designs/index.js';
import { h } from './dom.js';
import { buildModel } from './model.js';
import { Store } from './saved.js';
import { today } from './status.js';
import { Suggester } from './suggest.js';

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
  // design is the module of the design being used.
  design: null,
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

// What designs show and do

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
  state.design.render($('result'), model, actions);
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
    h('li', {}, h('button', { type: 'button', onclick: () => showProperty(p, '') }, displayAddress(p.address))))));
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

// showProperty shows the schedule for a property's days. warning is set when
// they're from an older lookup.
async function showProperty(property, warning) {
  const { address, days, centerCity } = property;
  if (!days) {
    showError(`The City lists no collection day for ${displayAddress(address)}.`);
    return;
  }
  const [schedule, closures] = await Promise.allSettled([getJSON(`schedules/${days}.json`), getJSON('data/closures.json')]);
  if (schedule.status === 'rejected') {
    showError('The schedule didn\'t load. Check your connection and try again.');
    return;
  }
  if (!warning) {
    store.remember({ address, days, centerCity }, Date.now());
  }
  store.current = address;
  state.data = { ...schedule.value, address, days, centerCity, warning };
  state.closures = closures.status === 'fulfilled' ? closures.value : null;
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

// The menu and designs

// loadStyles swaps in a design's styles, and waits for them so nothing is
// shown half styled.
function loadStyles(id) {
  return new Promise((resolve, reject) => {
    const link = h('link', { rel: 'stylesheet', href: siteURL(`designs/${id}/style.css`), 'data-design-styles': id });
    link.addEventListener('load', () => resolve(link));
    link.addEventListener('error', () => reject(new Error(`no styles for ${id}`)));
    document.head.append(link);
  });
}

async function useDesign(id) {
  const [design, styles] = await Promise.all([import(`./designs/${id}/design.js`), loadStyles(id)]);
  for (const old of document.querySelectorAll('link[data-design-styles]')) {
    if (old !== styles) {
      old.remove();
    }
  }
  state.design = design;
  $('result').replaceChildren();
  document.documentElement.dataset.design = id;
}

function wireMenu() {
  const button = $('menu-button');
  const panel = $('menu');
  const toggle = (open) => {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  };
  button.addEventListener('click', () => toggle(panel.hidden));
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.menu')) {
      toggle(false);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) {
      toggle(false);
      button.focus();
    }
  });
  $('designs').replaceChildren(...DESIGNS.map(({ id, name, about }) => h(
    'label',
    {},
    h('input', {
      type: 'radio', name: 'design', value: id, checked: id === chosenDesign(),
      onchange: async () => {
        store.design = id;
        await useDesign(id);
        if (state.data || !$('intro').hidden) {
          render();
        }
      },
    }),
    h('span', {}, name, h('small', {}, about)),
  )));
}

function chosenDesign() {
  return DESIGNS.some((d) => d.id === store.design) ? store.design : DESIGNS[0].id;
}

async function start() {
  wireSearch();
  wireMenu();
  await useDesign(chosenDesign());
  const address = store.current || store.saved.find((a) => a.default)?.address;
  if (address) {
    await showAddress(address);
  } else {
    render();
    $('address').focus();
  }
}

start();
