// The Philly designs: ten ways to lay out the same answer, in the City's
// colors, type and icons. looks/philly.css has how each looks.

import { h, sourceLink, svg } from './dom.js';
import { icon } from './icons.js';
import { addDays, addMonths, daysFrom, monthFrom, weekOf } from './model.js';
import {
  alertSource, calendarParts, isOff, keep, kindsText, savedParts, say, sources, weekday,
} from './parts.js';

const dayName = (d) => d.short.split(',')[0];
const monthDay = (d) => keep(d.short.split(', ')[1]);
const isOn = (p) => Boolean(p) && !isOff(p);

// Pieces every design uses.

// headline is the answer. Each design sizes its two parts its own way.
function headline(model) {
  const { what, when, day } = say(model);
  return h('h2', { class: 'say' },
    h('span', { class: 'say-what' }, what), ' ',
    h('span', { class: 'say-when' }, h('span', {}, when), ` (${day})`));
}

const kindIcons = (kinds) => h('span', { class: 'kinds' }, kinds.map((kind) => icon(kind)));

// change says what's different about a pickup, or nothing.
function change(p) {
  if (p.alert) {
    return p.alert.text;
  }
  if (p.state === 'canceled') {
    return p.holiday ? `No trash day (${p.holiday})` : 'No trash day';
  }
  return p.usual ? `Moved from ${weekday(p.usual)}${p.holiday ? ` (${p.holiday})` : ''}` : '';
}

