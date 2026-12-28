// The Philly designs: the default, and five other ways to lay out the same
// answer, in the City's colors, type and icons. looks/philly.css has how each
// looks.

import { h, sourceLink, svg } from './dom.js';
import { icon } from './icons.js';
import { daysFrom, weekOf } from './model.js';
import {
  alertSource, calendarParts, dayPart, detail, isOff, keep, kindsText, movedFrom, noPickup, savedParts, say, sources, weekday,
} from './parts.js';

const dayName = (d) => d.short.split(',')[0];
const monthDay = (d) => keep(d.short.split(', ')[1]);
const isOn = (p) => Boolean(p) && !isOff(p);

// Pieces every design uses.

// headline is the answer. Each design sizes its two parts its own way.
function headline(model, casing = (text) => text) {
  const { what, when, day } = say(model);
  return h('h2', { class: 'say' },
    h('span', { class: 'say-what' }, casing(what)), ' ',
    h('span', { class: 'say-when' }, h('span', {}, casing(when)), ' ', dayPart(casing(day))));
}

// hero is the headline as two big lines, in title case.
const titleCase = (text) => text.replace(/\b(?!(?:and|in)\b)[a-z]/g, (letter) => letter.toUpperCase());
const hero = (model) => headline(model, titleCase);

const kindIcons = (kinds) => h('span', { class: 'kinds' }, kinds.map((kind) => icon(kind)));

// change says what's different about a pickup, or nothing.
function change(p) {
  if (p.alert) {
    return p.alert.text;
  }
  if (p.state === 'canceled') {
    return noPickup(p);
  }
  return p.usual ? movedFrom(p) : '';
}

// offReason is why there's no pickup.
const offReason = (p) => p.alert?.text ?? (p.holiday && `Holiday week: ${p.holiday}`);

// alerts are the changes up to the next pickup, and anything that couldn't be
// checked. Each links to where it comes from.
function alerts(model) {
  const { missed, next, closures, warning } = model;
  const changed = [...missed, next].filter((p) => p && change(p)).map((p) => {
    const source = p.alert ? alertSource(p.alert) || closures.source : p.reason.source;
    return h('li', { class: 'is-change' }, icon('warning'),
      h('span', {}, h('strong', {}, `${p.short}:`), ` ${change(p)} `, source?.url && sourceLink(source, 'Source')));
  });
  const unsure = [!closures.isKnown && closures.text, warning].filter(Boolean).map((text) => (
    h('li', {}, icon('info'), h('span', {}, text))));
  return changed.length + unsure.length > 0 && h('ul', { class: 'alerts' }, changed, unsure);
}

const section = (name, title, ...children) => h('section', { class: `part ${name}` }, title && h('h3', {}, title), children);

function remind(model, actions) {
  const { url, add, alarm, copy, status } = calendarParts(model, actions);
  url.hidden = true;
  copy.addEventListener('click', () => {
    // The link is only shown to be copied by hand, if the browser won't.
    setTimeout(() => {
      url.hidden = !status.textContent.startsWith('Select');
    }, 100);
  });
  return section('remind', 'Remind me', h('div', { class: 'row' }, alarm, add, copy), url, status);
}

function saved(model, actions) {
  const { others, form, status } = savedParts(model, actions);
  return section('saved', 'Saved addresses', others.length > 0 && h('div', { class: 'saved-others' }, others), form, status);
}

// isTrashOnly is a second pickup of the week, which doesn't take recycling.
const isTrashOnly = (p) => isOn(p) && !p.kinds.includes('recycling');

// usual says whether the address gets two pickups a week, and what each takes.
function usual({ normal, twice }) {
  const day = ({ name, night }, what, look) => h('li', {}, h('span', { class: `swatch is-pickup ${look}` }), h('span', {}, h('strong', {}, `${name} pickup: `), what, h('br'), `Put out ${night} night`));
  return section('usual', `Twice-a-week pickup: ${twice.isEligible ? 'Yes' : 'No'}`,
    h('ul', { class: 'usual-days' },
      day(normal.first, 'trash + recycling', ''),
      normal.second && day(normal.second, 'trash only', 'is-trash-only')),
    sourceLink(normal.record, 'Source'));
}

