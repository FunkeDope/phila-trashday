// Finds an address's schedule and hands it to view.js. The city's
// records give an address's pickup days, and the schedule for those days is a
// file on this site. Closures are checked live (live.js).
//
// Nothing the page shows waits for a service it can do without. An address
// looked up before is drawn from what the City said last time while the City
// is asked again, and closures come from the copy published with the site
// while the alerts are read. A later answer redraws only if it changes
// something.

import { displayAddress, normalizeAddress } from './address.js';
import { lookup, lookupSimilar } from './ais.js';
import { h, sourceLink } from './dom.js';
import { SOURCES } from './explain.js';
import { applyClosures, shareLive, showsSame } from './live.js';
import { buildModel } from './model.js';
import { sameLookup, Store } from './saved.js';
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

// How long one reading of the City's alerts serves every address looked at.
const LIVE_FOR_MS = 5 * 60 * 1000;

// How long to wait for the published closures before drawing without them.
// They're on this site, like the schedule, so longer means they aren't coming.
const PUBLISHED_TIMEOUT_MS = 3000;
const SCHEDULE_TIMEOUT_MS = 20_000;

// How long the loader turns before it says it's still going. The City's
// lookup can take 20 seconds to give up.
const STILL_MS = 5000;

const $ = (id) => document.getElementById(id);
const main = document.querySelector('main');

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
  // data is the schedule being shown, with its address and days. It's null
  // while another address is being looked up.
  data: null,
  // closures is closures.json or the alerts read live, or null if neither
  // could be read.
  closures: null,
  // drawn is what the page last showed.
  drawn: null,
  // asked counts the addresses asked for, so an answer for an earlier one
  // is dropped rather than drawn over a later one.
  asked: 0,
};

const live = shareLive(LIVE_FOR_MS);

// ask starts showing another address, and returns a function that tells
// whether it's still the one wanted.
function ask() {
  const mine = ++state.asked;
  return () => mine === state.asked;
}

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
    // The change was made under More, which drawing again closed.
    const more = $('result').querySelector('.more');
    if (more) {
      more.open = true;
    }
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

// render draws what state holds. behind is set when an answer that came
// later is being added, which mustn't replace what's being typed.
function render(behind = false) {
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
  if (!behind || document.activeElement !== $('address')) {
    $('address').value = model.address;
  }
  $('result').hidden = false;
  draw($('result'), model, actions, layout());
  state.drawn = model;
  document.title = `${model.address}: Philadelphia trash day`;
}

// still is the timer that changes the loader's line when a lookup is slow.
let still = 0;

// wait shows the loader for an address, in place of whatever was there.
function wait(address) {
  const held = !$('result').hidden;
  clear('');
  state.data = null;
  // The last result stays where it is, unseen (style.css), so the page keeps
  // its height and the footer stays put until the next one replaces it.
  $('result').hidden = !held;
  $('result').setAttribute('aria-busy', 'true');
  main.classList.add('busy');
  main.classList.toggle('holding', held);
  $('show').disabled = true;
  const name = displayAddress(address);
  $('loading-text').textContent = `Looking up ${name}…`;
  $('loading').hidden = false;
  still = setTimeout(() => {
    $('loading-text').textContent = `Still looking up ${name}…`;
  }, STILL_MS);
}

// clear hides everything below the search, the loader too, and shows a
// message, if there is one.
function clear(message) {
  clearTimeout(still);
  $('loading').hidden = true;
  main.classList.remove('busy', 'holding');
  $('result').removeAttribute('aria-busy');
  $('show').disabled = false;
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
    h('button', { type: 'button', onclick: () => showChosen(p) }, displayAddress(p.address)))));
}

// attempt runs the work of showing an address. If it breaks, it says so
// rather than leave the loader turning.
async function attempt(isCurrent, work) {
  try {
    await work();
  } catch (err) {
    if (isCurrent()) {
      showError('Something went wrong. Try again.');
    }
    throw err;
  }
}