// alerts are the changes up to the next pickup, and anything that couldn't be
// checked. Each links to where it comes from.
function alerts(model) {
  const { missed, next, closures, warning } = model;
  const changed = [...missed, next].filter((p) => p && change(p)).map((p) => {
    const source = p.alert ? alertSource(p.alert) || closures.source : p.reason.source;
    return h('li', { class: 'is-change' }, icon('warning'),
      h('span', {}, h('strong', {}, p.short), ` ${change(p)} `, source?.url && sourceLink(source, 'Source')));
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

// tools are the same at the foot of every design.
const tools = (model, actions) => h('div', { class: 'tools wrap' }, remind(model, actions), saved(model, actions), sources(model));

// Calendar pieces.

// about says everything about a day, for screen readers and for the day
// picked in a month.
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
    d.pickup && isOff(d.pickup) && 'is-off',
    d.goesOut && 'is-night',
    d.holiday && 'is-holiday',
  ].filter(Boolean).join(' ');
}

const dayMarks = (d) => [
  isOn(d.pickup) && kindIcons(d.pickup.kinds),
  d.pickup && isOff(d.pickup) && h('span', { class: 'mark' }, 'None'),
  d.goesOut && !isOn(d.pickup) && d.away >= 0 && h('span', { class: 'mark' }, 'Put out'),
];

function weekTitle(days, i) {
  return i < 2 ? ['This week', 'Next week'][i] : `${monthDay(days[0])} – ${monthDay(days[6])}`;
}

// weeks is one row of seven days for each week.
function weeks(model, count) {
  const [sunday] = weekOf(model.today);
  return Array.from({ length: count }, (_, i) => daysFrom(model, addDays(sunday, i * 7), 7)).map((days, i) => (
    h('section', { class: 'week' },
      h('h3', {}, weekTitle(days, i)),
      h('ol', { class: 'week-days' }, days.map((d) => (
        h('li', { class: dayClass(d), 'aria-label': `${d.long}: ${about(d).join('. ')}` },
          h('span', { class: 'day-name' }, dayName(d)),
          h('span', { class: 'day-number' }, d.day),
          dayMarks(d))))))));
}

const KEY = [['is-night', 'Put out at night'], ['is-pickup', 'Trash day'], ['is-off', 'No trash day']];
const key = () => h('ul', { class: 'key' }, KEY.map(([name, text]) => h('li', {}, h('span', { class: `swatch ${name}` }), text)));

// months is two months that can be paged, with the day picked explained under
// its own month. Two, so the end of a month still shows what's next.
function months(model) {
  const first = model.today.slice(0, 7);
  const last = (model.pickups.at(-1)?.date ?? model.today).slice(0, 7);
  let shown = first;
  let picked = model.next.date;
  const root = h('div', { class: 'months' });
  const step = (n, label, glyph, isOut) => h('button', {
    type: 'button',
    class: `month-step step-${glyph}`,
    'aria-label': label,
    disabled: isOut,
    onclick: () => {
      shown = addMonths(shown, n);
      draw(`.step-${glyph}`);
    },
  }, icon(glyph));
  const day = (d) => (d.isOutside ? h('span', {}) : h('button', {
    type: 'button',
    class: dayClass(d),
    'aria-label': `${d.long}: ${about(d).join('. ')}`,
    'aria-pressed': String(d.date === picked),
    'data-date': d.date,
    onclick: () => {
      picked = d.date;
      draw(`[data-date="${d.date}"]`);
    },
  }, h('span', { class: 'day-number' }, d.day), isOn(d.pickup) && kindIcons(d.pickup.kinds), d.holiday && icon('holiday')));
  const month = (id, steps) => {
    const { name, weeks: rows } = monthFrom(model, id);
    const chosen = rows.flat().find((d) => d.date === picked && !d.isOutside);
    return h('section', { class: 'month' },
      h('div', { class: 'month-head' }, steps[0], h('h3', { 'aria-live': 'polite' }, name), steps[1]),
      h('div', { class: 'month-days' }, rows[0].map((d) => h('span', { class: 'month-name', 'aria-hidden': 'true' }, dayName(d))), rows.flat().map(day)),
      chosen && h('p', { class: 'month-picked' }, h('strong', {}, chosen.long), h('span', {}, about(chosen).join('. '))));
  };
  const draw = (focus) => {
    const following = addMonths(shown, 1);
    root.replaceChildren(
      month(shown, [step(-1, 'Previous month', 'left', shown <= first), step(1, 'Next month', 'right', following >= last)]),
      month(following, [h('span', {}), h('span', {})]));
    if (focus) {
      root.querySelector(focus)?.focus();
    }
  };
  draw();
  return root;
}

// after is the pickups that follow the next one, the canceled ones too.
const after = (model, count) => model.pickups.filter((p) => p.date > model.next.date).slice(0, count);

// The designs.

// Week: three weeks as rows of days, with the nights to act filled in.
const week = (model) => [
  h('div', { class: 'wrap' }, headline(model), alerts(model)),
  h('div', { class: 'wrap weeks' }, weeks(model, 3), key()),
];

// Month: a calendar to tap around in.
const monthly = (model) => [
  h('div', { class: 'band' }, h('div', { class: 'wrap' }, headline(model))),
  h('div', { class: 'wrap' }, alerts(model), months(model), key()),
];

// Signal: the whole screen says it, and its color says how soon.
function urgency({ next, goesOut }) {
  if (next.away === 0) {
    return 'now';
  }
  if (goesOut.isTonight) {
    return 'tonight';
  }
  return goesOut.away === 1 ? 'soon' : 'later';
}

const signal = (model) => [
  h('div', { class: `signal is-${urgency(model)}` },
    h('div', { class: 'wrap' }, kindIcons(model.next.kinds), headline(model),
      h('p', { class: 'signal-pickup' }, model.next.away === 0 ? 'Pickup can come any time today' : `Trash day: ${model.next.long}`))),
  h('div', { class: 'wrap' }, alerts(model),
    section('then', 'After that', h('ol', { class: 'then-list' }, after(model, 3).map((p) => (
      h('li', { class: isOff(p) ? 'is-off' : '' },
        h('strong', {}, p.short), h('span', {}, isOff(p) ? change(p) : kindsText(p.kinds)))))))),
];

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
    h('div', { class: 'wrap' }, headline(model)), street(model)),
  h('div', { class: 'wrap' }, alerts(model),
    section('coming', 'Coming up', h('ol', { class: 'coming-list' }, after(model, 6).map((p) => (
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
      ? { d, kind: 'off', glyph: 'none', title: 'No trash day', text: d.pickup.alert?.text ?? d.pickup.holiday }
      : { d, kind: 'pickup', glyph: 'check', title: 'Trash day', text: change(d.pickup) || kindsText(d.pickup.kinds) }),
    d.goesOut && { d, kind: 'night', glyph: 'moon', title: `Put ${d.goesOut.kinds.join(' + ')} out`, text: d.away === 0 ? 'Tonight' : 'At night' },
  ].filter(Boolean)).slice(0, 10);
  return [
    h('div', { class: 'wrap' }, headline(model), !model.closures.isKnown || model.warning ? alerts({ ...model, missed: [], next: null }) : false,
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
    h('div', { class: 'tile tile-say' }, headline(model)),
    alerts(model),
    tile('trash'), tile('recycling'),
    h('div', { class: 'tile tile-week' }, h('h3', {}, 'Next 7 days'),
      h('ol', { class: 'week-days' }, days.map((d) => (
        h('li', { class: dayClass(d), 'aria-label': `${d.long}: ${about(d).join('. ')}` },
          h('span', { class: 'day-name' }, dayName(d)), h('span', { class: 'day-number' }, d.day), dayMarks(d)))))),
    holiday && h('div', { class: 'tile tile-holiday' }, icon('holiday'), h('h3', {}, 'Next holiday'),
      h('p', { class: 'tile-day' }, holiday.name), h('p', {}, holiday.short)),
    h('div', { class: 'tile tile-usual' }, h('h3', {}, 'Usual days'),
      h('p', { class: 'tile-day' }, model.normal.first.name), h('p', {}, 'Trash + recycling'),
      model.normal.second && [h('p', { class: 'tile-day' }, model.normal.second.name), h('p', {}, 'Trash only')]));
}

// Split: trash on one side and recycling on the other.
function split(model) {
  const side = (kind) => {
    const list = model.pickups.filter((p) => p.kinds.includes(kind) && !isOff(p)).slice(0, 5);
    const [first, ...rest] = list;
    return h('section', { class: `side side-${kind}` }, icon(kind),
      h('h3', {}, kind === 'trash' ? 'Trash' : 'Recycling'),
      first && [
        h('p', { class: 'side-label' }, first.away === 0 ? 'Hurry!' : 'Put out'),
        h('p', { class: 'side-day' }, first.away === 0 ? 'Today' : weekday(first.goesOut)),
        h('p', { class: 'side-when' }, first.away === 0 ? weekday(first) : `${monthDay(first.goesOut)}, at night`),
        h('p', { class: 'side-label' }, 'Then'),
        h('ol', {}, rest.map((p) => h('li', {}, h('strong', {}, dayName(p.goesOut)), ` ${monthDay(p.goesOut)}`)))]);
  };
  return [
    h('div', { class: 'wrap' }, headline(model), alerts(model)),
    h('div', { class: 'sides' }, side('trash'), side('recycling')),
  ];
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
    h('div', { class: 'wrap tearoff' }, page(model.next, true), h('div', {}, headline(model), alerts(model))),
    h('div', { class: 'wrap' }, section('pages', 'Next nights', h('ol', { class: 'pages-list' }, after(model, 12).filter(isOn).slice(0, 6).map((p) => page(p))))),
  ];
}

// Schedule: the City's own table, with both days for each pickup.
function schedule(model) {
  const rows = [...model.missed, model.next, ...after(model, 9 - model.missed.length)];
  return h('div', { class: 'wrap' }, headline(model), alerts({ ...model, missed: [], next: null }),
    h('table', { class: 'schedule' },
      h('thead', {}, h('tr', {}, ['Put out', 'Trash day', 'What'].map((name) => h('th', { scope: 'col' }, name)))),
      h('tbody', {}, rows.map((p) => h('tr', { class: [isOff(p) && 'is-off', p === model.next && 'is-next'].filter(Boolean).join(' ') },
        h('td', {}, isOff(p) ? '–' : p.away === 0 ? [h('strong', {}, 'Hurry!'), ' Today'] : [h('strong', {}, dayName(p.goesOut)), ` ${monthDay(p.goesOut)}`]),
        h('td', {}, h('strong', {}, dayName(p)), ` ${monthDay(p)}`),
        h('td', {}, isOff(p) ? change(p) : [kindIcons(p.kinds), h('span', { class: 'schedule-what' }, kindsText(p.kinds)), change(p) && h('span', { class: 'schedule-change' }, change(p))]))))));
}

// Tabs: one thing at a time.
function tabs(model, actions) {
  const { next } = model;
  const views = [
    ['Next', h('div', { class: 'tab-next' }, headline(model), alerts(model),
      h('ol', { class: 'tab-list' }, [next, ...after(model, 3)].map((p) => (
        h('li', { class: isOff(p) ? 'is-off' : '' }, h('span', { class: 'date-box' }, h('span', {}, dayName(p)), h('strong', {}, Number(p.date.slice(8)))),
          h('span', {}, h('strong', {}, isOff(p) ? 'No trash day' : kindsText(p.kinds)), h('span', {}, isOff(p) ? p.alert?.text ?? p.holiday : p.away === 0 ? 'Hurry!' : `Put out ${weekday(p.goesOut)} night`)))))))],
    ['Week', h('div', { class: 'weeks' }, weeks(model, 4), key())],
    ['Month', h('div', {}, months(model), key())],
    ['Remind me', h('div', { class: 'tools' }, remind(model, actions), saved(model, actions), sources(model))],
  ];
  const panels = views.map(([name, view], i) => h('div', { class: 'panel wrap', role: 'tabpanel', id: `panel-${i}`, 'aria-label': name, hidden: i > 0 }, view));
  const show = (i, focus) => {
    buttons.forEach((b, j) => {
      b.setAttribute('aria-selected', String(j === i));
      b.tabIndex = j === i ? 0 : -1;
    });
    panels.forEach((panel, j) => {
      panel.hidden = j !== i;
    });
    if (focus) {
      buttons[i].focus();
    }
  };
  const buttons = views.map(([name], i) => h('button', {
    type: 'button',
    role: 'tab',
    'aria-controls': `panel-${i}`,
    onclick: () => show(i),
    onkeydown: (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (step) {
        show((i + step + views.length) % views.length, true);
      }
    },
  }, name));
  show(0);
  return [h('div', { class: 'tabs', role: 'tablist' }, buttons), panels];
}

// PHILLY lists the designs, in the order they're flipped through.
export const PHILLY = [
  ['week', 'Week', week],
  ['month', 'Month', monthly],
  ['signal', 'Signal', signal],
  ['curb', 'Curb', curb],
  ['timeline', 'Timeline', timeline],
  ['tiles', 'Tiles', tiles],
  ['split', 'Split', split],
  ['tearoff', 'Tear-off', tearoff],
  ['schedule', 'Schedule', schedule],
  ['tabs', 'Tabs', tabs],
].map(([id, name, draw]) => ({
  id: `philly-${id}`,
  name,
  draw: (model, actions) => h('div', { class: `philly ${id}` },
    model.next
      ? draw(model, actions)
      : h('div', { class: 'wrap' }, h('h2', { class: 'say' }, 'No trash day scheduled'), alerts(model)),
    (id !== 'tabs' || !model.next) && tools(model, actions)),
}));
