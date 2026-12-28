// Shows an address's trash day in the layout chosen. philly.js has the City's
// ones; Material You and Apple are here, and keep the rest behind "More". Each
// follows a published design system, which its stylesheet in looks/ names.

import { h, sourceLink, svg } from './dom.js';
import {
  alertSource, calendarParts, cite, dayPart, detail, isOff, kindsText, movedFrom, noPickup, savedParts, say, sources,
} from './parts.js';
import { PHILLY } from './philly.js';

export const LAYOUTS = [
  ...PHILLY.map(({ id, name }) => ({ id, name })),
  { id: 'material', name: 'Material You' },
  { id: 'apple', name: 'Apple' },
];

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

// notes are the short lines for anything different, shown in every layout.
// Each says where it comes from.
function notes(model) {
  const { next, missed, closures, warning } = model;
  const list = missed.map((p) => (p.alert
    ? h('li', { class: 'note-change' }, `${p.short}: ${p.alert.text}`, cite(alertSource(p.alert) || closures.source))
    : h('li', { class: 'note-change' }, `${p.short}: ${noPickup(p)}`, cite(p.reason.source))));
  if (next?.alert) {
    list.push(h('li', { class: 'note-change' }, `${next.short}: ${next.alert.text}`, cite(alertSource(next.alert) || closures.source)));
  } else if (next?.usual) {
    list.push(h('li', { class: 'note-change' }, `${next.short}: ${movedFrom(next)}`, cite(next.reason.source)));
  }
  if (!closures.isKnown) {
    list.push(h('li', {}, closures.text, cite(closures.source)));
  }
  if (warning) {
    list.push(h('li', {}, warning));
  }
  return list.length > 0 && h('ul', { class: 'notes' }, list);
}

// outFor says when a usual trash day's is put out, and which day that's for.
const outFor = ({ night, name, kinds }) => `Put out ${night} night for ${name} pickup: ${kindsText(kinds).toLowerCase()}`;

// twiceWeekly says an address has two trash days a week, and which is which.
function twiceWeekly({ twice, normal }) {
  return twice.isEligible && h(
    'p',
    { class: 'twice' },
    h('strong', {}, 'Twice-a-week pickup'),
    h('span', {}, outFor(normal.first)),
    h('span', {}, outFor(normal.second)),
    cite(normal.record),
  );
}

// basis says where the trash days, and putting it out the night before, come from.
function basis({ normal, goesOut }) {
  return h(
    'p',
    { class: 'basis' },
    'Sources: ', sourceLink(normal.record), ', ', sourceLink(normal.lookup),
    goesOut && [', ', sourceLink(goesOut.source)],
  );
}

const headline = (model) => {
  const { what, when, day } = say(model);
  return h('h2', {}, `${what} ${when} `, dayPart(day));
};

const detailLine = (model) => h('p', { class: 'lede' }, detail(model));

// Each returns the main answer.

function material(model) {
  return h(
    'div',
    { class: 'm3' },
    h('div', { class: 'm3-hero' },
      headline(model),
      detailLine(model),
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
      headline(model),
      detailLine(model)),
    twiceWeekly(model),
    notices,
    h('div', { class: 'ios-group ios-actions' }, h('a', { class: 'cal-link', href: model.calendar.webcal }, 'Add to Calendar')),
  );
}

const DRAW = { material, apple };

// More: everything else, kept short.

function more(model, actions) {
  const { missed, pickups, normal } = model;
  const upcoming = pickups.filter((p) => !missed.includes(p)).slice(0, 5);

  const { url, add, alarm, copy, status: copied } = calendarParts(model, actions);
  const { others, form, status } = savedParts(model, actions);

  return h(
    'details',
    { class: 'more' },
    h('summary', {}, 'More'),
    h('div', { class: 'more-body' },
      h('div', { class: 'coming' },
        h('h2', {}, 'Next trash days'),
        h('ul', { class: 'upcoming' }, upcoming.map((p) => h('li', { class: isOff(p) ? 'off' : '' },
          h('span', {}, !isOff(p) && h('strong', {}, p.away === 0 ? 'Put out today' : `Put out ${p.goesOut.short}`), h('span', {}, `Trash day ${p.short}`)),
          isOff(p) ? h('span', {}, noPickup(p)) : h('span', {}, bins(p.kinds), kindsText(p.kinds)))))),
      !normal.second && h('p', {}, `Usual: ${outFor(normal.first)}`),

      h('h2', {}, 'Calendar'),
      h('div', { class: 'row' }, alarm, add),
      h('div', { class: 'row' }, url, copy),
      copied,

      h('h2', {}, 'Saved'),
      others,
      form,
      status,
      sources(model)),
  );
}

// render replaces what's in root with the schedule, in the named layout.
export function render(root, model, actions, layout) {
  const philly = PHILLY.find((p) => p.id === layout) ?? (DRAW[layout] ? null : PHILLY[0]);
  if (philly) {
    root.replaceChildren(philly.draw(model, actions));
    return;
  }
  const draw = DRAW[layout];
  // replaceChildren writes anything that isn't an element as text, so a part
  // that's left out (false, with nothing different to note) is dropped here.
  const notices = notes(model);
  const placesNotices = draw === apple && model.next;
  root.replaceChildren(...[
    h('section', { class: 'answer', 'aria-label': 'Next trash day' }, model.next ? draw(model, notices) : h('p', { class: 'none' }, 'No trash pickup scheduled')),
    !placesNotices && notices,
    model.next && basis(model),
    more(model, actions),
  ].filter(Boolean));
}
