// Shows an address's trash day. The day is the page; everything else is small.

import { h, sourceLink, svg } from './dom.js';

const SOON = 4;

const upperFirst = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const weekday = (d) => d.long.split(',')[0];
const monthDay = (d) => d.long.split(', ')[1];
const isOff = (p) => p.state === 'canceled' || p.state === 'suspended';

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
const kindsText = (kinds) => (kinds.length === 2 ? 'Trash and recycling' : upperFirst(kinds[0] ?? ''));

function setOutText({ next, goesOut }) {
  if (next.away === 0) {
    return `Have it out by ${goesOut.until}`;
  }
  const evening = goesOut.isTonight ? 'tonight' : goesOut.away < 7 ? weekday(goesOut) : goesOut.long;
  return `Put it out ${evening} after ${goesOut.from}`;
}

function answer(model) {
  const { next, missed, closures } = model;
  const flags = missed.map((p) => h('p', { class: 'flag' }, h('strong', {}, `No pickup ${weekday(p)}, ${monthDay(p)}.`), ' ', p.alert ? p.alert.text : 'Holiday week.'));
  if (!closures.isKnown) {
    flags.push(h('p', { class: 'flag flag-quiet' }, closures.text));
  }
  if (!next) {
    return h('section', { class: 'answer' }, flags, h('p', { class: 'day' }, 'No pickup scheduled'));
  }
  let day = weekday(next);
  let date = `${monthDay(next)} · ${next.relative}`;
  if (next.away <= 1) {
    day = upperFirst(next.relative);
    date = `${weekday(next)}, ${monthDay(next)}`;
  }
  const changed = next.alert || next.state !== 'regular';
  return h(
    'section',
    { class: `answer${model.goesOut?.isTonight || next.away === 0 ? ' answer-now' : ''}`, 'aria-label': 'Next pickup' },
    flags,
    h('p', { class: 'label' }, next.away === 0 ? 'Trash day is' : 'Next trash day'),
    h('p', { class: 'day' }, day),
    h('p', { class: 'date' }, date),
    h('p', { class: 'what' }, bins(next.kinds), kindsText(next.kinds)),
    h('p', { class: 'out' }, setOutText(model)),
    changed && h(
      'details',
      { class: 'change' },
      h('summary', {}, next.alert ? next.alert.text : `Moved from ${weekday(next.usual ?? next)}`, h('span', { class: 'why' }, 'Why?')),
      h('p', {}, next.reason.text, ' ', next.reason.source && sourceLink(next.reason.source, 'Source')),
      next.alert?.url && h('p', {}, sourceLink({ url: next.alert.url, title: next.alert.title }, 'City notice')),
    ),
  );
}

function soon({ next, missed, pickups }) {
  // Missed pickups are already flagged above the answer.
  const later = pickups.filter((p) => p !== next && !missed.includes(p));
  const row = (p) => h(
    'li',
    { class: isOff(p) ? 'off' : '' },
    h('span', { class: 'when' }, p.short),
    isOff(p)
      ? h('span', { class: 'what' }, p.state === 'suspended' ? 'Suspended' : 'No pickup')
      : h('span', { class: 'what' }, bins(p.kinds), kindsText(p.kinds), p.usual && h('small', {}, `moved from ${p.usual.short.split(',')[0]}`)),
  );
  const list = h('ul', { class: 'soon-list' }, later.slice(0, SOON).map(row));
  const more = later.length > SOON && h('button', {
    type: 'button',
    class: 'link',
    onclick: () => {
      list.replaceChildren(...later.map(row));
      more.remove();
    },
  }, 'Show all');
  return h('section', { class: 'soon' }, h('h2', {}, 'After that'), list, more);
}

function more(model, actions) {
  const { normal, twice, calendar, closures, sources, savedAs, saved, goesOut, holidayNote } = model;
  const usually = normal.second
    ? `Usually ${normal.first.name} (trash and recycling) and ${normal.second.name} (trash).`
    : `Usually ${normal.first.name}, trash and recycling.`;

  const url = h('input', { type: 'text', readonly: true, value: calendar.url, 'aria-label': 'Calendar link' });
  const add = h('a', { class: 'button', href: calendar.webcal }, 'Add to calendar');
  const status = h('span', { class: 'note', role: 'status' });
  const alarm = h('select', {
    'aria-label': 'Reminder',
    onchange: () => {
      const links = actions.setAlarm(alarm.value);
      url.value = links.url;
      add.href = links.webcal;
      status.textContent = '';
    },
  }, calendar.alarms.map((a) => h('option', { value: a.value, selected: a.value === calendar.alarm }, a.value === 'off' ? 'No reminder' : `Remind me at ${a.label}`)));
  const copy = h('button', {
    type: 'button',
    class: 'link',
    onclick: async () => {
      status.textContent = await actions.copy(url) ? 'Copied.' : 'Select the link and copy it.';
    },
  }, 'Copy link');

  const refused = h('span', { class: 'note', role: 'status' });
  const attempt = (kept) => {
    refused.textContent = kept ? '' : 'This browser doesn’t allow saving.';
  };
  const name = h('input', { type: 'text', maxlength: 40, placeholder: 'Name, like Home', 'aria-label': 'Name' });
  const others = saved.filter((a) => !a.isCurrent);

  return h(
    'section',
    { class: 'more' },
    h('p', {}, usually, ' ', twice.isEligible ? 'You get two pickups a week.' : ''),
    h(
      'div',
      { class: 'tools' },
      h('details', {}, h('summary', {}, 'Reminders'), h('div', { class: 'panel' }, h('div', { class: 'row' }, alarm, add), h('div', { class: 'row' }, url, copy), status)),
      h('details', {}, h('summary', {}, savedAs ? `Saved as ${savedAs.label || 'an address'}` : 'Save'), h(
        'div',
        { class: 'panel' },
        savedAs
          ? h('div', { class: 'row' },
            !savedAs.isDefault && h('button', { type: 'button', class: 'link', onclick: () => attempt(actions.makeDefault()) }, 'Open this first'),
            h('button', { type: 'button', class: 'link', onclick: () => attempt(actions.remove()) }, `Remove ${savedAs.label || 'it'}`))
          : h('form', {
            class: 'row',
            onsubmit: (e) => {
              e.preventDefault();
              attempt(actions.save(name.value.trim()));
            },
          }, name, h('button', { type: 'submit', class: 'button' }, 'Save')),
        refused,
      )),
      others.length > 0 && h('details', {}, h('summary', {}, 'Other addresses'), h('div', { class: 'panel' }, others.map((a) => (
        h('button', { type: 'button', class: 'link', onclick: () => actions.show(a.id) }, a.label ? `${a.label}, ${a.address}` : a.address))))),
      h('details', {}, h('summary', {}, 'How we know'), h(
        'div',
        { class: 'panel small' },
        h('p', {}, `Bins go out after ${goesOut?.from ?? '5 PM'} the night before and by ${goesOut?.until ?? '7 AM'}. ${goesOut?.note ?? ''}`),
        h('p', {}, twice.isEligible ? twice.answer : twice.answer, ' ', twice.why, ' ', twice.rules.map((r) => r.text).join(' ')),
        h('p', {}, holidayNote, ' ', closures.text),
        h('ul', {}, sources.map((s) => h('li', {}, sourceLink(s)))),
      )),
    ),
  );
}

// render replaces what's in root with the schedule in model.
export function render(root, model, actions) {
  root.replaceChildren(
    h('p', { class: 'where' }, model.address),
    model.warning && h('p', { class: 'flag flag-quiet' }, model.warning),
    answer(model),
    soon(model),
    more(model, actions),
  );
}
