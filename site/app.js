// Finds an address's schedule and hands it to a design. The city's records
// give an address's pickup days, and the schedule for those days is a file on
// this site. Closures are checked live (schedule/live.js).
//
// Nothing the page shows waits for a service it can do without. An address
// looked up before is drawn from what the City said last time while the City
// is asked again, and closures come from the copy published with the site
// while the alerts are read. A later answer redraws only if it changes
// something.

import { displayAddress } from './address/address.js';
import { lookup, lookupSimilar } from './address/ais.js';
import { DESIGNS, designFor } from './designs/index.js';
import { local, shortDate } from './lib/dates.js';
import { showAdd } from './page/add.js';
import { DEFAULT_ALARM, feedAlarm, feedPath, isAlarm, saveFile, withAlarm } from './page/calendar.js';
import { copyField } from './page/clipboard.js';
import { wireMenu } from './page/menu.js';
import { focusSaved, showChoices, showError, showIntro, showLoading, showResult, updateResult } from './page/screen.js';
import { isTouch, wireSearch } from './page/search.js';
import { sameLookup, Store } from './page/store.js';
import { SOURCES } from './schedule/explain.js';
import { applyClosures, shareLive } from './schedule/live.js';
import { buildModel, showsSame } from './schedule/model.js';

// How long one reading of the City's alerts serves every address looked at.
const LIVE_FOR_MS = 5 * 60 * 1000;

// How often a page left open checks whether the time has changed its answer,
// and how often it reads the alerts again.
const CHECK_EVERY_MS = 60 * 1000;
const REFRESH_EVERY_MS = 15 * 60 * 1000;

// How long to wait for the published closures before drawing without them.
// They're on this site, like the schedule, so longer means they aren't coming.
const PUBLISHED_TIMEOUT_MS = 3000;
const SCHEDULE_TIMEOUT_MS = 20_000;

const NOT_LOADED = 'The schedule didn’t load. Check your connection and try again.';

const $ = (id) => document.getElementById(id);

// siteURL returns the address of one of the site's files, wherever the site
// is hosted.
const siteURL = (path) => new URL(path, document.baseURI);

// storage returns localStorage or sessionStorage, or null if it's blocked.
function storage(name) {
  try {
    return window[name];
  } catch {
    return null;
  }
}

const store = new Store(storage('localStorage'), storage('sessionStorage'));

const state = {
  // data is the schedule being shown, with its address and days. It's null
  // while there's no answer on screen.
  data: null,
  // closures is closures.json or the alerts read live, or null if neither
  // could be read.
  closures: null,
  // drawn is what the page last showed.
  drawn: null,
  // asked counts the addresses asked for, so an answer for an earlier one
  // is dropped rather than drawn over a later one.
  asked: 0,
  // checking is set while a new answer waits for the alerts.
  checking: false,
  // design and alarm are what was picked. They're stored for the next visit,
  // but another tab may pick something else, or the browser store nothing.
  design: designFor(store.design),
  alarm: isAlarm(store.alarm) ? store.alarm : DEFAULT_ALARM,
};

const live = shareLive(LIVE_FOR_MS);

// ask starts showing another address, and returns a function that tells
// whether it's still the one wanted.
function ask() {
  const mine = ++state.asked;
  return () => mine === state.asked;
}

// What the page shows

// calendar is the reminder picked, and the link to subscribe with, whose own
// reminder may be a little earlier.
function calendar() {
  const { alarm } = state;
  return { alarm, linkAlarm: feedAlarm(alarm), url: siteURL(feedPath(state.data.days, alarm)).toString() };
}

function savedAddresses() {
  return store.saved.map((a) => ({
    id: a.address, label: a.label, address: displayAddress(a.address), isDefault: a.default, isCurrent: a.address === state.data?.address,
  }));
}

function currentModel() {
  const model = buildModel({ data: state.data, closures: state.closures, now: Date.now() });
  return {
    ...model,
    // An old copy is only worth a warning if there's no newer one coming.
    closures: state.checking && !model.closures.isKnown ? { isKnown: true, isChecking: true, text: 'Checking for closures…' } : model.closures,
    calendar: calendar(),
    saved: savedAddresses(),
  };
}

const shownAddress = () => (state.data ? displayAddress(state.data.address) : '');