// showChosen shows one of the addresses offered.
function showChosen(property) {
  const isCurrent = ask();
  wait(property.address);
  return attempt(isCurrent, () => showLooked(property, isCurrent));
}

// showAddress looks an address up and shows its schedule.
function showAddress(address) {
  const isCurrent = ask();
  return attempt(isCurrent, () => find(address, isCurrent));
}

async function find(address, isCurrent) {
  const last = store.recall(address);
  // shown is whether this address's schedule is on screen while the City is
  // asked. It is if it's the one already there, and for an address looked up
  // before it's drawn now from what the City said then.
  let shown = state.data?.address === address;
  if (!shown) {
    wait(address);
    shown = Boolean(last?.days) && await showProperty(last, isCurrent);
    if (!isCurrent()) {
      return;
    }
  }

  let properties;
  let similar = [];
  try {
    properties = await lookup(address);
    if (properties.length === 0) {
      similar = await lookupSimilar(address);
    }
  } catch {
    if (!isCurrent()) {
      return;
    }
    if (!shown) {
      showError(last?.days
        ? 'The schedule didn’t load. Check your connection and try again.'
        : 'The City’s address records didn’t answer. Try again in a few minutes.');
    } else if (last && state.data && !state.data.warning) {
      const when = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(last.at);
      state.data = { ...state.data, warning: `The City’s address records didn’t answer, so these trash days are from ${when}.` };
      render(true);
    }
    return;
  }
  if (!isCurrent()) {
    return;
  }

  const [property] = properties;
  if (similar.length === 0 && properties.length === 1 && shown && state.data && sameLookup(state.data, property)) {
    // The City says what's on screen, so there's nothing to draw again.
    store.remember(property, Date.now());
    if (state.data.warning) {
      state.data = { ...state.data, warning: '' };
      render(true);
    }
    return;
  }
  if (similar.length > 0 || properties.length !== 1) {
    // It's no longer the answer for this address, so it isn't drawn first
    // the next time.
    store.forget(address);
  }
  if (similar.length > 0) {
    // It isn't quite what was typed, so it's offered rather than shown.
    showChoices(similar);
  } else if (properties.length === 0) {
    showError(`The City has no property at ${displayAddress(address)}. Write it like 1830 Fitzwater St.`);
  } else if (properties.length > 1) {
    showChoices(properties);
  } else {
    await showLooked(property, isCurrent, shown);
  }
}

// showLooked shows a property the City just described, and remembers it for
// the next visit.
async function showLooked(property, isCurrent, behind = false) {
  const { address, days } = property;
  if (!days) {
    store.forget(address);
    showError(`The City lists no trash day for ${displayAddress(address)}.`);
    return;
  }
  if (await showProperty(property, isCurrent, behind)) {
    store.remember({ address, days }, Date.now());
  } else if (isCurrent()) {
    showError('The schedule didn’t load. Check your connection and try again.');
  }
}

async function getJSON(path, timeout) {
  const res = await fetch(siteURL(path), { cache: 'no-cache', signal: AbortSignal.timeout(timeout) });
  if (!res.ok) {
    throw new Error(`${path} answered ${res.status}`);
  }
  return res.json();
}

// showProperty draws the schedule for a property's days, and returns whether
// it did: not if the schedule didn't load, or another address was asked for
// meanwhile. It waits only for this site's own files. The City's alerts are
// asked for at the same time, and update adds them when they answer, to
// whichever address is on screen by then: they're the same for all of them.
async function showProperty(property, isCurrent, behind = false) {
  const { address, days } = property;
  const alerts = live(Date.now());
  const [schedule, published] = await Promise.allSettled([
    getJSON(`schedules/${days}.json`, SCHEDULE_TIMEOUT_MS),
    // The alerts are newer than the published copy, if they're already in.
    alerts.value ?? getJSON('data/closures.json', PUBLISHED_TIMEOUT_MS),
  ]);
  if (!isCurrent() || schedule.status === 'rejected') {
    return false;
  }
  store.current = address;
  state.closures = alerts.value ?? (published.status === 'fulfilled' ? published.value : null);
  const data = state.closures ? applyClosures(schedule.value, state.closures.closures) : schedule.value;
  state.data = { ...data, address, days, warning: '' };
  render(behind);
  alerts.promise.then(update, () => {
    // The relay didn't answer, so the published copy stands.
  });
  return true;
}

