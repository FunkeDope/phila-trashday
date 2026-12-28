// Schedule: the City's own table, with both days for each pickup.

import { h } from '../lib/dom.js';
import { isOff } from '../schedule/model.js';
import { alerts, headline, kindIcons, philly } from './philly.js';
import { change, dayName, kindsText, monthDay, notices } from './words.js';

const MAX_ROWS = 10;

const date = (d) => [h('strong', {}, dayName(d)), ` ${monthDay(d)}`];

function putOut(p) {
  if (isOff(p)) {
    return '–';
  }
  return p.away === 0 ? [h('strong', {}, 'Hurry!'), ' Today'] : date(p.goesOut);
}

const what = (p) => (isOff(p) ? change(p) : [
  kindIcons(p.kinds),
  h('span', { class: 'schedule-what' }, kindsText(p.kinds)),
  change(p) && h('span', { class: 'schedule-change' }, change(p)),
]);

const draw = (model) => h('div', { class: 'wrap' },
  headline(model),
  // The table has the changes.
  alerts({ ...notices(model), changes: [] }),
  h('table', { class: 'schedule' },
    h('thead', {}, h('tr', {}, ['Put out', 'Trash day', 'What'].map((name) => h('th', { scope: 'col' }, name)))),
    h('tbody', {}, model.pickups.slice(0, MAX_ROWS).map((p) => (
      h('tr', { class: [isOff(p) && 'is-off', p === model.next && 'is-next'].filter(Boolean).join(' ') },
        h('td', {}, putOut(p)), h('td', {}, date(p)), h('td', {}, what(p))))))));

export const schedule = philly('schedule', draw);