// render draws the answer, with showResult for another address or
// updateResult for the one that's there.
function render(show) {
  const model = currentModel();
  fillSearch(model.address);
  show(model.address, state.design.draw(model, actions));
  state.drawn = model;
}

// renderChanges draws the answer again if something has changed it since.
function renderChanges() {
  if (state.data && !showsSame(state.drawn, currentModel())) {
    render(updateResult);
  }
}

// stop shows something other than an answer, with one of screen.js's
// functions.
function stop(show, ...args) {
  state.data = null;
  show(...args);
}

// change redraws after a change to the saved addresses, and returns whether
// the browser kept it.
function change(kept) {
  if (kept) {
    render(updateResult);
    focusSaved();
  }
  return kept;
}

// download saves the calendar as a file, and returns whether it could.
async function download() {
  const { alarm } = state;
  try {
    const feed = await get(feedPath(state.data.days, alarm), SCHEDULE_TIMEOUT_MS);
    saveFile(withAlarm(await feed.text(), alarm), 'trash-days.ics');
    return true;
  } catch {
    return false;
  }
}

// What a design's controls do
const actions = {
  // setAlarm changes the reminder and returns the calendar for it.
  setAlarm(value) {
    state.alarm = value;
    store.alarm = value;
    // The controls show it already.
    state.drawn = currentModel();
    return calendar();
  },
  addCalendar: () => showAdd({ calendar: calendar(), model: state.drawn, page: siteURL('./').toString(), download }),
  copy: copyField,
  save: (label) => change(store.add(state.data.address, label)),
  makeDefault: () => change(store.makeDefault(state.data.address)),
  remove: () => change(store.remove(state.data.address)),
  show: showAddress,
};

// Finding an address

// attempt runs the work of showing an address. If it breaks, it says so
// rather than leave the loader turning.
async function attempt(work) {
  const isCurrent = ask();
  try {
    await work(isCurrent);
  } catch (err) {
    if (isCurrent()) {
      stop(showError, 'Something went wrong. Try again.');
    }
    throw err;
  }
}

// showAddress looks an address up and shows its schedule.
function showAddress(address) {
  return attempt((isCurrent) => find(address, isCurrent));
}

// showChosen shows one of the properties offered.
function showChosen(property) {
  return attempt((isCurrent) => {
    stop(showLoading, property.address);
    return showLooked(property, isCurrent);
  });
}

async function find(address, isCurrent) {
  const last = store.recall(address);
  // isShown is whether this address's schedule is on screen while the City is
  // asked. It is if it's the one already there, and for an address looked up
  // before it's drawn now from what the City said then.
  let isShown = state.data?.address === address;
  if (!isShown) {
    stop(showLoading, address);
    isShown = Boolean(last?.days) && await showProperty(last, isCurrent);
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
    if (isCurrent()) {
      showUnanswered(last, isShown);
    }
    return;
  }
  if (!isCurrent()) {
    return;
  }

  if (properties.length === 1) {
    await showLooked(properties[0], isCurrent);
    return;
  }
  // It's no longer the answer for this address, so it isn't drawn first the
  // next time.
  store.forget(address);
  if (properties.length > 1) {
    stop(showChoices, properties, showChosen);
  } else if (similar.length > 0) {
    // It isn't quite what was typed, so it's offered rather than shown.
    stop(showChoices, similar, showChosen);
  } else {
    stop(showError, `The City has no property at ${displayAddress(address)}. Write it like 1830 Fitzwater St.`);
  }
}

// showUnanswered says the City's records didn't answer, beside the schedule
// if it's on screen.
function showUnanswered(last, isShown) {
  if (!isShown) {
    stop(showError, last?.days ? NOT_LOADED : 'The City’s address records didn’t answer. Try again in a few minutes.');
  } else if (last) {
    const when = shortDate(local(last.at).date).split(', ')[1];
    state.data = { ...state.data, warning: `The City’s address records didn’t answer, so these trash days are from ${when}.` };
    renderChanges();
  }
}