// tools are the same at the foot of every design.
const tools = (model, actions) => h('div', { class: 'tools wrap' }, remind(model, actions), saved(model, actions), sources(model));

// Calendar pieces.

// about says everything about a day in a line, for screen readers.
function about(d) {
  const lines = [
    d.holiday && `${d.holiday} (City holiday)`,
    d.pickup && (isOff(d.pickup) ? change(d.pickup) : `Trash day: ${kindsText(d.pickup.kinds).toLowerCase()}`),
    isOn(d.pickup) && change(d.pickup),
    d.goesOut && `Put ${d.goesOut.kinds.join(' and ')} out at night`,
  ].filter(Boolean);
  return lines.length > 0 ? lines : ['Nothing to do'];
}

function dayClass(d) {
  return [
    'day',
    d.away === 0 && 'is-today',
    d.away < 0 && 'is-past',
    isOn(d.pickup) && 'is-pickup',
    isTrashOnly(d.pickup) && 'is-trash-only',
    d.pickup && isOff(d.pickup) && 'is-off',
    d.goesOut && 'is-night',
    d.holiday && 'is-holiday',
  ].filter(Boolean).join(' ');
}

// details is a day that was tapped: what's collected, or why nothing is, and
// what to put out that night.
function details(d) {
  const { pickup, goesOut, holiday } = d;
  const changed = pickup && change(pickup);
  const source = changed && (pickup.alert ? alertSource(pickup.alert) : pickup.reason.source);
  const lines = [
    pickup && (isOff(pickup)
      ? h('p', {}, h('strong', {}, 'No trash pickup'))
      : h('p', {}, h('strong', {}, 'Trash day: '), kindsText(pickup.kinds))),
    pickup && isOff(pickup) && offReason(pickup) && h('p', {}, offReason(pickup)),
    isOn(pickup) && changed && h('p', {}, changed),
    isOn(pickup) && h('p', {}, d.away === 0 ? 'Hurry! Pickup can come any time today' : `Put it out ${weekday(pickup.goesOut)} night`),
    goesOut && h('p', {}, h('strong', {}, `Put ${goesOut.kinds.join(' and ')} out ${d.away === 0 ? 'tonight' : 'at night'}`)),
    holiday && !(pickup && pickup.holiday === holiday) && h('p', {}, `City holiday: ${holiday}`),
    source?.url && h('p', {}, sourceLink(source, 'Source')),
  ].filter(Boolean);
  return [h('h4', {}, d.away === 0 ? `Today, ${d.long}` : d.long), ...lines];
}

// picker is a grid of days. Those with something on them can be tapped, which
// explains the day under the grid; tapping it again puts that away. hasEvent
// says which days those are, and inside draws what's in a day.
function picker(days, name, hasEvent, inside) {
  const panel = h('div', { class: 'day-details', 'aria-live': 'polite', hidden: true });
  const buttons = new Map();
  const pick = (d) => {
    const isOpen = buttons.get(d).getAttribute('aria-pressed') === 'true';
    buttons.forEach((button, day) => button.setAttribute('aria-pressed', String(day === d && !isOpen)));
    panel.hidden = isOpen;
    panel.replaceChildren(...(isOpen ? [] : details(d)));
  };
  const cells = days.map((d, i) => {
    if (!hasEvent(d)) {
      return h('span', { class: dayClass(d) }, inside(d, i));
    }
    const button = h('button', {
      type: 'button',
      class: dayClass(d),
      'aria-pressed': 'false',
      'aria-label': `${d.long}: ${about(d).join('. ')}`,
      onclick: () => pick(d),
    }, inside(d, i));
    buttons.set(d, button);
    return button;
  });
  return [h('ol', { class: name }, cells.map((cell) => h('li', {}, cell))), panel];
}

