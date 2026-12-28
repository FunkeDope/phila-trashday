// Shows an address's trash day in one of five layouts. Each shows only the
// day, the bins and when to put them out; the rest is behind "More".

import { h, sourceLink, svg } from './dom.js';
import { addDays } from './model.js';

export const LAYOUTS = [
  { id: 'sign', name: 'Street sign' },
  { id: 'paper', name: 'Newspaper' },
  { id: 'receipt', name: 'Receipt' },
  { id: 'board', name: 'Departure board' },
  { id: 'note', name: 'Sticky note' },
];

const upperFirst = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const weekday = (d) => d.long.split(',')[0];
const monthDay = (d) => d.long.split(', ')[1];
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

// The five layouts. Each returns the main answer.

const dayWord = (p) => (p.away <= 1 ? upperFirst(p.relative) : weekday(p));
const plural = (kinds, one, two) => (kinds.length === 2 ? two : one);

function sign(model) {
  const { next } = model;
  return h(
    'div',
    { class: 'l-sign' },
    h('div', { class: 'sign' },
      h('p', { class: 'sign-top' }, next.away === 0 ? 'Trash day' : 'Next trash day'),
      h('p', { class: 'sign-day' }, dayWord(next)),
      h('p', { class: 'sign-date' }, monthDay(next)),
      h('p', { class: 'sign-kinds' }, bins(next.kinds), kindsText(next.kinds))),
    h('div', { class: 'sign sign-small' }, h('p', {}, outLine(model))),
  );
}

function paper(model) {
  const { next, goesOut, today } = model;
  const dateline = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(Date.parse(`${today}T00:00:00Z`));
  const headline = next.away === 0
    ? `${kindsText(next.kinds)} ${plural(next.kinds, 'is', 'are')} picked up today`
    : `${kindsText(next.kinds)} ${plural(next.kinds, 'goes', 'go')} out ${evening(model)}`;
  return h(
    'div',
    { class: 'l-paper' },
    h('p', { class: 'masthead' }, 'The Trash Day'),
    h('p', { class: 'dateline' }, h('span', {}, 'Philadelphia'), h('span', {}, dateline)),
    h('p', { class: 'headline' }, headline),
    h('p', { class: 'deck' }, next.away === 0
      ? `Bins have to be out by ${goesOut.until}.`
      : `Pickup is ${next.long}. Bins can go out after ${goesOut.from} the night before.`),
  );
}

function receipt(model) {
  const { next, goesOut, address } = model;
  const line = (left, right) => h('p', { class: 'r-line' }, h('span', {}, left), h('span', { class: 'fill', 'aria-hidden': 'true' }), h('span', {}, right));
  return h(
    'div',
    { class: 'l-receipt' },
    h('div', { class: 'slip' },
      h('p', { class: 'r-head' }, 'Philly trash day'),
      h('p', { class: 'r-center' }, address),
      h('hr'),
      line('Next pickup', next.short),
      line('When', next.relative),
      h('hr'),
      line('Trash', next.kinds.includes('trash') ? 'Yes' : 'No'),
      line('Recycling', next.kinds.includes('recycling') ? 'Yes' : 'No'),
      h('hr'),
      line('Put out', next.away === 0 ? `By ${goesOut.until}` : `${goesOut.isTonight ? 'Tonight' : goesOut.short.split(',')[0]} ${goesOut.from}`),
      line('Out by', `${goesOut.until} ${next.short.split(',')[0]}`),
      h('p', { class: 'r-center r-foot' }, 'Data from the City of Philadelphia')),
  );
}

function board(model) {
  const { pickups, next, goesOut } = model;
  const status = (p) => ({
    canceled: 'Canceled', suspended: 'Suspended', moved: 'Moved', possible: 'May be late', unknown: 'Check', rescheduled: 'New date',
  })[p.state] ?? 'On time';
  const fmt = (p) => `${p.short.split(',')[0]} ${monthDay(p).split(' ')[1].padStart(2, '0')} ${monthDay(p).split(' ')[0].slice(0, 3)}`;
  const rows = pickups.slice(0, 5);
  return h(
    'div',
    { class: 'l-board' },
    h('div', { class: 'board-top' }, h('p', {}, 'Collections'), h('p', { class: 'board-out' }, next.away === 0 ? `Out by ${goesOut.until}` : `Out ${goesOut.isTonight ? 'tonight' : goesOut.short.split(',')[0]} ${goesOut.from}`)),
    h('table', {},
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Day'), h('th', { scope: 'col' }, 'Service'), h('th', { scope: 'col' }, 'Status'))),
      h('tbody', {}, rows.map((p) => h('tr', { class: `${p === next ? 'is-next' : ''}${isOff(p) ? ' is-off' : ''}` },
        h('td', {}, fmt(p)),
        h('td', {}, isOff(p) ? 'No pickup' : kindsText(p.kinds).replace(' and ', ' + ')),
        h('td', { class: `st st-${p.state}` }, status(p)))))),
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

const DRAW = { sign, paper, receipt, board, note };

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
  const draw = DRAW[layout] ?? sign;
  root.replaceChildren(
    h('section', { class: 'answer', 'aria-label': 'Next pickup' }, model.next ? draw(model) : h('p', { class: 'none' }, 'No pickup scheduled.')),
    notes(model),
    more(model, actions),
  );
}
