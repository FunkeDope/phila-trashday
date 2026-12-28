// Shows an address's trash day in one of three layouts. Each shows the day,
// the bins and when to put them out; the rest is behind "More". Each follows
// a published design system, which its stylesheet in looks/ names.

import { h, sourceLink, svg } from './dom.js';

export const LAYOUTS = [
  { id: 'blue', name: 'Philly' },
  { id: 'material', name: 'Material You' },
  { id: 'apple', name: 'Apple' },
];

const upperFirst = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const weekday = (d) => d.long.split(',')[0];
// keep holds words on one line, like 7 AM.
const keep = (text) => text.replaceAll(' ', '\u00a0');
const isOff = (p) => p.state === 'canceled' || p.state === 'suspended';
const kindsText = (kinds) => (kinds.length === 2 ? 'Trash + recycling' : upperFirst(kinds[0] ?? ''));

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

// cite links a line to the City pages it comes from.
function cite(...sources) {
  const links = sources.filter((source) => source?.url).map((source, i) => [i > 0 && ', ', sourceLink(source)]);
  return links.length > 0 && h('span', { class: 'cite' }, links.length > 1 ? ' Sources: ' : ' Source: ', links);
}

// An alert's own page, as a source.
const alertSource = (alert) => alert.url && { title: alert.title || 'City alert', url: alert.url };

// notes are the short lines for anything different, shown in every layout.
// Each says where it comes from.
function notes(model) {
  const { next, missed, closures, warning } = model;
  const list = missed.map((p) => (p.alert
    ? h('li', { class: 'note-change' }, `${p.short}: ${p.alert.text}`, cite(alertSource(p.alert) || closures.source))
    : h('li', { class: 'note-change' }, `No trash day ${p.short}${p.holiday ? ` (${p.holiday})` : ''}`, cite(p.reason.source))));
  if (next?.alert) {
    list.push(h('li', { class: 'note-change' }, next.alert.text, cite(alertSource(next.alert) || closures.source)));
  } else if (next?.usual) {
    list.push(h('li', { class: 'note-change' }, `Moved from ${weekday(next.usual)}${next.holiday ? ` (${next.holiday})` : ''}`, cite(next.reason.source)));
  }
  if (!closures.isKnown) {
    list.push(h('li', {}, closures.text, cite(closures.source)));
  }
  if (warning) {
    list.push(h('li', {}, warning));
  }
  return list.length > 0 && h('ul', { class: 'notes' }, list);
}

// twiceWeekly says an address has two trash days a week, and which is which.
function twiceWeekly({ twice, normal }) {
  return twice.isEligible && h(
    'p',
    { class: 'twice' },
    h('strong', {}, 'Twice a week: '),
    `${normal.first.name}, ${normal.second.name} (trash only)`,
    cite(normal.record),
  );
}

// basis says where the trash days and the put-out times come from.
function basis({ normal, goesOut }) {
  return h(
    'p',
    { class: 'basis' },
    'Sources: ', sourceLink(normal.record), ', ', sourceLink(normal.lookup),
    goesOut && [', ', sourceLink(goesOut.source)],
  );
}

// title says what to do and when, always with the day named: "Put trash out
// tonight (Monday)". Past tomorrow it's the day, then the date. On the day
// itself it says to hurry until midnight: the truck comes at any hour, so it
// never says it's too late, and only gives the City's time while it's ahead.
export function title({ next, goesOut }) {
  const put = `Put ${next.kinds.join(' and ')} out`;
  if (next.away === 0) {
    return `Hurry! ${put}${goesOut.isPastUntil ? '' : ` by ${keep(goesOut.until)}`} today (${weekday(next)})`;
  }
  if (goesOut.isTonight) {
    return `${put} tonight (${weekday(goesOut)})`;
  }
  return goesOut.away === 1
    ? `${put} tomorrow night (${weekday(goesOut)})`
    : `${put} ${weekday(goesOut)} night (${keep(goesOut.short.split(', ')[1])})`;
}