// showLooked shows a property the City just described, and remembers it for
// the next visit.
async function showLooked(property, isCurrent) {
  const { address, days } = property;
  if (!days) {
    store.forget(address);
    stop(showError, `The City lists no trash day for ${displayAddress(address)}.`);
    return;
  }
  if (state.data && sameLookup(state.data, property)) {
    // It's what's on screen, so there's only a warning to take away.
    state.data = { ...state.data, warning: '' };
    renderChanges();
  } else if (!await showProperty(property, isCurrent)) {
    if (isCurrent()) {
      stop(showError, NOT_LOADED);
    }
    return;
  }
  store.remember({ address, days }, Date.now());
}

async function get(path, timeout) {
  const res = await fetch(siteURL(path), { cache: 'no-cache', signal: AbortSignal.timeout(timeout) });
  if (!res.ok) {
    throw new Error(`${path} answered ${res.status}`);
  }
  return res;
}

const getJSON = async (path, timeout) => (await get(path, timeout)).json();

// showProperty draws the schedule for a property's days, and returns whether
// it did: not if the schedule didn't load, or another address was asked for
// meanwhile. It waits only for this site's own files. The City's alerts are
// asked for at the same time, and update adds them when they answer, to
// whichever address is on screen by then: they're the same for all of them.
async function showProperty({ address, days }, isCurrent) {
  const alerts = live(Date.now());
  const [schedule, published] = await Promise.allSettled([
    getJSON(`schedules/${days}.json`, SCHEDULE_TIMEOUT_MS),
    // The alerts are newer than the published copy, if they're already in.
    alerts.value ?? getJSON('data/closures.json', PUBLISHED_TIMEOUT_MS),
  ]);
  if (!isCurrent() || schedule.status === 'rejected') {
    return false;
  }
  store.view(address);
  state.closures = alerts.value ?? (published.status === 'fulfilled' ? published.value : null);
  const data = state.closures ? applyClosures(schedule.value, state.closures.closures) : schedule.value;
  state.data = { ...data, address, days, warning: '' };
  state.checking = !alerts.value;
  render(showResult);
  updateFrom(alerts);
  return true;
}

// updateFrom adds closures to the page when they answer. With nothing on
// screen there's nothing to do: the next address drawn takes them from live.
async function updateFrom(alerts) {
  let { closures } = state;
  try {
    closures = await alerts.promise;
  } catch {
    // The relay didn't answer, so what's there stands.
  }
  state.checking = false;
  if (state.data && closures && state.closures !== closures) {
    state.closures = closures;
    state.data = applyClosures(state.data, closures.closures);
  }
  renderChanges();
}

// keepCurrent keeps a page left open up to date, so it doesn't still say
// tonight in the morning, or lose track of closures.
function keepCurrent() {
  const check = () => {
    if (document.hidden || !state.data) {
      return;
    }
    renderChanges();
    // This is when they were last read, so a try that fails is made again at
    // the next check.
    const read = Date.parse(state.closures?.sources?.oem?.lastSuccessAt ?? '') || 0;
    if (Date.now() - read >= REFRESH_EVERY_MS) {
      updateFrom(live(Date.now()));
    }
  };
  setInterval(check, CHECK_EVERY_MS);
  document.addEventListener('visibilitychange', check);
  window.addEventListener('pageshow', check);
}

// Starting

const fillSearch = wireSearch({
  shown: shownAddress,
  choose(address) {
    if (address) {
      showAddress(address);
      return;
    }
    // Whatever is still being checked for the last address is dropped.
    ask();
    stop(showError, 'Enter an address, like 1830 Fitzwater St.');
  },
});

wireMenu({
  menu: $('menu'),
  list: $('designs'),
  designs: DESIGNS,
  current: state.design.id,
  choose(id) {
    state.design = designFor(id);
    store.design = id;
    if (state.data) {
      render(updateResult);
    }
  },
});

// The link to the City's own lookup, which a design may show.
$('city-lookup').href = SOURCES.lookup.url;

keepCurrent();
// The alerts are asked for now, so they're likely in by the time an address
// has been typed and found. A failure shows up when they're used.
live(Date.now());

// index.html has the loader showing already, so there's something on the page
// before this runs. first-frame.js kept it out of a first visit's first
// frame; from here it's shown and hidden as addresses are looked up.
delete document.documentElement.dataset.fresh;
const first = store.first;
if (first) {
  showAddress(first);
} else {
  showIntro(savedAddresses(), showAddress);
  // A phone wouldn't bring its keyboard up for this, only mark the box.
  if (!isTouch()) {
    $('address').focus();
  }
}
