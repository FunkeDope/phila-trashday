// Finds an address's schedule, shows when to put the bins out, and links its
// calendar feed. The city's records give an address's pickup days; the
// schedule for those days, and any closures, are files on this site.

import { displayAddress, normalizeAddress } from './address.js';
import { lookup, lookupSimilar } from './ais.js';
import { Store } from './saved.js';
import { checkedNote, closureNotice, setOutTime, today } from './status.js';
import { Suggester } from './suggest.js';

const DEFAULT_ALARM = '20:00';
const DAY_MS = 24 * 60 * 60 * 1000;

// How far ahead the list goes before "Show the rest of the year".
const UPCOMING_DAYS = 42;

// How many addresses to offer when one could mean several.
const MAX_CHOICES = 10;

// How long to wait for more typing before asking the city's lookup.
const LOOKUP_PAUSE_MS = 500;

// How long "Remove" waits for its confirming second click.
const CONFIRM_MS = 4000;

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
  showAll: false,
};

// IS_APPLE picks the copy shortcut to suggest if copying fails.
const IS_APPLE = /Mac|iPhone|iPad/.test(navigator.platform);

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

// Dates. Schedules have calendar dates as YYYY-MM-DD; they're read as local
// midnight, like today's.

function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function daysFrom(from, to) {
  return Math.round((to - from) / DAY_MS);
}

function addDays(date, n) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
}

const fmt = (options) => new Intl.DateTimeFormat('en-US', options);
const longDate = fmt({ weekday: 'long', month: 'long', day: 'numeric' });
const weekdayName = fmt({ weekday: 'long' });
const shortWeekday = fmt({ weekday: 'short' });
const monthName = fmt({ month: 'long', year: 'numeric' });
const monthDay = fmt({ month: 'short', day: 'numeric' });
const holidayDate = fmt({ weekday: 'short', month: 'short', day: 'numeric' });

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function binsPhrase(kinds) {
  return kinds.includes('recycling') ? 'trash and recycling' : 'trash';
}

// The schedule

// holidayFor names the holiday that moved a pickup: the latest one in its
// week on or before the day it's normally on.
function holidayFor(collection, holidays) {
  const scheduled = parseDate(collection.scheduled_date);
  const monday = addDays(scheduled, -((scheduled.getDay() + 6) % 7));
  const match = holidays
    .filter((h) => {
      const d = parseDate(h.date);
      return d >= monday && d <= scheduled;
    })
    .at(-1);
  return match ? match.name : '';
}

function renderHero(data) {
  const now = today();
  const next = data.collections.find((c) => parseDate(c.date) >= now);
  const hero = $('hero');
  hero.classList.remove('is-night');
  renderClosure(next);

  if (!next) {
    $('answer').textContent = 'No pickups found.';
    $('instruction').textContent = 'The city has no collection days for this address.';
    $('when').textContent = '';
    return;
  }

  const date = parseDate(next.date);
  const days = daysFrom(now, date);
  const bins = binsPhrase(next.kinds);
  let moved = '';
  if (next.moved) {
    const name = holidayFor(next, data.holidays);
    const later = daysFrom(parseDate(next.scheduled_date), date);
    const amount = later === 1 ? 'a day' : `${later} days`;
    const cause = name && next.status !== 'rescheduled' ? ` because of ${name}` : '';
    moved = ` It's ${amount} later than usual${cause}.`;
  }

  if (next.status === 'suspended') {
    $('answer').textContent = 'Suspended.';
    $('instruction').textContent = `No ${next.kinds.join(' or ')} pickup.`;
    $('when').textContent = `Pickup was due ${days === 0 ? 'today' : longDate.format(date)}.${moved}`;
    return;
  }

  if (days === 0) {
    $('answer').textContent = 'Today.';
    $('instruction').textContent = `Pickup is today: ${bins}.`;
    $('when').textContent = moved.trim();
    return;
  }

  if (days === 1) {
    hero.classList.add('is-night');
    $('answer').textContent = 'Tonight.';
  } else {
    const night = addDays(date, -1);
    const label = `${weekdayName.format(night)} night`;
    $('answer').textContent = days > 7 ? `${label}, ${monthDay.format(night)}.` : `${label}.`;
  }
  $('instruction').textContent = `Put out ${bins} after ${setOutTime(addDays(date, -1))}.`;
  const whenText = days === 1
    ? `Pickup is tomorrow, ${longDate.format(date)}.`
    : `Pickup is ${longDate.format(date)}, in ${days} days.`;
  $('when').textContent = whenText + moved;
}

