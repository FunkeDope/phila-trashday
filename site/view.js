// Shows an address's trash day in one of six layouts. Each shows the day,
// the bins and when to put them out; the rest is behind "More". Five follow
// the look of sites from 2012 to 2016 (looks/*.css names them), and the sixth
// is a sticky note.

import { h, sourceLink, svg } from './dom.js';

export const LAYOUTS = [
  { id: 'narrow', name: 'Narrow' },
  { id: 'bar', name: 'Bar' },
  { id: 'sidebar', name: 'Sidebar' },
  { id: 'list', name: 'List' },
  { id: 'answer', name: 'Answer' },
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

// why is the reason a pickup is different, or nothing.
function why(p) {
  if (p.alert) {
    return p.alert.text;
  }
  if (isOff(p)) {
    return p.holiday ? `${p.holiday} week` : '';
  }
  return p.usual ? `moved from ${weekday(p.usual)}${p.holiday ? ` for ${p.holiday}` : ''}` : '';
}

// The six layouts. Each returns the main answer.

function narrow(model) {
  return h(
    'div',
    { class: 'jumbotron' },
    h('h2', {}, when(model)),
    h('p', { class: 'lead' }, `${what(model)} ${pickupLine(model.next)}`),
    h('p', {}, h('a', { class: 'btn-cta cal-link', href: model.calendar.webcal }, 'Add to calendar')),
  );
}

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
      h('dl', { class: 'cols' }, facts(model).map(([label, value]) => h('div', {}, h('dt', {}, label), h('dd', {}, value))))),
  );
}

function sidebar(model) {
  const { next } = model;
  const title = next.away === 0
    ? `${kindsText(next.kinds)} pickup is today`
    : `${kindsText(next.kinds)} ${next.kinds.length === 2 ? 'go' : 'goes'} out ${evening(model)}`;
  return h(
    'div',
    { class: 'l-doc' },
    h('h2', {}, title),
    h('table', {}, h('tbody', {}, facts(model).map(([label, value]) => h('tr', {}, h('th', { scope: 'row' }, label), h('td', {}, value))))),
  );
}

function list(model) {
  const { pickups, next } = model;
  const day = (p) => {
    const [name, rest] = p.short.split(', ');
    const [month, date] = rest.split(' ');
    return `${name} ${month} ${date.padStart(2, '0')}`;
  };
  return h(
    'div',
    { class: 'l-list' },
    h('p', { class: 'lede' }, `${what(model)} ${pickupLine(next)}`),
    h('h2', {}, 'Pickups'),
    h('ul', { class: 'posts' }, pickups.slice(0, 6).map((p) => h('li', { class: `${p === next ? 'is-next' : ''}${isOff(p) ? ' is-off' : ''}` },
      h('span', { class: 'd' }, day(p)), ' » ', isOff(p) ? 'No pickup' : kindsText(p.kinds),
      why(p) && h('span', { class: 'why' }, ` (${why(p)})`)))),
  );
}

function answer(model) {
  const { next, goesOut } = model;
  const kinds = kindsText(next.kinds);
  let sub = `Next: ${evening(model)} after ${goesOut.from}, ${lowerFirst(kinds)}.`;
  if (next.away === 0) {
    sub = `${kinds}. Have it out by ${goesOut.until}.`;
  } else if (goesOut.isTonight) {
    sub = `${kinds}, after ${goesOut.from}. Pickup is tomorrow.`;
  }
  return h(
    'div',
    { class: 'l-answer' },
    h('p', { class: 'q' }, next.away === 0 ? 'Is it trash day?' : 'Trash out tonight?'),
    h('p', { class: 'a' }, next.away === 0 || goesOut.isTonight ? 'YES' : 'NO'),
    h('p', { class: 'sub' }, sub),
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

const DRAW = { narrow, bar, sidebar, list, answer, note };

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
  const draw = DRAW[layout] ?? narrow;
  root.replaceChildren(
    h('section', { class: 'answer', 'aria-label': 'Next pickup' }, model.next ? draw(model) : h('p', { class: 'none' }, 'No pickup scheduled.')),
    notes(model),
    more(model, actions),
  );
}