// details are the short lines under it: the hours, then the day the City
// collects, which is only ever called the trash day.
export function details({ next, goesOut }) {
  if (next.away === 0) {
    return [goesOut.isPastUntil ? 'Pickup can come any time today' : 'Pickup today'];
  }
  return [
    keep(`${goesOut.from} – ${goesOut.until}`),
    `Trash day: ${keep(next.short)}`,
  ];
}

const detailLines = (model) => details(model).map((text) => h('p', { class: 'lede' }, text));

// The three layouts. Each returns the main answer.

function blue(model) {
  return h(
    'div',
    { class: 'l-blue' },
    h('h2', {}, title(model)),
    detailLines(model),
    twiceWeekly(model),
    !notes(model) && h('p', { class: 'on-schedule' }, 'On schedule', cite(model.closures.source)),
    h('p', { class: 'cta' }, h('a', { class: 'button cal-link', href: model.calendar.webcal }, 'Add to calendar')),
  );
}

function material(model) {
  return h(
    'div',
    { class: 'm3' },
    h('div', { class: 'm3-hero' },
      h('h2', {}, title(model)),
      detailLines(model),
      h('a', { class: 'm3-filled cal-link', href: model.calendar.webcal }, 'Add to calendar')),
    twiceWeekly(model),
  );
}

// Apple's notices go between the answer and the details, so it places them
// itself; the other layouts' stylesheets order them.
function apple(model, notices) {
  return h(
    'div',
    { class: 'ios' },
    h('div', { class: 'ios-summary' },
      h('h2', {}, title(model)),
      detailLines(model)),
    twiceWeekly(model),
    notices,
    h('div', { class: 'ios-group ios-actions' }, h('a', { class: 'cal-link', href: model.calendar.webcal }, 'Add to Calendar')),
  );
}

const DRAW = { blue, material, apple };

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

  const usually = normal.second ? `${normal.first.name}, ${normal.second.name} (trash only)` : normal.first.name;

  return h(
    'details',
    { class: 'more' },
    h('summary', {}, 'More'),
    h('div', { class: 'more-body' },
      h('div', { class: 'coming' },
        h('h2', {}, 'Next trash days'),
        h('ul', { class: 'upcoming' }, upcoming.map((p) => h('li', { class: isOff(p) ? 'off' : '' },
          h('span', {}, p.short), isOff(p) ? h('span', {}, 'No trash day') : h('span', {}, bins(p.kinds), kindsText(p.kinds)))))),
      h('p', {}, `Usual: ${usually}`),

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
      line('Trash days:', sourceLink(normal.record, 'City record')),
      line(`Holidays: no collection, and the rest of the week runs a day late. ${holidayNote}`, sourceLink(find('City holidays and closures'), 'City page')),
      twice.isEligible && line(`Twice a week: ${twice.holidayRule}`, ...[...new Set(twice.areas.map((a) => a.source))].map((s) => sourceLink(s))),
      goesOut && line(`Put out: ${goesOut.from} – ${goesOut.until}`, sourceLink(goesOut.source, 'City rules')),
      line(closures.text, sourceLink(closures.source, 'City alerts')),
      line('Check any address:', sourceLink(normal.lookup, 'City lookup'))),
  );
}

// render replaces what's in root with the schedule, in the named layout.
export function render(root, model, actions, layout) {
  const draw = DRAW[layout] ?? blue;
  // replaceChildren writes anything that isn't an element as text, so a part
  // that's left out (false, with nothing different to note) is dropped here.
  const notices = notes(model);
  const placesNotices = draw === apple && model.next;
  root.replaceChildren(...[
    h('section', { class: 'answer', 'aria-label': 'Next trash day' }, model.next ? draw(model, notices) : h('p', { class: 'none' }, 'No trash day scheduled')),
    !placesNotices && notices,
    model.next && basis(model),
    more(model, actions),
  ].filter(Boolean));
}