const dayMarks = (d) => [
  d.holiday && !d.pickup && !d.goesOut && icon('holiday'),
  isOn(d.pickup) && kindIcons(d.pickup.kinds),
  d.pickup && isOff(d.pickup) && icon('none'),
  d.goesOut && !isOn(d.pickup) && d.away >= 0 && h('span', { class: 'mark' }, 'Put out'),
];

// after is the pickups that follow the next one, the canceled ones too.
const after = (model, count) => model.pickups.filter((p) => p.date > model.next.date).slice(0, count);

// The designs.

// Default: the answer, the next trash days and a calendar.
function calendar(model) {
  const key = [
    ['is-pickup', 'Trash + recycling'],
    model.twice.isEligible && ['is-pickup is-trash-only', 'Trash only'],
    ['is-off', 'No trash pickup'],
    ['is-holiday', 'City holiday'],
    ['is-today', 'Today'],
  ].filter(Boolean);
  const [sunday] = weekOf(model.today);
  const days = daysFrom(model, sunday, 35);
  return section('calendar', 'Calendar',
    h('div', { class: 'calendar-names', 'aria-hidden': 'true' }, days.slice(0, 7).map((d) => h('span', {}, dayName(d)))),
    picker(days, 'calendar-days', (d) => d.pickup || d.holiday, (d, i) => [
      // The month is named where one starts.
      h('span', { class: 'calendar-month' }, (i === 0 || d.day === 1) && monthDay(d).slice(0, 3)),
      h('span', { class: 'day-number' }, d.day),
    ]),
    h('ul', { class: 'key' }, key.map(([name, text]) => h('li', {}, h('span', { class: `swatch ${name}` }), text))));
}

const standard = (model) => h('div', { class: 'wrap' },
  headline(model),
  h('p', { class: 'standard-detail' }, detail(model)),
  alerts(model),
  usual(model),
  // The alerts already say what changed about the next one.
  section('coming', 'Next trash days', h('ol', { class: 'standard-list' }, [model.next, ...after(model, 5)].map((p) => (
    h('li', {}, h('strong', {}, p.short),
      h('span', { class: `swatch ${isOff(p) ? 'is-off' : 'is-pickup'}${isTrashOnly(p) ? ' is-trash-only' : ''}` }),
      h('span', {}, isOff(p) ? change(p) : [
        kindsText(p.kinds), p !== model.next && change(p) && h('span', { class: 'standard-change' }, change(p)),
      ])))))),
  calendar(model));

// Curb: a block of rowhouses, with what goes out at the curb.
const HOUSES = [['#a3432b', '#f4efe4'], ['#c96f4a', '#0f4d90'], ['#8a3324', '#f3c613'], ['#e3d3b4', '#a3432b'], ['#b5533a', '#f4efe4'], ['#7d3a2c', '#96c9ff'], ['#c2603f', '#f4efe4'], ['#e8dcc4', '#0f4d90']];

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

const CAN = () => svg('g', {},
  svg('path', { d: 'M8 22h64l-7 78a6 6 0 0 1-6 5H21a6 6 0 0 1-6-5z', fill: '#454545' }),
  svg('path', { d: 'M26 36l3 56M40 36v56M54 36l-3 56', stroke: '#6b6b6b', 'stroke-width': 5, 'stroke-linecap': 'round', fill: 'none' }),
  svg('path', { d: 'M30 4h20a5 5 0 0 1 5 5v4H25V9a5 5 0 0 1 5-5zM6 11h68a5 5 0 0 1 5 5v6H1v-6a5 5 0 0 1 5-5z', fill: '#2b2b2b' }));

const BIN = () => svg('g', {},
  svg('path', { d: 'M4 40h92l-9 60a6 6 0 0 1-6 5H19a6 6 0 0 1-6-5z', fill: '#2176d2' }),
  svg('path', { d: 'M18 40l5-22 20-4 6 26zM52 40l3-30 22 2 3 28z', fill: '#f4efe4' }),
  svg('path', { d: 'M0 32h100v11H0z', fill: '#0f4d90' }),
  svg('svg', { x: 31, y: 51, width: 38, height: 40, viewBox: '0 0 512 512', class: 'bin-mark' }, icon('recycling').firstChild));