// renderClosure shows the notice about the next pickup's closure, and how
// current the closures are.
function renderClosure(next) {
  const notice = closureNotice(next, state.closures);
  $('closure').hidden = !notice;
  if (notice) {
    $('closure-text').textContent = notice.text;
    $('closure-source').hidden = !notice.title;
    $('closure-title').textContent = notice.title;
    $('closure-link').hidden = !notice.url;
    if (notice.url) {
      $('closure-link').href = notice.url;
    }
  }
  const checked = checkedNote(state.closures, Date.now());
  $('checked').textContent = checked.text;
  $('checked').classList.toggle('is-unknown', !checked.known);
}

function pickupRow(item, data, isNext, nextIsTomorrow) {
  const date = parseDate(item.date);
  const li = document.createElement('li');
  li.className = 'pickup';

  const dateCell = document.createElement('div');
  dateCell.className = 'pickup-date';
  const day = document.createElement('span');
  day.className = 'pickup-day';
  day.textContent = String(date.getDate());
  const weekday = document.createElement('span');
  weekday.className = 'pickup-weekday';
  weekday.textContent = shortWeekday.format(date);
  dateCell.append(day, weekday);

  const body = document.createElement('div');
  const bins = document.createElement('div');
  bins.className = 'bins';
  const note = document.createElement('p');
  note.className = 'pickup-note';

  if (item.skipped) {
    li.classList.add('is-skipped');
    bins.textContent = 'No trash pickup';
    note.textContent = `Skipped for ${item.holiday} week.`;
  } else {
    for (const kind of ['trash', 'recycling']) {
      if (item.kinds.includes(kind)) {
        const bin = document.createElement('span');
        bin.className = `bin bin-${kind}`;
        bin.textContent = capitalize(kind);
        bins.append(bin);
      }
    }
    const notice = closureNotice(item, state.closures);
    if (item.status === 'suspended') {
      li.classList.add('is-suspended');
    }
    if (isNext) {
      li.classList.add('is-next');
      if (nextIsTomorrow && item.status !== 'suspended') {
        const tag = document.createElement('span');
        tag.className = 'pickup-tag';
        tag.textContent = 'Put out tonight';
        bins.append(tag);
      }
    }
    const notes = [];
    if (item.moved) {
      const name = item.status === 'rescheduled' ? '' : holidayFor(item, data.holidays);
      const from = weekdayName.format(parseDate(item.scheduled_date));
      notes.push(`Moved from ${from}${name ? ` for ${name}` : ''}.`);
    }
    if (notice && item.status !== 'rescheduled') {
      notes.push(notice.text);
    }
    note.textContent = notes.join(' ');
  }

  body.append(bins);
  if (note.textContent) {
    body.append(note);
  }
  li.append(dateCell, body);
  return li;
}