// update takes closures read after the page was drawn, and draws it again
// only if they change something on it. With nothing on screen there's
// nothing to do: the next address drawn takes them from live.
function update(closures) {
  if (!state.data || state.closures === closures) {
    return;
  }
  const before = currentModel();
  state.closures = closures;
  state.data = applyClosures(state.data, closures.closures);
  if (!showsSame(before, currentModel())) {
    render(true);
  }
}

// keepCurrent draws the answer again when the time has changed it, so a page
// left open overnight doesn't still say tonight in the morning.
function keepCurrent() {
  const check = () => {
    if (!document.hidden && state.data && state.drawn && !showsSame(state.drawn, currentModel())) {
      render(true);
    }
  };
  setInterval(check, 60_000);
  document.addEventListener('visibilitychange', check);
  window.addEventListener('pageshow', check);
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
    leave();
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
      li.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'mouse' && active !== i) {
          highlight(i);
        }
      });
      return li;
    }));
    list.hidden = false;
    list.scrollTop = 0;
    fit();
    input.setAttribute('aria-expanded', 'true');
    highlight(-1);
  }

  // fit keeps the list in what's left of the screen, if that's enough to use.
  // A phone's keyboard covers the page without making the window smaller, so
  // only the visual viewport has what can be seen.
  function fit() {
    const seen = window.visualViewport;
    const bottom = seen ? seen.offsetTop + seen.height : window.innerHeight;
    const room = bottom - input.getBoundingClientRect().bottom - 12;
    list.style.maxHeight = `min(22rem, ${Math.max(room, 150)}px)`;
  }
  window.visualViewport?.addEventListener('resize', () => {
    if (!list.hidden) {
      fit();
    }
  });

  // leave puts the keyboard away once an address is chosen, and shows the top
  // of the page, which a phone may have scrolled to make room for it.
  function leave() {
    close();
    input.blur();
    window.scrollTo(0, 0);
  }

  // Clicking the list, or its scrollbar, leaves the address focused.
  list.addEventListener('mousedown', (e) => e.preventDefault());

  // find returns the addresses that fit what's been typed, or null if there
  // isn't enough to go on. isCurrent tells whether it's still wanted.
  async function find(query, isCurrent) {
    let addresses = [];
    let failure = null;
    try {
      addresses = await suggester.suggest(query);
    } catch (err) {
      // The city's lookup below may still know it.
      failure = err;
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
      addresses = (properties.length > 0 ? properties : await lookupSimilar(address)).slice(0, MAX_CHOICES).map((p) => p.address);
    } catch (err) {
      failure ??= err;
    }
    // Finding none only means there are none if the records answered.
    if (addresses.length === 0 && failure) {
      throw failure;
    }
    return addresses;
  }

  input.addEventListener('input', async () => {
    $('search-error').hidden = true;
    $('choices').hidden = true;
    // A lookup may still be going, with the button off. What's typed now is
    // another address, and a form whose button is off ignores Enter as well.
    $('show').disabled = false;
    const search = ++searches;
    const isCurrent = () => search === searches;
    // The records can be slow, so it says when it's still looking.
    const slow = setTimeout(() => {
      if (isCurrent()) {
        $('suggest-note').textContent = 'Searching…';
      }
    }, 400);
    let addresses = null;
    let hasFailed = false;
    try {
      addresses = await find(input.value, isCurrent);
    } catch {
      hasFailed = true;
    }
    clearTimeout(slow);
    if (!isCurrent()) {
      return;
    }
    if (addresses?.length > 0) {
      $('suggest-note').textContent = '';
      open(addresses);
      return;
    }
    close();
    if (hasFailed) {
      $('suggest-note').textContent = 'No suggestions right now. Type the full address and search.';
    } else if (addresses) {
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
      // Only the list closes. Browsers empty a search box on Escape.
      e.preventDefault();
      close();
    }
  });

  // The address being shown is still in the box, so typing starts over. With
  // a mouse it's selected. On a touch screen that brings up the cut and copy
  // menu, so the box is emptied, with the address left behind as a hint, and
  // filled in again if nothing is typed.
  const hint = input.placeholder;
  const shown = () => (state.data ? displayAddress(state.data.address) : '');
  input.addEventListener('focus', () => {
    if (!window.matchMedia('(pointer: coarse)').matches) {
      input.select();
    } else if (shown() && input.value === shown()) {
      input.placeholder = input.value;
      input.value = '';
    }
  });
  input.addEventListener('blur', () => {
    close();
    input.placeholder = hint;
    if (input.value.trim() === '') {
      input.value = shown();
    }
  });

  // Clearing keeps the keyboard up, to type another.
  $('clear').addEventListener('mousedown', (e) => e.preventDefault());
  $('clear').addEventListener('click', () => {
    input.value = '';
    input.dispatchEvent(new Event('input'));
    input.focus();
  });

  $('search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const address = normalizeAddress(input.value);
    if (address === '' && state.data) {
      // Nothing was typed, so the address already there stays.
      leave();
      return;
    }
    if (address === '') {
      // Whatever is still being checked for the last address is dropped.
      ask();
      showError('Enter an address, like 1830 Fitzwater St.');
      return;
    }
    leave();
    showAddress(address);
  });
}

