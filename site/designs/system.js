// What Material You and Apple share: they follow a phone's own design system,
// which each one's stylesheet in looks/ names, so they show the answer first
// and keep the rest under More.

import { h, sourceLink, svg } from '../lib/dom.js';
import { SOURCES } from '../schedule/explain.js';
import { isOff } from '../schedule/model.js';
import { calendarParts, dayPart, savedParts, sources } from './controls.js';
import { change, detail, kindsText, notices, say, upcoming } from './words.js';

function bin(kind) {
  return svg('svg', { class: `bin bin-${kind}`, viewBox: '0 0 24 24', 'aria-hidden': 'true' },
    svg('rect', { x: 9, y: 2, width: 6, height: 2.5, rx: 1 }),
    svg('rect', { x: 3, y: 4.5, width: 18, height: 3, rx: 1.2 }),
    svg('path', { d: 'M5 9h14l-1.4 12.2a1 1 0 0 1-1 .8H7.4a1 1 0 0 1-1-.8z' }));
}

const cite = (source) => source && h('span', { class: 'cite' }, ' Source: ', sourceLink(source));

// headline is the answer, with the trash day under it.
export function headline(model) {
  const { what, when, day } = say(model);
  return [h('h2', {}, `${what} ${when} `, dayPart(day)), h('p', { class: 'lede' }, detail(model))];
}

// notes are the notices, each with where it comes from.
export function notes(model) {
  const { changes, doubts } = notices(model);
  const items = [
    ...changes.map(({ day, text, source }) => h('li', { class: 'note-change' }, `${day}: ${text}`, cite(source))),
    ...doubts.map(({ text, source }) => h('li', {}, text, cite(source))),
  ];
  return items.length > 0 && h('ul', { class: 'notes' }, items);
}

const usualText = ({ first, second }) => (second ? `${first.name}, plus ${second.name} (trash only)` : first.name);

// twiceWeekly says an address has two trash days a week, and which is which.
export const twiceWeekly = ({ usual, record }) => usual.second && h('p', { class: 'twice' },
  h('strong', {}, 'Twice-a-week pickup: '), usualText(usual), cite(record));

// basis says where the trash days, and putting it out the night before, come
// from.
const basis = ({ record }) => h('p', { class: 'basis' },
  'Sources: ', sourceLink(record), ', ', sourceLink(SOURCES.lookup), ', ', sourceLink(SOURCES.rules));

// more is everything else, kept short.
function more(model, actions) {
  const { url, add, remind, time, copy, status: copied } = calendarParts(model, actions);
  const { others, form, status } = savedParts(model, actions);
  return h('details', { class: 'more' },
    h('summary', {}, 'More'),
    h('div', { class: 'more-body' },
      h('div', { class: 'coming' },
        h('h2', {}, 'Next trash days'),
        h('ul', { class: 'upcoming' }, upcoming(model, 5).map((p) => h('li', { class: isOff(p) ? 'off' : '' },
          h('span', {}, p.short),
          h('span', {}, isOff(p) ? change(p) : [h('span', { class: 'bins' }, p.kinds.map(bin)), kindsText(p.kinds)]))))),
      h('p', {}, `Usual: ${usualText(model.usual)}`),

      h('h2', {}, 'Remind me'),
      h('div', { class: 'row' }, remind, time, add),
      h('div', { class: 'row' }, url, copy),
      copied,

      h('h2', {}, 'Saved'),
      others,
      form,
      status,
      sources(model)));
}

// system makes a design from how it draws the answer. placesNotes is set for
// one that puts the notes inside it; otherwise they follow.
export function system(draw, { placesNotes = false } = {}) {
  return (model, actions) => [
    h('section', { class: 'answer', 'aria-label': 'Next trash day' },
      model.next ? draw(model, actions) : h('p', { class: 'none' }, 'No trash pickup scheduled')),
    !(placesNotes && model.next) && notes(model),
    model.next && basis(model),
    more(model, actions),
  ].filter(Boolean);
}
