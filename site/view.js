// Shows an address's trash day in one of seven layouts. Each shows the
// day, the bins and when to put them out; the rest is behind "More". Six
// follow a published design system (looks/*.css names each), and the seventh
// is a sticky note.

import { h, sourceLink, svg } from './dom.js';

export const LAYOUTS = [
  { id: 'bar', name: 'Bar' },
  { id: 'material', name: 'Material You' },
  { id: 'apple', name: 'Apple' },
  { id: 'panel', name: 'Panel' },
  { id: 'blue', name: 'Blue' },
  { id: 'primer', name: 'Primer' },
  { id: 'note', name: 'Sticky note' },
];

const upperFirst = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const lowerFirst = (text) => text.charAt(0).toLowerCase() + text.slice(1);
const weekday = (d) => d.long.split(',')[0];
const isOff = (p) => p.state === 'canceled' || p.state === 'suspended';
const kindsText = (kinds) => (kinds.length === 2 ? 'Trash and recycling' : upperFirst(kinds[0] ?? ''));

function bin(kind) {
  return svg(
    'svg',
    { class: `bin bin-${kind}`, viewBox: '0 0 24 24', 'aria-hidden': 'true' },
    svg('rect', { x: 9, y: 2, width: 6, height: 2.5, rx: 1 }),
    svg('rect', { x: 3, y: 4.5, width: 18, height: 3, rx: 1.2 }),
    svg('path', { d: 'M5 9h14l-1.4 12.2a1 1 0 0 1-1 .8H7.4a1 1 0 0 1-1-.8z' }),
  );
}

const bins = (kinds) => h('span', { class: 'bins' }, kinds.map(bin));

// evening names the night bins go out: tonight, Friday, or a date.
function evening({ goesOut }) {
  if (goesOut.isTonight) {
    return 'tonight';
  }
  if (goesOut.away === 1) {
    return 'tomorrow night';
  }
  return goesOut.away < 7 ? `${weekday(goesOut)} night` : `${goesOut.short} at night`;
}

// notes are the short lines for anything different, shown in every layout.
function notes(model) {
  const { next, missed, closures, warning } = model;
  const list = missed.map((p) => h('li', { class: 'note-change' }, p.alert
    ? `${p.short}: ${p.alert.text}`
    : `No pickup ${p.short}${p.holiday ? ` (${p.holiday} week)` : ''}`));
  if (next?.alert) {
    list.push(h('li', { class: 'note-change' }, next.alert.text));
  } else if (next?.usual) {
    list.push(h('li', { class: 'note-change' }, `Moved from ${weekday(next.usual)}${next.holiday ? ` for ${next.holiday}` : ''}`));
  }
  if (!closures.isKnown) {
    list.push(h('li', {}, closures.text));
  }
  if (warning) {
    list.push(h('li', {}, warning));
  }
  return list.length > 0 && h('ul', { class: 'notes' }, list);
}

// when names the time to act, as a heading: Today, Tonight, Friday night.
const when = (model) => (model.next.away === 0 ? 'Today' : upperFirst(evening(model)));

// what says what to do, as a sentence.
function what({ next, goesOut }) {
  const kinds = lowerFirst(kindsText(next.kinds));
  return next.away === 0 ? `Have ${kinds} out by ${goesOut.until}.` : `Put out ${kinds} after ${goesOut.from}.`;
}

const pickupLine = (next) => (next.away === 0 ? 'Pickup is today.' : `Pickup is ${next.long}.`);

// facts are the times for the next pickup, as label and value.
function facts({ next, goesOut }) {
  const out = goesOut.isTonight ? 'Tonight' : goesOut.away < 7 ? weekday(goesOut) : goesOut.short;
  return [
    next.away !== 0 && ['Put out', `${out} after ${goesOut.from}`],
    ['Have out by', `${goesOut.until} ${next.away === 0 ? 'today' : weekday(next)}`],
    ['Pickup', next.long],
  ].filter(Boolean);
}

// factList is those times as a list of terms.
const factList = (model, name = 'facts') => h('dl', { class: name }, facts(model).map(([label, value]) => (
  h('div', {}, h('dt', {}, label), h('dd', {}, value)))));

// title says what goes out and when, as a page heading.
function title(model) {
  const { next } = model;
  const kinds = kindsText(next.kinds);
  return next.away === 0 ? `${kinds} pickup is today` : `${kinds} ${next.kinds.length === 2 ? 'go' : 'goes'} out ${evening(model)}`;
}