// The layout switch, in the header's menu.

function layout() {
  return LAYOUTS.some((l) => l.id === store.layout) ? store.layout : LAYOUTS[0].id;
}

function wireLayouts() {
  const menu = $('menu');
  const choose = (id) => {
    store.layout = id;
    LAYOUTS.forEach((l, i) => buttons[i].setAttribute('aria-pressed', String(l.id === id)));
    document.documentElement.dataset.layout = id;
    menu.open = false;
    if (state.data) {
      render();
    }
  };
  const buttons = LAYOUTS.map(({ id, name }) => h('button', {
    type: 'button',
    'aria-pressed': String(id === layout()),
    onclick: () => choose(id),
  }, name));
  $('layouts').replaceChildren(h('span', {}, 'Design'), ...buttons);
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

// The links to the City's own pages, which a layout may show.
function wireChrome() {
  $('city-lookup').href = SOURCES.lookup.url;
  $('city-links').replaceChildren(...[SOURCES.holidays, SOURCES.rules, SOURCES.lookup, SOURCES.alerts].map((source) => (
    h('li', {}, sourceLink(source)))));
}

// start shows the last address, or asks for one. index.html has the loader
// showing already, so there's something on the page before this runs; it's
// replaced with the address's own loader, or hidden.
async function start() {
  wireSearch();
  wireLayouts();
  wireChrome();
  keepCurrent();
  // The alerts are asked for now, so they're likely in by the time an
  // address has been typed and found.
  live(Date.now());
  const address = store.current || store.saved.find((a) => a.default)?.address;
  // layout.js kept the loader out of a first visit's first frame; from here
  // the loader is shown and hidden as addresses are looked up.
  delete document.documentElement.dataset.fresh;
  if (address) {
    await showAddress(address);
  } else {
    render();
    // A phone wouldn't bring its keyboard up for this, only mark the box.
    if (!window.matchMedia('(pointer: coarse)').matches) {
      $('address').focus();
    }
  }
}

start();