function renderUpcoming(data) {
  const now = today();
  const items = [
    ...data.collections.filter((c) => parseDate(c.date) >= now),
    ...data.skipped.filter((s) => parseDate(s.date) >= now).map((s) => ({ ...s, skipped: true })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  const cutoff = addDays(now, UPCOMING_DAYS);
  const shown = state.showAll ? items : items.filter((item) => parseDate(item.date) <= cutoff);
  const next = items.find((item) => !item.skipped);
  const nextIsTomorrow = next && daysFrom(now, parseDate(next.date)) === 1;

  const container = $('upcoming');
  container.replaceChildren();
  let list = null;
  let month = '';
  for (const item of shown) {
    const label = monthName.format(parseDate(item.date));
    if (label !== month) {
      month = label;
      const heading = document.createElement('h3');
      heading.className = 'month';
      heading.textContent = label;
      list = document.createElement('ul');
      list.className = 'pickups';
      container.append(heading, list);
    }
    list.append(pickupRow(item, data, item === next, nextIsTomorrow));
  }
  $('more').hidden = state.showAll || shown.length === items.length;
}

function renderHolidays(data) {
  const now = today();
  const upcoming = data.holidays.filter((h) => parseDate(h.date) >= now);
  $('holidays-block').hidden = upcoming.length === 0;
  const list = $('holidays');
  list.replaceChildren(...upcoming.map((h) => {
    const li = document.createElement('li');
    const time = document.createElement('time');
    time.dateTime = h.date;
    time.textContent = holidayDate.format(parseDate(h.date));
    const name = document.createElement('span');
    name.textContent = h.name || 'Holiday';
    li.append(time, name);
    return li;
  }));
}

// The calendar feed

function renderFeed(data) {
  const remembered = store.alarm;
  const picker = $('alarm');
  picker.value = [...picker.options].some((o) => o.value === remembered) ? remembered : DEFAULT_ALARM;
  const link = siteURL(`calendars/${data.days}/${picker.value.replace(':', '')}.ics`).toString();
  $('feed-url').value = link;
  $('subscribe').href = link.replace(/^https?:/, 'webcal:');
  $('json-link').href = siteURL(`schedules/${data.days}.json`).toString();
}

// Saved addresses

let removeTimer = 0;

function resetRemove() {
  clearTimeout(removeTimer);
  removeTimer = 0;
  $('remove-saved').textContent = 'Remove';
}

function renderSave(data) {
  const saved = store.saved.find((a) => a.address === data.address);
  resetRemove();
  $('save-error').hidden = true;
  $('save-new').hidden = Boolean(saved);
  $('save-existing').hidden = !saved;
  $('save-status').hidden = !saved;
  if (!saved) {
    return;
  }
  const name = saved.label || displayAddress(saved.address);
  $('save-status').textContent = saved.default ? `${name} is the default address.` : `Saved as ${name}.`;
  $('make-default').hidden = saved.default;
}

// renderSavedList fills a list with the saved addresses, marking the one
// being viewed.
function renderSavedList(list, current) {
  list.replaceChildren(...store.saved.map((a) => {
    const button = addressButton(a.address, a.label);
    if (a.address === current) {
      button.setAttribute('aria-current', 'true');
    }
    if (a.default) {
      const tag = document.createElement('span');
      tag.className = 'saved-default';
      tag.textContent = 'Default';
      button.append(tag);
    }
    button.addEventListener('click', () => showAddress(a.address));
    const li = document.createElement('li');
    li.append(button);
    return li;
  }));
}

function addressButton(address, label) {
  const button = document.createElement('button');
  button.type = 'button';
  const name = document.createElement('span');
  name.className = 'saved-name';
  name.textContent = label || displayAddress(address);
  button.append(name);
  if (label) {
    const full = document.createElement('span');
    full.className = 'saved-address';
    full.textContent = displayAddress(address);
    button.append(full);
  }
  return button;
}

function renderSaved() {
  const any = store.saved.length > 0;
  $('manage').hidden = !any;
  $('picks').hidden = !any;
  renderSavedList($('saved-list'), state.data?.address);
  renderSavedList($('picks-list'), '');
}

// changeSaved shows the result of a change to the saved addresses.
function changeSaved(kept) {
  renderSave(state.data);
  renderSaved();
  $('save-error').hidden = kept;
  $('save-error').textContent = kept ? '' : 'This browser didn\'t save that. Check that it allows site data.';
}

function render() {
  const data = state.data;
  $('place-address').textContent = displayAddress(data.address);
  $('place').hidden = false;
  $('search-view').hidden = true;
  $('answer-view').hidden = false;
  $('details').hidden = false;
  renderHero(data);
  renderUpcoming(data);
  renderHolidays(data);
  renderFeed(data);
  renderSave(data);
  renderSaved();
  $('warnings').hidden = !data.warning;
  $('warnings').textContent = data.warning;
  document.title = `Trash night: ${displayAddress(data.address)}`;
}

// Views

function showSearch(message) {
  $('hero').classList.remove('is-night');
  $('search-view').hidden = false;
  $('answer-view').hidden = true;
  $('details').hidden = true;
  $('place').hidden = true;
  $('search-error').hidden = !message;
  $('search-error').textContent = message || '';
  $('choices').hidden = true;
  document.title = 'Trash night';
  renderSaved();
  $('address').focus();
}

// showChoices asks which of several addresses was meant.
function showChoices(properties) {
  showSearch('');
  $('choices').hidden = false;
  $('choices-more').hidden = properties.length <= MAX_CHOICES;
  $('choices-list').replaceChildren(...properties.slice(0, MAX_CHOICES).map((p) => {
    const button = addressButton(p.address, '');
    button.addEventListener('click', () => showProperty(p, ''));
    const li = document.createElement('li');
    li.append(button);
    return li;
  }));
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
        showSearch('The city\'s address records didn\'t answer. Try again in a few minutes.');
        return;
      }
      const when = monthDay.format(new Date(last.at));
      await showProperty(last, `The city's address records didn't answer, so these pickup days are from ${when}.`);
      return;
    }
    if (similar.length > 0) {
      // It isn't quite what was typed, so it's offered rather than shown.
      showChoices(similar);
    } else if (properties.length === 0) {
      showSearch(`The city has no property at ${displayAddress(address)}. Write it like 1830 Fitzwater St.`);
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
  const { address, days } = property;
  if (!days) {
    showSearch(`The city lists no collection day for ${displayAddress(address)}.`);
    return;
  }
  const [schedule, closures] = await Promise.allSettled([getJSON(`schedules/${days}.json`), getJSON('data/closures.json')]);
  if (schedule.status === 'rejected') {
    showSearch('The schedule didn\'t load. Check your connection and try again.');
    return;
  }
  if (!warning) {
    store.remember({ address, days }, Date.now());
  }
  store.current = address;
  state.data = { ...schedule.value, address, days, warning };
  state.closures = closures.status === 'fulfilled' ? closures.value : null;
  state.showAll = false;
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

  input.addEventListener('blur', close);

  $('search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    close();
    const address = normalizeAddress(input.value);
    if (address === '') {
      showSearch('Enter an address, like 1830 Fitzwater St.');
      return;
    }
    showAddress(address);
  });
}

