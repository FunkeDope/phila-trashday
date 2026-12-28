// Shows an address's trash day in one of two layouts. Each shows only the
// day, the bins and when to put them out; the rest is behind "More".

import { h, sourceLink, svg } from './dom.js';

export const LAYOUTS = [
  { id: 'basic', name: 'Basic' },
  { id: 'note', name: 'Sticky note' },
];

const upperFirst = (text) => text.charAt(0).toUpperCase() + text.slice(1);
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

function outLine(model) {
  const { next, goesOut } = model;
  if (next.away === 0) {
    return `Have it out by ${goesOut.until}`;
  }
  return `Put it out ${evening(model)} after ${goesOut.from}`;
}

// notes are the short lines for anything different, shown in both layouts.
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

// The two layouts. Each returns the main answer.

function basic(model) {
  const { next } = model;
  return h(
    'div',
    { class: 'l-basic' },
    h('p', { class: 'b-label' }, next.away === 0 ? 'Pickup is today' : 'Next pickup'),
    h('p', { class: 'b-day' }, next.long),
    next.away !== 0 && h('p', { class: 'b-away' }, upperFirst(next.relative)),
    h('p', { class: 'b-kinds' }, bins(next.kinds), kindsText(next.kinds)),
    h('p', { class: 'b-out' }, `${outLine(model)}.`),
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

const DRAW = { basic, note };

// More: everything else, kept short.

function more(model, actions) {
  const { next, missed, pickups, normal, calendar, savedAs, saved } = model;
  const upcoming = pickups.filter((p) => p !== next && !missed.includes(p)).slice(0, 4);

  const url = h('input', { type: 'text', readonly: true, value: calendar.url, 'aria-label': 'Calendar link' });
  const add = h('a', { class: 'button', href: calendar.webcal }, 'Add to calendar');
  const status = h('p', { class: 'status', role: 'status' });
  const alarm = h('select', {
    'aria-label': 'Reminder',
    onchange: () => {
      const links = actions.setAlarm(alarm.value);
      url.value = links.url;
      add.href = links.webcal;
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
      h('h2', {}, 'Coming up'),
      h('ul', { class: 'upcoming' }, upcoming.map((p) => h('li', { class: isOff(p) ? 'off' : '' },
        h('span', {}, p.short), isOff(p) ? h('span', {}, 'No pickup') : h('span', {}, bins(p.kinds), kindsText(p.kinds))))),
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
  const draw = DRAW[layout] ?? basic;
  root.replaceChildren(
    h('section', { class: 'answer', 'aria-label': 'Next pickup' }, model.next ? draw(model) : h('p', { class: 'none' }, 'No pickup scheduled.')),
    notes(model),
    more(model, actions),
  );
}