// Material You's icons, from Google's set (Apache 2.0).
const ICONS = {
  'Put out': 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
  'Have out by': 'M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z',
  Pickup: 'M17 12h-5v5h5v-5zM16 1v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2h-1V1h-2zm3 18H5V8h14v11z',
};

// The seven layouts. Each returns the main answer.

function bar(model) {
  const { next } = model;
  return h(
    'div',
    { class: 'l-bar' },
    h('div', { class: 'big' },
      h('h2', {}, when(model)),
      h('p', {}, lowerFirst(what(model)).slice(0, -1))),
    h('div', { class: 'sec' },
      h('div', { class: 'sec-head' }, h('h3', {}, 'Next pickup'), h('small', {}, upperFirst(next.relative))),
      factList(model, 'cols')),
  );
}

function panel(model) {
  return h(
    'div',
    { class: 'l-panel' },
    h('div', { class: 'panel' },
      h('h2', {}, when(model)),
      h('p', {}, what(model).slice(0, -1))),
    factList(model),
  );
}

function blue(model) {
  const { next, goesOut } = model;
  return h(
    'div',
    { class: 'l-blue' },
    h('h2', {}, title(model)),
    h('p', { class: 'lede' }, next.away === 0 ? `Have it out by ${goesOut.until}.` : `Put it out after ${goesOut.from}. ${pickupLine(next)}`),
    h('div', { class: 'care' },
      h('div', { class: 'care-head' }, h('h3', {}, 'Next pickup'), h('span', { class: 'care-arrow', 'aria-hidden': 'true' })),
      h('div', { class: 'care-body' }, factList(model))),
  );
}

function material(model) {
  const icon = (d) => svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d }));
  return h(
    'div',
    { class: 'm3' },
    h('div', { class: 'm3-hero' },
      h('h2', {}, when(model)),
      h('p', {}, what(model)),
      h('a', { class: 'm3-filled cal-link', href: model.calendar.webcal }, 'Add to calendar')),
    h('ul', { class: 'm3-list' }, facts(model).map(([label, value]) => h('li', {},
      icon(ICONS[label]),
      h('span', { class: 'm3-text' }, h('span', {}, value), h('span', { class: 'm3-support' }, label))))),
  );
}

function apple(model) {
  return h(
    'div',
    { class: 'ios' },
    h('div', { class: 'ios-summary' },
      h('h2', {}, when(model)),
      h('p', {}, what(model))),
    h('h3', { class: 'ios-header' }, 'Next pickup'),
    factList(model, 'ios-group'),
    h('div', { class: 'ios-group ios-actions' }, h('a', { class: 'cal-link', href: model.calendar.webcal }, 'Add to Calendar')),
  );
}

function primer(model) {
  const { next } = model;
  return h(
    'div',
    { class: 'l-primer' },
    h('div', { class: 'subhead' },
      h('h2', {}, when(model)),
      h('a', { class: 'btn btn-primary cal-link', href: model.calendar.webcal }, 'Add to calendar'),
      h('p', {}, `${what(model)} ${pickupLine(next)}`)),
    h('div', { class: 'box' },
      h('div', { class: 'box-header' }, h('h3', {}, 'Next pickup'), h('span', {}, upperFirst(next.relative))),
      factList(model)),
  );
}

function note(model) {
  const { next, goesOut } = model;
  return h(
    'div',
    { class: 'l-note' },
    h('div', { class: 'sticky' },
      h('p', { class: 'n-what' }, kindsText(next.kinds).replace(' and ', ' + ')),
      h('p', { class: 'n-when' }, next.away === 0 ? 'out by ' + goesOut.until : `out ${evening(model)}`),
      next.away !== 0 && h('p', { class: 'n-time' }, `after ${goesOut.from}`),
      h('p', { class: 'n-for' }, `pickup ${next.short}`)),
  );
}

const DRAW = { bar, material, apple, panel, blue, primer, note };

// More: everything else, kept short.