function wireDetails() {
  $('change').addEventListener('click', () => {
    $('address').value = '';
    showSearch('');
  });
  $('more').addEventListener('click', () => {
    state.showAll = true;
    renderUpcoming(state.data);
  });

  $('alarm').addEventListener('change', () => {
    store.alarm = $('alarm').value;
    renderFeed(state.data);
  });

  $('copy').addEventListener('click', async () => {
    const button = $('copy');
    const copied = await copyField($('feed-url'));
    button.textContent = copied ? 'Copied' : `Press ${IS_APPLE ? '⌘C' : 'Ctrl+C'} to copy`;
    setTimeout(() => {
      button.textContent = 'Copy link';
    }, 2000);
  });

  $('save-new').addEventListener('submit', (e) => {
    e.preventDefault();
    changeSaved(store.add(state.data.address, $('save-label').value));
    $('save-label').value = '';
  });
  $('make-default').addEventListener('click', () => {
    changeSaved(store.makeDefault(state.data.address));
  });
  // Removing takes a second click.
  $('remove-saved').addEventListener('click', () => {
    if (!removeTimer) {
      $('remove-saved').textContent = 'Click again to remove';
      removeTimer = setTimeout(resetRemove, CONFIRM_MS);
      return;
    }
    changeSaved(store.remove(state.data.address));
  });
}

async function start() {
  wireSearch();
  wireDetails();
  const address = store.current || store.saved.find((a) => a.default)?.address;
  if (address) {
    await showAddress(address);
  } else {
    showSearch('');
  }
}

start();
