// The default design: the answer, the next trash days and a calendar.

import { h } from '../lib/dom.js';
import { daysFrom, isOff, isTrashOnly, sundayOf } from '../schedule/model.js';
import { picker } from './days.js';
import { alerts, headline, philly, section, usualDays } from './philly.js';
import { change, dayName, detail, kindsText, monthDay, notices, upcoming } from './words.js';

function calendar(model) {
  const key = [
    ['is-pickup', 'Trash + recycling'],
    model.usual.second && ['is-pickup is-trash-only', 'Trash only'],
    ['is-off', 'No trash pickup'],
    ['is-holiday', 'City holiday'],
    ['is-today', 'Today'],
  ].filter(Boolean);
  const days = daysFrom(model, sundayOf(model.today), 35);
  return section('calendar', 'Calendar',
    h('div', { class: 'calendar-names', 'aria-hidden': 'true' }, days.slice(0, 7).map((d) => h('span', {}, dayName(d)))),
    picker(days, 'calendar-days', (d) => d.pickup || d.holiday, (d, i) => [
      // The month is named where one starts.
      h('span', { class: 'calendar-month' }, (i === 0 || d.day === 1) && monthDay(d).slice(0, 3)),
      h('span', { class: 'day-number' }, d.day),
    ]),
    h('ul', { class: 'key' }, key.map(([name, text]) => h('li', {}, h('span', { class: `swatch ${name}` }), text))));
}

// The alerts already say what changed about the next one.
const trashDay = (p, isNext) => h('li', {},
  h('strong', {}, p.short),
  h('span', { class: `swatch ${isOff(p) ? 'is-off' : 'is-pickup'}${isTrashOnly(p) ? ' is-trash-only' : ''}` }),
  h('span', {}, isOff(p)
    ? change(p)
    : [kindsText(p.kinds), !isNext && change(p) && h('span', { class: 'standard-change' }, change(p))]));

const draw = (model) => h('div', { class: 'wrap' },
  headline(model),
  h('p', { class: 'standard-detail' }, detail(model)),
  alerts(notices(model)),
  usualDays(model),
  section('coming', 'Next trash days',
    h('ol', { class: 'standard-list' }, upcoming(model, 6).map((p) => trashDay(p, p === model.next)))),
  calendar(model));

export const standard = philly('standard', draw, { placesUsual: true });