function more(model, actions) {
  const { next, missed, pickups, normal, calendar, savedAs, saved } = model;
  const upcoming = pickups.filter((p) => p !== next && !missed.includes(p)).slice(0, 4);

  const url = h('input', { type: 'text', readonly: true, value: calendar.url, 'aria-label': 'Calendar link' });
  const add = h('a', { class: 'button cal-link', href: calendar.webcal }, 'Add to calendar');
  const status = h('p', { class: 'status', role: 'status' });
  const alarm = h('select', {
    'aria-label': 'Reminder',
    onchange: () => {
      const links = actions.setAlarm(alarm.value);
      url.value = links.url;
      // The layout may link to the calendar too.
      document.querySelectorAll('a.cal-link').forEach((a) => {
        a.href = links.webcal;
      });
    },
  }, calendar.alarms.map((a) => h('option', { value: a.value, selected: a.value === calendar.alarm }, a.value === 'off' ? 'No reminder' : `Reminder ${a.label}`)));
  const copy = h('button', {
    type: 'button',
    class: 'link',
    onclick: async () => {
      status.textContent = await actions.copy(url) ? 'Copied.' : 'Select the link and copy it.';
    },
  }, 'Copy link');

  const attempt = (kept) => {
    status.textContent = kept ? '' : 'This browser doesn’t allow saving.';
  };
  const label = h('input', { type: 'text', maxlength: 40, placeholder: 'Name, like Home', 'aria-label': 'Name' });
  const others = saved.filter((a) => !a.isCurrent).map((a) => (
    h('button', { type: 'button', class: 'link', onclick: () => actions.show(a.id) }, a.label ? `${a.label}: ${a.address}` : a.address)));

  const usually = normal.second ? `${normal.first.name}, and ${normal.second.name} for trash only` : normal.first.name;

  return h(
    'details',
    { class: 'more' },
    h('summary', {}, 'More'),
    h('div', { class: 'more-body' },
      h('div', { class: 'coming' },
        h('h2', {}, 'Coming up'),
        h('ul', { class: 'upcoming' }, upcoming.map((p) => h('li', { class: isOff(p) ? 'off' : '' },
          h('span', {}, p.short), isOff(p) ? h('span', {}, 'No pickup') : h('span', {}, bins(p.kinds), kindsText(p.kinds)))))),
      h('p', {}, `Usually ${usually}.`),

      h('h2', {}, 'Calendar'),
      h('div', { class: 'row' }, alarm, add),
      h('div', { class: 'row' }, url, copy),

      h('h2', {}, 'Saved'),
      others,
      savedAs
        ? h('div', { class: 'row' },
          h('span', {}, `Saved as ${savedAs.label || 'an address'}.`),
          !savedAs.isDefault && h('button', { type: 'button', class: 'link', onclick: () => attempt(actions.makeDefault()) }, 'Open first'),
          h('button', { type: 'button', class: 'link', onclick: () => attempt(actions.remove()) }, 'Remove'))
        : h('form', {
          class: 'row',
          onsubmit: (e) => {
            e.preventDefault();
            attempt(actions.save(label.value.trim()));
          },
        }, label, h('button', { type: 'submit', class: 'button' }, 'Save')),
      status,
      sources(model)),
  );
}

function sources({ normal, twice, goesOut, closures, holidayNote, sources: list }) {
  const find = (title) => list.find((s) => s.title === title);
  const line = (text, ...links) => h('li', {}, text, ' ', links.filter(Boolean).map((l, i) => [i > 0 && ', ', l]));
  return h(
    'details',
    { class: 'sources' },
    h('summary', {}, 'Sources'),
    h('ul', {},
      line('Pickup days: the City’s record for this address.', sourceLink(normal.record, 'Record')),
      line(`Holidays: no pickup on City holidays, and the rest of the week runs a day late. ${holidayNote}`, sourceLink(find('City holidays and closures'), 'City page')),
      twice.isEligible && line('Two pickups a week: the City chose dense neighborhoods.', ...[...new Set(twice.areas.map((a) => a.source))].map((s) => sourceLink(s))),
      goesOut && line(`Set-out times: after ${goesOut.from} the night before, by ${goesOut.until}.`, sourceLink(goesOut.source, 'City rules')),
      line(closures.text, sourceLink(closures.source, 'City alerts')),
      line('Check any address:', sourceLink(normal.lookup, 'City lookup'))),
  );
}

// render replaces what's in root with the schedule, in the named layout.
export function render(root, model, actions, layout) {
  const draw = DRAW[layout] ?? bar;
  root.replaceChildren(
    h('section', { class: 'answer', 'aria-label': 'Next pickup' }, model.next ? draw(model) : h('p', { class: 'none' }, 'No pickup scheduled.')),
    notes(model),
    more(model, actions),
  );
}
