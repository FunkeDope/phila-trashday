// What the Philly designs share: the City's colors, type and icons, the answer
// and what goes around it. looks/philly.css has how each looks.

import { h, sourceLink } from '../lib/dom.js';
import { calendarParts, dayPart, savedParts, sources } from './controls.js';
import { icon } from './icons.js';
import { notices, say } from './words.js';

// headline is the answer. Each design sizes its two parts its own way.
export function headline(model) {
  const { what, when, day } = say(model);
  return h('h2', { class: 'say' },
    h('span', { class: 'say-what' }, what), ' ',
    h('span', { class: 'say-when' }, h('span', {}, when), ' ', dayPart(day)));
}

export const kindIcons = (kinds) => h('span', { class: 'kinds' }, kinds.map((kind) => icon(kind)));

// alerts are the notices, each with a link to where it comes from.
export function alerts({ changes, doubts }) {
  const items = [
    ...changes.map(({ day, text, source }) => h('li', { class: 'is-change' }, icon('warning'),
      h('span', {}, h('strong', {}, `${day}:`), ` ${text} `, source && sourceLink(source, 'Source')))),
    ...doubts.map(({ text }) => h('li', {}, icon('info'), h('span', {}, text))),
  ];
  return items.length > 0 && h('ul', { class: 'alerts' }, items);
}

export const section = (name, title, ...children) => h('section', { class: `part ${name}` }, h('h3', {}, title), children);

export const twiceTitle = ({ usual }) => `Twice-a-week pickup: ${usual.second ? 'Yes' : 'No'}`;

// usualDays says whether the address gets two pickups a week, and what each
// takes.
export function usualDays(model) {
  const { first, second } = model.usual;
  const day = ({ name, night }, what, look = '') => h('li', {},
    h('span', { class: `swatch is-pickup ${look}` }),
    h('span', {}, h('strong', {}, `${name} pickup: `), what, h('br'), `Put out ${night} night`));
  return section('usual', twiceTitle(model),
    h('ul', { class: 'usual-days' },
      day(first, 'trash + recycling'),
      second && day(second, 'trash only', 'is-trash-only')),
    sourceLink(model.record, 'Source'));
}

function remind(model, actions) {
  const { url, add, remind: when, time, copy, status } = calendarParts(model, actions);
  // Copying shows the link only if it has to be copied by hand.
  url.hidden = true;
  return section('remind', 'Remind me', h('div', { class: 'row' }, when, time, add, copy), url, status);
}

function saved(model, actions) {
  const { others, form, status } = savedParts(model, actions);
  return section('saved', 'Saved addresses', others.length > 0 && h('div', { class: 'saved-others' }, others), form, status);
}

// philly makes a design from how it draws the answer: the rest is the same in
// all of them. placesUsual is set for one that shows the usual days itself.
export function philly(id, draw, { placesUsual = false } = {}) {
  return (model, actions) => h('div', { class: `philly ${id}` },
    model.next
      ? draw(model)
      : h('div', { class: 'wrap' }, h('h2', { class: 'say' }, 'No trash pickup scheduled'), alerts(notices(model))),
    !(placesUsual && model.next) && h('div', { class: 'wrap' }, usualDays(model)),
    h('div', { class: 'tools wrap' }, remind(model, actions), saved(model, actions), sources(model)));
}
