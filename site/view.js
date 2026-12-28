// Shows an address's trash day in one of five layouts. Each shows only the
// day, the bins and when to put them out; the rest is behind "More".

import { h, sourceLink, svg } from './dom.js';
import { addDays } from './model.js';

export const LAYOUTS = [
  { id: 'sentence', name: 'Sentence' },
  { id: 'count', name: 'Countdown' },
  { id: 'tile', name: 'Calendar page' },
  { id: 'strip', name: 'Next 7 days' },
  { id: 'bins', name: 'By bin' },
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

function sentence(model) {
  const { next } = model;
  const verb = next.kinds.length === 2 ? 'go' : 'goes';
  const words = next.away === 0
    ? [`${kindsText(next.kinds)} ${next.kinds.length === 2 ? 'get' : 'gets'} picked up `, h('em', {}, 'today'), '.']
    : [`${kindsText(next.kinds)} ${verb} out `, h('em', {}, evening(model)), '.'];
  return h(
    'div',
    { class: 'l-sentence' },
    h('p', { class: 'words' }, words),
    h('p', { class: 'sub' }, next.away === 0 ? outLine(model) : `After ${model.goesOut.from}, for pickup ${weekday(next)}, ${monthDay(next)}`),
  );
}

function count(model) {
  const { next } = model;
  let big = String(next.away);
  let label = next.away === 1 ? 'day until trash day' : 'days until trash day';
  if (next.away === 0) {
    big = 'Today';
    label = 'is trash day';
  }
  return h(
    'div',
    { class: 'l-count' },
    h('p', { class: 'big' }, big),
    h('p', { class: 'label' }, label),
    h('p', { class: 'sub' }, `${weekday(next)}, ${monthDay(next)}`),
    h('p', { class: 'kinds' }, bins(next.kinds), kindsText(next.kinds)),
    h('p', { class: 'out' }, outLine(model)),
  );
}

function tile(model) {
  const { next } = model;
  const [month, day] = monthDay(next).split(' ');
  return h(
    'div',
    { class: 'l-tile' },
    h('div', { class: 'page-tile', 'aria-label': next.long, role: 'img' },
      h('span', { class: 'month' }, month.slice(0, 3)),
      h('span', { class: 'num' }, day),
      h('span', { class: 'dow' }, weekday(next))),
    h('div', { class: 'beside' },
      h('p', { class: 'when' }, upperFirst(next.relative)),
      h('p', { class: 'kinds' }, bins(next.kinds), kindsText(next.kinds)),
      h('p', { class: 'out' }, outLine(model))),
  );
}

function strip(model) {
  const { next, pickups, today } = model;
  const byDate = new Map(pickups.map((p) => [p.date, p]));
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const name = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' });
  return h(
    'div',
    { class: 'l-strip' },
    h('ol', { class: 'days' }, days.map((date, i) => {
      const p = byDate.get(date);
      const label = name.format(Date.parse(`${date}T00:00:00Z`));
      let state = '';
      if (p) {
        state = isOff(p) ? 'is-off' : 'is-pickup';
      }
      return h(
        'li',
        { class: `${state}${p === next ? ' is-next' : ''}` },
        h('span', { class: 'dow' }, i === 0 ? 'Today' : label),
        h('span', { class: 'num' }, String(Number(date.slice(8)))),
        h('span', { class: 'mark' }, p && !isOff(p) ? bins(p.kinds) : p && h('span', { 'aria-label': 'No pickup' }, '×')),
      );
    })),
    h('p', { class: 'line' }, h('strong', {}, `${upperFirst(next.away <= 1 ? next.relative : weekday(next))}: `), kindsText(next.kinds).toLowerCase()),
    h('p', { class: 'out' }, outLine(model)),
  );
}

function byBin(model) {
  const { pickups, goesOut } = model;
  const nextFor = (kind) => pickups.find((p) => !isOff(p) && p.kinds.includes(kind));
  const column = (kind) => {
    const p = nextFor(kind);
    return h(
      'div',
      { class: `col col-${kind}` },
      bin(kind),
      h('p', { class: 'kind' }, upperFirst(kind)),
      h('p', { class: 'day' }, p ? (p.away <= 1 ? upperFirst(p.relative) : weekday(p)) : 'None'),
      p && h('p', { class: 'date' }, monthDay(p)),
    );
  };
  return h(
    'div',
    { class: 'l-bins' },
    h('div', { class: 'cols' }, column('trash'), column('recycling')),
    h('p', { class: 'out' }, outLine({ ...model, goesOut })),
  );
}

const DRAW = { sentence, count, tile, strip, bins: byBin };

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
  const draw = DRAW[layout] ?? sentence;
  root.replaceChildren(
    h('section', { class: 'answer', 'aria-label': 'Next pickup' }, model.next ? draw(model) : h('p', { class: 'none' }, 'No pickup scheduled.')),
    notes(model),
    more(model, actions),
  );
}
