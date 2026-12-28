// Curb: a block of rowhouses, with what goes out at the curb.

import { h, svg } from '../lib/dom.js';
import { isOff } from '../schedule/model.js';
import { icon } from './icons.js';
import { alerts, headline, kindIcons, philly, section } from './philly.js';
import { change, kindsText, monthDay, notices, upcoming, weekday } from './words.js';

// Each house's wall and trim.
const HOUSES = [
  ['#a3432b', '#f4efe4'],
  ['#c96f4a', '#0f4d90'],
  ['#8a3324', '#f3c613'],
  ['#e3d3b4', '#a3432b'],
  ['#b5533a', '#f4efe4'],
  ['#7d3a2c', '#96c9ff'],
  ['#c2603f', '#f4efe4'],
  ['#e8dcc4', '#0f4d90'],
];

function house(i) {
  const [wall, trim] = HOUSES[(i + HOUSES.length) % HOUSES.length];
  const x = i * 150;
  const top = 96 + (Math.abs(i) % 3) * 12;
  const doorX = i % 2 ? x + 92 : x + 20;
  const windowX = i % 2 ? x + 20 : x + 74;
  return svg('g', {},
    svg('rect', { x, y: top, width: 150, height: 300 - top, fill: wall }),
    svg('rect', { x: x - 3, y: top - 12, width: 156, height: 16, fill: trim }),
    svg('path', { d: `M${x + 8} ${top + 4}h10v10h-10zM${x + 132} ${top + 4}h10v10h-10z`, fill: trim }),
    [22, 90].map((dx) => svg('g', {},
      svg('rect', { x: x + dx, y: top + 34, width: 38, height: 54, class: 'pane' }),
      svg('path', { d: `M${x + dx} ${top + 61}h38`, class: 'sash' }),
      svg('rect', { x: x + dx - 4, y: top + 88, width: 46, height: 6, fill: '#f4efe4' }))),
    svg('rect', { x: windowX, y: 206, width: 56, height: 54, class: 'pane' }),
    svg('path', { d: `M${windowX} 233h56`, class: 'sash' }),
    svg('rect', { x: windowX - 4, y: 260, width: 64, height: 6, fill: '#f4efe4' }),
    svg('rect', { x: doorX, y: 200, width: 38, height: 82, fill: trim }),
    svg('rect', { x: doorX + 7, y: 208, width: 24, height: 16, class: 'pane' }),
    svg('path', { d: `M${doorX - 6} 282h50v9h-50zM${doorX - 12} 291h62v9h-62z`, fill: '#fbf8f1' }));
}

const can = () => svg('g', {},
  svg('path', { d: 'M8 22h64l-7 78a6 6 0 0 1-6 5H21a6 6 0 0 1-6-5z', fill: '#454545' }),
  svg('path', { d: 'M26 36l3 56M40 36v56M54 36l-3 56', stroke: '#6b6b6b', 'stroke-width': 5, 'stroke-linecap': 'round', fill: 'none' }),
  svg('path', { d: 'M30 4h20a5 5 0 0 1 5 5v4H25V9a5 5 0 0 1 5-5zM6 11h68a5 5 0 0 1 5 5v6H1v-6a5 5 0 0 1 5-5z', fill: '#2b2b2b' }));

const bin = () => svg('g', {},
  svg('path', { d: 'M4 40h92l-9 60a6 6 0 0 1-6 5H19a6 6 0 0 1-6-5z', fill: '#2176d2' }),
  svg('path', { d: 'M18 40l5-22 20-4 6 26zM52 40l3-30 22 2 3 28z', fill: '#f4efe4' }),
  svg('path', { d: 'M0 32h100v11H0z', fill: '#0f4d90' }),
  svg('svg', { x: 31, y: 51, width: 38, height: 40, viewBox: '0 0 512 512', class: 'bin-mark' }, icon('recycling').firstChild));

function street({ next }) {
  const isNight = next.away !== 0;
  const isOut = next.away === 0 || next.goesOut.isTonight;
  const at = (x) => `translate(${x} ${isOut ? 262 : 236}) scale(${isOut ? 1 : 0.62})`;
  return svg('svg', { class: 'street', viewBox: '0 0 1200 400', 'aria-hidden': 'true' },
    isNight
      ? svg('path', { d: 'M707 22a26 26 0 1 0 18 36 21 21 0 0 1-18-36z', fill: '#f3c613' })
      : svg('circle', { cx: 712, cy: 44, r: 24, fill: '#f3c613' }),
    // The block runs on past the drawing on both sides, for wide screens.
    Array.from({ length: 20 }, (_, i) => house(i - 6)),
    svg('rect', { x: -900, y: 300, width: 3000, height: 46, fill: '#d9d6cf' }),
    svg('path', { d: Array.from({ length: 30 }, (_, i) => `M${i * 100 - 920} 300l-14 46`).join(''), stroke: '#bdb9b0', 'stroke-width': 2 }),
    svg('rect', { x: -900, y: 346, width: 3000, height: 10, fill: '#f4f2ed' }),
    svg('rect', { x: -900, y: 356, width: 3000, height: 44, fill: '#4a4e55' }),
    svg('g', { transform: at(next.kinds.length === 2 ? 512 : 560) }, can()),
    next.kinds.includes('recycling') && svg('g', { transform: at(isOut ? 606 : 572) }, bin()));
}

const comingUp = (p) => h('li', { class: isOff(p) ? 'is-off' : '' },
  h('span', { class: 'coming-date' }, h('strong', {}, weekday(p)), monthDay(p)),
  h('span', { class: 'coming-what' }, isOff(p) ? [icon('none'), change(p)] : [kindIcons(p.kinds), kindsText(p.kinds)]));

const draw = (model) => [
  h('div', { class: `scene ${model.next.away === 0 ? 'is-day' : 'is-dark'}` },
    h('div', { class: 'wrap' }, headline(model)), street(model)),
  h('div', { class: 'wrap' }, alerts(notices(model)),
    section('coming', 'Coming up', h('ol', { class: 'coming-list' }, upcoming(model, 6).map(comingUp)))),
];

export const curb = philly('curb', draw);
