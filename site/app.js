// Finds an address's schedule and shows it with the reason and source for each
// date. The city's records give an address's pickup days; the schedule for
// those days, and any closures, are files on this site.

import { displayAddress, normalizeAddress } from './address.js';
import { lookup, lookupSimilar } from './ais.js';
import { explain, recordSource, setOut, SOURCES } from './explain.js';
import { Store } from './saved.js';
import { checkedNote, closureNotice, today } from './status.js';
import { Suggester } from './suggest.js';

const DEFAULT_ALARM = '20:00';
const DAY_MS = 24 * 60 * 60 * 1000;

// How far ahead the list goes before "Show the full year".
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
const longDate = fmt({ weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const monthDay = fmt({ month: 'short', day: 'numeric' });
const shortDate = fmt({ weekday: 'short', month: 'short', day: 'numeric' });

// binsPhrase names what's collected, like "Trash and recycling".
function binsPhrase(kinds) {
  return kinds.includes('recycling') ? 'Trash and recycling' : 'Trash only';
}

// Elements

// link makes a link to a source.
function link({ title, url }) {
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener noreferrer';
  a.textContent = title;
  return a;
}

// cite returns what to append to say where something comes from.
function cite(...sources) {
  const parts = [sources.length > 1 ? ' Sources: ' : ' Source: '];
  sources.forEach((source, i) => parts.push(...(i > 0 ? [', '] : []), link(source)));
  return [...parts, '.'];
}

function bold(text) {
  const b = document.createElement('b');
  b.textContent = text;
  return b;
}

function row(...cells) {
  const tr = document.createElement('tr');
  tr.append(...cells);
  return tr;
}

function cell(...content) {
  const td = document.createElement('td');
  td.append(...content);
  return td;
}

function headerCell(text) {
  const th = document.createElement('th');
  th.scope = 'row';
  th.textContent = text;
  return th;
}

// The schedule

// why returns the reason for a pickup, with its source.
function why(item, holidays) {
  const { text, source } = explain(item, holidays);
  return source ? [text, ...cite(source)] : [text];
}

// noticeParts returns what to say about a pickup's closure, with the alert
// it comes from.
function noticeParts(notice) {
  if (!notice.title) {
    return [notice.text];
  }
  const alert = notice.url ? link({ title: notice.title, url: notice.url }) : notice.title;
  return [`${notice.text} City alert: `, alert];
}

function renderNext(data) {
  const now = today();
  const upcoming = data.collections.filter((c) => parseDate(c.date) >= now);
  // A suspended pickup isn't the next one, but it's the first thing to know.
  const next = upcoming.find((c) => c.status !== 'suspended');
  const affected = upcoming
    .slice(0, next ? upcoming.indexOf(next) + 1 : undefined)
    .filter((c) => closureNotice(c, state.closures));

  $('closure').hidden = affected.length === 0;
  $('closure').replaceChildren(...affected.map((c) => {
    const p = document.createElement('p');
    p.append(bold(`${shortDate.format(parseDate(c.date))}: `), ...noticeParts(closureNotice(c, state.closures)));
    return p;
  }));

  const checked = checkedNote(state.closures, Date.now());
  const none = checked.known && affected.length === 0 ? 'None affecting this pickup. ' : '';
  $('checked').replaceChildren(none, checked.text, ...cite(SOURCES.alerts));

  $('set-out-row').hidden = !next;
  if (!next) {
    $('next').textContent = 'None found.';
    $('why').textContent = '';
    return;
  }
  const date = parseDate(next.date);
  const days = daysFrom(now, date);
  const relative = ['today', 'tomorrow'][days] ?? `in ${days} days`;
  $('next').replaceChildren(bold(longDate.format(date)), ` (${relative})`, document.createElement('br'), binsPhrase(next.kinds));
  const reason = explain(next, data.holidays);
  const source = reason.isRegular ? recordSource(data.address) : reason.source;
  $('why').replaceChildren(reason.text, ...(source ? cite(source) : []));
  // Without this, a second pickup that's due first would seem forgotten.
  for (const s of data.skipped.filter((d) => parseDate(d.date) >= now && d.date < next.date)) {
    const p = document.createElement('p');
    p.append(bold(`No pickup ${shortDate.format(parseDate(s.date))}. `), ...why({ ...s, skipped: true }, data.holidays));
    $('why').append(p);
  }

  const { evening, from, until } = setOut(next.date, data.centerCity);
  const night = days === 1 ? 'Tonight' : shortDate.format(parseDate(evening));
  const area = data.centerCity ? ' These are Center City’s hours (Vine to Bainbridge St, river to river).' : '';
  $('set-out').replaceChildren(
    bold(`${night}, ${from}`), ` to ${shortDate.format(date)}, ${until}.${area}`, ...cite(SOURCES.rules),
  );
}

// renderNormal shows the days without holidays or closures, and whether the
// address has two of them.
function renderNormal(data) {
  const record = recordSource(data.address);
  const second = data.secondary_day;
  const rows = [row(headerCell(data.primary_day), cell('Trash and recycling'))];
  if (second) {
    rows.push(row(headerCell(second), cell('Trash only. Recycling is collected once a week.')));
  }
  rows.push(row(headerCell('Twice a week'), second
    ? cell(bold('Yes.'), ` The City’s record for this address lists ${second} as a second trash day.`, ...cite(record))
    : cell(bold('No.'), ' The City’s record for this address lists no second trash day.', ...cite(record))));
  rows.push(row(headerCell('Who gets two'), cell(
    'Areas the City chose for high population density, many multi-family homes and limited room to store trash. '
    + 'South Philadelphia and Center City: Callowhill St to Pattison Ave, 30th St to Delaware Ave. '
    + 'North Philadelphia: Vine St to Hunting Park Ave west of Broad St, and Vine St to Glenwood Ave east of it. '
    + 'There’s no second pickup in a week with a City holiday.',
    ...cite(SOURCES.twiceSouth, SOURCES.twice),
  )));
  rows.push(row(headerCell('Check it'), cell(link(SOURCES.lookup), ' or the ', link(record), '.')));
  $('normal').replaceChildren(...rows);
}

function upcomingRow(item, holidays) {
  const date = shortDate.format(parseDate(item.date));
  const collected = item.skipped ? 'No pickup' : binsPhrase(item.kinds);
  const reason = cell(...why(item, holidays));
  const notice = item.skipped ? null : closureNotice(item, state.closures);
  if (notice) {
    reason.append(' ', ...noticeParts(notice));
  }
  const tr = row(cell(date), cell(collected), reason);
  tr.classList.toggle('is-off', Boolean(item.skipped) || item.status === 'suspended');
  tr.classList.toggle('is-changed', Boolean(item.skipped || item.moved || item.status));
  return tr;
}

function renderUpcoming(data) {
  const now = today();
  const items = [
    ...data.collections,
    ...data.skipped.map((s) => ({ ...s, skipped: true })),
  ].filter((item) => parseDate(item.date) >= now).sort((a, b) => a.date.localeCompare(b.date));
  const cutoff = addDays(now, UPCOMING_DAYS);
  const shown = state.showAll ? items : items.filter((item) => parseDate(item.date) <= cutoff);
  $('upcoming').replaceChildren(...shown.map((item) => upcomingRow(item, data.holidays)));
  $('more').hidden = shown.length === items.length;
}

function renderHolidays(data) {
  const now = today();
  const upcoming = data.holidays.filter((h) => parseDate(h.date) >= now);
  $('holidays-block').hidden = upcoming.length === 0;
  $('holidays').replaceChildren(...upcoming.map((h) => (
    row(cell(shortDate.format(parseDate(h.date))), cell(h.name || 'Holiday')))));
}

function renderSources(data) {
  const sources = [recordSource(data.address), ...Object.values(SOURCES)];
  $('sources').replaceChildren(...sources.map((source) => {
    const li = document.createElement('li');
    li.append(link(source));
    if (source.quote) {
      const q = document.createElement('q');
      q.textContent = source.quote;
      li.append(q);
    }
    if (source.note) {
      const note = document.createElement('div');
      note.className = 'muted';
      note.textContent = source.note;
      li.append(note);
    }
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
  $('save-status').textContent = saved.default ? `Saved as ${name}. This is the default address.` : `Saved as ${name}.`;
  $('make-default').hidden = saved.default;
}

function addressItem(text, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'link';
  button.textContent = text;
  button.addEventListener('click', onClick);
  const li = document.createElement('li');
  li.append(button);
  return li;
}

function renderSaved() {
  const { saved } = store;
  $('saved').hidden = saved.length === 0;
  $('saved-list').replaceChildren(...saved.map((a) => {
    const address = displayAddress(a.address);
    const li = addressItem(a.label ? `${a.label} (${address})` : address, () => showAddress(a.address));
    if (a.address === state.data?.address) {
      li.firstChild.setAttribute('aria-current', 'true');
    }
    return li;
  }));
}

// changeSaved shows the result of a change to the saved addresses.
function changeSaved(kept) {
  renderSave(state.data);
  renderSaved();
  $('save-error').hidden = kept;
  $('save-error').textContent = kept ? '' : 'This browser didn\'t save that. Check that it allows site data.';
}

// Views

function render() {
  const { data } = state;
  const address = displayAddress(data.address);
  clearResult('');
  $('address').value = address;
  $('place-address').textContent = address;
  $('result').hidden = false;
  $('warnings').hidden = !data.warning;
  $('warnings').textContent = data.warning;
  renderNext(data);
  renderNormal(data);
  renderUpcoming(data);
  renderHolidays(data);
  renderFeed(data);
  renderSave(data);
  renderSources(data);
  renderSaved();
  document.title = `${address}: Philadelphia trash schedule`;
}

// clearResult hides the last result and shows a message in its place, if
// there is one.
function clearResult(message) {
  $('result').hidden = true;
  $('choices').hidden = true;
  $('search-error').hidden = !message;
  $('search-error').textContent = message;
  document.title = 'Philadelphia trash schedule';
}

function showError(message) {
  state.data = null;
  clearResult(message);
  renderSaved();
}

// showChoices asks which of several addresses was meant.
function showChoices(properties) {
  showError('');
  $('choices').hidden = false;
  $('choices-more').hidden = properties.length <= MAX_CHOICES;
  $('choices-list').replaceChildren(...properties.slice(0, MAX_CHOICES).map((p) => (
    addressItem(displayAddress(p.address), () => showProperty(p, '')))));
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
        showError('The city\'s address records didn\'t answer. Try again in a few minutes.');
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
      showError(`The city has no property at ${displayAddress(address)}. Write it like 1830 Fitzwater St.`);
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
    showError(`The city lists no collection day for ${displayAddress(address)}.`);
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

function wireDetails() {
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
    renderSaved();
    $('address').focus();
  }
}

start();
