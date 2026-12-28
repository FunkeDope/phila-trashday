// Tiles: a board of facts, each its own size.

import { h } from '../lib/dom.js';
import { daysFrom, isOff, isOn } from '../schedule/model.js';
import { picker } from './days.js';
import { icon } from './icons.js';
import { alerts, headline, kindIcons, philly, twiceTitle } from './philly.js';
import { dayName, monthDay, notices, weekday } from './words.js';

const dayMarks = (d) => [
  d.holiday && !d.pickup && !d.goesOut && icon('holiday'),
  isOn(d.pickup) && kindIcons(d.pickup.kinds),
  d.pickup && isOff(d.pickup) && icon('none'),
  d.goesOut && !isOn(d.pickup) && d.away >= 0 && h('span', { class: 'mark' }, 'Put out'),
];

function nextOf(model, kind) {
  const p = model.pickups.find((each) => isOn(each) && each.kinds.includes(kind));
  return p && h('div', { class: `tile tile-${kind}` }, icon(kind),
    h('h3', {}, `Next ${kind} day`),
    h('p', { class: 'tile-day' }, weekday(p)),
    h('p', {}, monthDay(p)));
}

const usualDay = ({ name, night }, what) => [
  h('p', { class: 'tile-day' }, `${name} pickup`), h('p', {}, what), h('p', {}, `Put out ${night} night`),
];

function draw(model) {
  const [holiday] = model.holidays;
  const { first, second } = model.usual;
  return h('div', { class: 'wrap tiles' },
    h('div', { class: 'tile tile-say' }, headline(model)),
    alerts(notices(model)),
    nextOf(model, 'trash'),
    nextOf(model, 'recycling'),
    h('div', { class: 'tile tile-week' }, h('h3', {}, 'Next 7 days'),
      picker(daysFrom(model, model.today, 7), 'week-days', (d) => d.pickup || d.goesOut || d.holiday, (d) => [
        h('span', { class: 'day-name' }, dayName(d)), h('span', { class: 'day-number' }, d.day), dayMarks(d),
      ])),
    holiday && h('div', { class: 'tile tile-holiday' }, icon('holiday'), h('h3', {}, 'Next holiday'),
      h('p', { class: 'tile-day' }, holiday.name), h('p', {}, holiday.short)),
    h('div', { class: 'tile tile-usual' }, h('h3', {}, twiceTitle(model)),
      usualDay(first, 'Trash + recycling'),
      second && usualDay(second, 'Trash only')));
}

export const tiles = philly('tiles', draw, { placesUsual: true });