function street({ next, goesOut }) {
  const isNight = next.away !== 0;
  const isOut = next.away === 0 || goesOut.isTonight;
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
    svg('g', { transform: at(next.kinds.length === 2 ? 512 : 560) }, CAN()),
    next.kinds.includes('recycling') && svg('g', { transform: at(isOut ? 606 : 572) }, BIN()));
}

const curb = (model) => [
  h('div', { class: `scene ${model.next.away === 0 ? 'is-day' : 'is-dark'}` },
    h('div', { class: 'wrap' }, hero(model)), street(model)),
  h('div', { class: 'wrap' }, alerts(model),
    section('coming', 'Coming up', h('ol', { class: 'coming-list' }, [model.next, ...after(model, 5)].map((p) => (
      h('li', { class: isOff(p) ? 'is-off' : '' },
        h('span', { class: 'coming-date' }, h('strong', {}, weekday(p)), monthDay(p)),
        isOff(p)
          ? h('span', { class: 'coming-what' }, icon('none'), change(p))
          : h('span', { class: 'coming-what' }, kindIcons(p.kinds), kindsText(p.kinds)))))))),
];

// Timeline: what happens, in the order it does.
function timeline(model) {
  const steps = daysFrom(model, model.today, 21).flatMap((d) => [
    d.away === 0 && !d.pickup && !d.goesOut && { d, kind: 'plain', title: 'Today', text: 'Nothing to do' },
    d.holiday && { d, kind: 'holiday', glyph: 'holiday', title: d.holiday, text: 'City holiday' },
    d.pickup && (isOff(d.pickup)
      ? { d, kind: 'off', glyph: 'none', title: 'No trash pickup', text: offReason(d.pickup) }
      : { d, kind: isTrashOnly(d.pickup) ? 'pickup is-trash-only' : 'pickup', glyph: 'check', title: 'Trash day', text: change(d.pickup) || kindsText(d.pickup.kinds) }),
    d.goesOut && { d, kind: 'night', glyph: 'moon', title: `Put ${d.goesOut.kinds.join(' + ')} out`, text: d.away === 0 ? 'Tonight' : 'At night' },
  ].filter(Boolean)).slice(0, 10);
  return [
    h('div', { class: 'wrap' }, hero(model), !model.closures.isKnown || model.warning ? alerts({ ...model, missed: [], next: null }) : false,
      h('ol', { class: 'timeline' }, steps.map((s, i) => (
        h('li', { class: `step is-${s.kind}` },
          h('span', { class: 'step-date' }, s.d.date !== steps[i - 1]?.d.date && [h('strong', {}, dayName(s.d)), monthDay(s.d)]),
          h('span', { class: 'step-dot' }, s.glyph && icon(s.glyph)),
          h('span', { class: 'step-text' }, h('strong', {}, s.title), s.text && h('span', {}, s.text))))))),
  ];
}

// Tiles: a board of facts, each its own size.
function tiles(model) {
  const nextOf = (kind) => model.pickups.find((p) => p.kinds.includes(kind) && !isOff(p));
  const tile = (kind) => {
    const p = nextOf(kind);
    return p && h('div', { class: `tile tile-${kind}` }, icon(kind),
      h('h3', {}, `Next ${kind} day`),
      h('p', { class: 'tile-day' }, weekday(p)), h('p', {}, monthDay(p)));
  };
  const holiday = model.holidays[0];
  const days = daysFrom(model, model.today, 7);
  return h('div', { class: 'wrap tiles' },
    h('div', { class: 'tile tile-say' }, hero(model)),
    alerts(model),
    tile('trash'), tile('recycling'),
    h('div', { class: 'tile tile-week' }, h('h3', {}, 'Next 7 days'),
      picker(days, 'week-days', (d) => d.pickup || d.goesOut || d.holiday, (d) => [
        h('span', { class: 'day-name' }, dayName(d)), h('span', { class: 'day-number' }, d.day), dayMarks(d),
      ])),
    holiday && h('div', { class: 'tile tile-holiday' }, icon('holiday'), h('h3', {}, 'Next holiday'),
      h('p', { class: 'tile-day' }, holiday.name), h('p', {}, holiday.short)),
    h('div', { class: 'tile tile-usual' }, h('h3', {}, `Twice-a-week pickup: ${model.twice.isEligible ? 'Yes' : 'No'}`),
      h('p', { class: 'tile-day' }, `${model.normal.first.name} pickup`), h('p', {}, 'Trash + recycling'), h('p', {}, `Put out ${model.normal.first.night} night`),
      model.normal.second && [h('p', { class: 'tile-day' }, `${model.normal.second.name} pickup`), h('p', {}, 'Trash only'), h('p', {}, `Put out ${model.normal.second.night} night`)]));
}

