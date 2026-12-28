// Tear-off: a page from a wall calendar for each night to act.

import { h } from '../lib/dom.js';
import { isOn } from '../schedule/model.js';
import { alerts, headline, kindIcons, philly, section } from './philly.js';
import { kindsText, notices, weekday } from './words.js';

// page is for the night a pickup goes out, or trash day itself once it's here.
function page(p, tag, look = '') {
  const d = p.away === 0 ? p : p.goesOut;
  return h(tag, { class: `page-off${look}` },
    h('span', { class: 'page-month' }, d.long.split(', ')[1].split(' ')[0]),
    h('span', { class: 'page-day' }, Number(d.date.slice(8))),
    h('span', { class: 'page-name' }, p.away === 0 ? weekday(d) : `${weekday(d)} night`),
    h('span', { class: 'page-kinds' }, kindIcons(p.kinds), kindsText(p.kinds)));
}

const draw = (model) => [
  h('div', { class: 'wrap tearoff' }, page(model.next, 'div', ' is-first'), h('div', {}, headline(model), alerts(notices(model)))),
  h('div', { class: 'wrap' }, section('pages', 'Next nights',
    h('ol', { class: 'pages-list' }, model.pickups.filter(isOn).slice(1, 7).map((p) => page(p, 'li'))))),
];

export const tearoff = philly('tearoff', draw);