// Tear-off: a page from a wall calendar for each night to act.
function tearoff(model) {
  const page = (p, isFirst) => {
    const d = p.away === 0 ? p : p.goesOut;
    return h(isFirst ? 'div' : 'li', { class: `page-off${isFirst ? ' is-first' : ''}` },
      h('span', { class: 'page-month' }, d.long.split(', ')[1].split(' ')[0]),
      h('span', { class: 'page-day' }, Number(d.date.slice(8))),
      h('span', { class: 'page-name' }, p.away === 0 ? weekday(d) : `${weekday(d)} night`),
      h('span', { class: 'page-kinds' }, kindIcons(p.kinds), kindsText(p.kinds)));
  };
  return [
    h('div', { class: 'wrap tearoff' }, page(model.next, true), h('div', {}, hero(model), alerts(model))),
    h('div', { class: 'wrap' }, section('pages', 'Next nights', h('ol', { class: 'pages-list' }, after(model, 12).filter(isOn).slice(0, 6).map((p) => page(p))))),
  ];
}

// Schedule: the City's own table, with both days for each pickup.
function schedule(model) {
  const rows = [...model.missed, model.next, ...after(model, 9 - model.missed.length)];
  return h('div', { class: 'wrap' }, hero(model), alerts({ ...model, missed: [], next: null }),
    h('table', { class: 'schedule' },
      h('thead', {}, h('tr', {}, ['Put out', 'Trash day', 'What'].map((name) => h('th', { scope: 'col' }, name)))),
      h('tbody', {}, rows.map((p) => h('tr', { class: [isOff(p) && 'is-off', p === model.next && 'is-next'].filter(Boolean).join(' ') },
        h('td', {}, isOff(p) ? '–' : p.away === 0 ? [h('strong', {}, 'Hurry!'), ' Today'] : [h('strong', {}, dayName(p.goesOut)), ` ${monthDay(p.goesOut)}`]),
        h('td', {}, h('strong', {}, dayName(p)), ` ${monthDay(p)}`),
        h('td', {}, isOff(p) ? change(p) : [kindIcons(p.kinds), h('span', { class: 'schedule-what' }, kindsText(p.kinds)), change(p) && h('span', { class: 'schedule-change' }, change(p))]))))));
}

// PHILLY lists the designs, the default first.
export const PHILLY = [
  ['standard', 'Default', standard],
  ['curb', 'Curb', curb],
  ['timeline', 'Timeline', timeline],
  ['tiles', 'Tiles', tiles],
  ['tearoff', 'Tear-off', tearoff],
  ['schedule', 'Schedule', schedule],
].map(([id, name, draw]) => ({
  id,
  name,
  draw: (model, actions) => h('div', { class: `philly ${id}` },
    model.next
      ? draw(model)
      : h('div', { class: 'wrap' }, h('h2', { class: 'say' }, 'No trash pickup scheduled'), alerts(model)),
    // The default and Tiles say it higher up.
    !['standard', 'tiles'].includes(id) && h('div', { class: 'wrap' }, usual(model)),
    tools(model, actions)),
}));
