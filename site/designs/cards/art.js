// Draws the bins, the street behind them and the icons. Colors come from
// style.css through the classes, so every drawing follows the panel's state
// and dark mode. Bins are drawn standing on y = 0.

import { svg } from '../../dom.js';

const g = (props, ...children) => svg('g', props, ...children);
const path = (cls, d, props) => svg('path', { class: cls, d, ...props });
const rect = (cls, x, y, width, height, rx, props) => svg('rect', { class: cls, x, y, width, height, rx, ...props });
const place = (x, y, scale, ...children) => g({ transform: `translate(${x} ${y}) scale(${scale})` }, ...children);

function trashCan() {
  return g(
    {},
    svg('ellipse', { class: 'a-shadow', cx: 4, cy: 0, rx: 52, ry: 5 }),
    path('a-can-line', 'M-49 -92h-8q-4 0 -4 4v14q0 4 4 4h10', { fill: 'none', 'stroke-width': 6 }),
    path('a-can-line', 'M49 -92h8q4 0 4 4v14q0 4 -4 4h-10', { fill: 'none', 'stroke-width': 6 }),
    path('a-can', 'M-49 -116L-39 -7Q-38 0 -31 0H31Q38 0 39 -7L49 -116Z'),
    path('a-can-shade', 'M16 -116L13 0H31Q38 0 39 -7L49 -116Z'),
    path('a-can-shine', 'M-41 -108L-33 -10H-26L-32 -108Z'),
    path('a-can-rib', 'M-18 -106L-15 -8M0 -106V-8M18 -106L15 -8', { fill: 'none', 'stroke-width': 4 }),
    path('a-can-line', 'M-14 -140v-8q0 -6 6 -6h16q6 0 6 6v8', { fill: 'none', 'stroke-width': 7 }),
    path('a-can-lid', 'M-52 -120Q-49 -141 -26 -143H26Q49 -141 52 -120Z'),
    path('a-can-shine', 'M-42 -124Q-38 -135 -22 -137H-4Q-24 -133 -29 -124Z'),
    rect('a-can-line-fill', -57, -123, 114, 12, 6),
  );
}

// arrows is the recycling sign: three arrows round a circle of radius r.
function arrows(cls, x, y, r, width) {
  const point = (deg, radius = r) => {
    const a = (deg * Math.PI) / 180;
    return `${(Math.cos(a) * radius).toFixed(2)} ${(Math.sin(a) * radius).toFixed(2)}`;
  };
  return g({ transform: `translate(${x} ${y})` }, ...[-90, 30, 150].map((from) => g(
    {},
    path(cls, `M${point(from + 12)}A${r} ${r} 0 0 1 ${point(from + 78)}`, { fill: 'none', 'stroke-width': width }),
    path(`${cls}-fill`, `M${point(from + 74, r - width * 1.15)}L${point(from + 74, r + width * 1.15)}L${point(from + 112)}Z`),
  )));
}

function recyclingBin() {
  return g(
    {},
    svg('ellipse', { class: 'a-shadow', cx: 4, cy: 0, rx: 68, ry: 5 }),
    // What's in it: a carton, a newspaper, a bottle and a can.
    path('a-card', 'M-52 -80V-122L-16 -128V-80Z'),
    path('a-card-dark', 'M-16 -128L-4 -120V-80H-16Z'),
    path('a-card-line', 'M-42 -112l16 -2.7M-42 -104l10 -1.7', { fill: 'none', 'stroke-width': 3 }),
    path('a-bottle', 'M4 -80V-112Q4 -118 8 -122Q10 -125 10 -130V-138H20V-130Q20 -125 22 -122Q26 -118 26 -112V-80Z'),
    rect('a-bottle-cap', 8.5, -143, 13, 7, 2),
    rect('a-paper', 5, -110, 20, 14, 1),
    g(
      { transform: 'rotate(14 40 -90)' },
      rect('a-tin', 30, -114, 21, 36, 3),
      rect('a-tin-band', 30, -106, 21, 13, 0),
    ),
    path('a-bin', 'M-64 -82L-55 -8Q-54 0 -46 0H46Q54 0 55 -8L64 -82Z'),
    path('a-bin-shade', 'M34 -82L29 0H46Q54 0 55 -8L64 -82Z'),
    path('a-bin-shine', 'M-55 -70L-48 -10H-42L-47 -70Z'),
    rect('a-bin-rim', -72, -90, 144, 15, 7),
    rect('a-bin-shine', -64, -87, 76, 3.5, 1.75),
    arrows('a-sign', -2, -37, 18, 6.5),
  );
}

function bag() {
  return g(
    {},
    svg('ellipse', { class: 'a-shadow', cx: 2, cy: 0, rx: 44, ry: 5 }),
    path('a-bag', 'M-10 -70Q-40 -58 -43 -28Q-45 0 -26 0H28Q45 0 42 -28Q38 -58 10 -70L18 -84Q8 -80 0 -86Q-8 -80 -18 -84Z'),
    path('a-bag-line', 'M-12 -70Q0 -65 12 -70M-22 -48Q-30 -34 -29 -18M14 -56Q24 -42 24 -26', { fill: 'none', 'stroke-width': 4 }),
  );
}

// stoop is the front of a rowhouse, with its marble steps.
function stoop() {
  const courses = Array.from({ length: 9 }, (_, i) => {
    const y = -205 + i * 22;
    const joints = [-150, -120, -90, -60, 48].map((x) => `M${x + (i % 2) * 14} ${y}v22`);
    return `M-168 ${y}H62${joints.join('')}`;
  });
  return g(
    {},
    rect('a-brick', -168, -214, 230, 214, 0),
    path('a-mortar', courses.join(''), { fill: 'none', 'stroke-width': 1.6 }),
    rect('a-marble', -174, -224, 242, 13, 2),
    rect('a-marble', -140, -178, 66, 92, 2),
    rect('a-glass', -133, -170, 52, 74, 1),
    path('a-marble-line', 'M-133 -133H-81M-107 -170V-96', { fill: 'none', 'stroke-width': 4 }),
    rect('a-marble', -146, -92, 78, 10, 2),
    rect('a-marble', -39, -192, 78, 152, 3),
    rect('a-door', -31, -184, 62, 142, 2),
    rect('a-glass', -23, -176, 46, 24, 2),
    rect('a-door-panel', -22, -142, 19, 38, 2),
    rect('a-door-panel', 3, -142, 19, 38, 2),
    rect('a-door-panel', -22, -94, 19, 38, 2),
    rect('a-door-panel', 3, -94, 19, 38, 2),
    svg('circle', { class: 'a-knob', cx: 24, cy: -99, r: 3.5 }),
    rect('a-marble', -42, -42, 84, 15, 2),
    rect('a-marble', -51, -28, 102, 15, 2),
    rect('a-marble', -60, -14, 120, 15, 2),
    path('a-marble-line', 'M-42 -28H42M-51 -14H51', { fill: 'none', 'stroke-width': 2.5 }),
  );
}

function streetLamp() {
  return g(
    {},
    path('a-glow', 'M-68 -204L-158 0H-12L-38 -204Z'),
    path('a-post', 'M0 0V-190Q0 -212 -22 -212H-34', { fill: 'none', 'stroke-width': 6 }),
    rect('a-post-fill', -8, -26, 16, 26, 2),
    path('a-post-fill', 'M-74 -204Q-72 -219 -54 -219H-34V-204Z'),
    rect('a-bulb', -70, -205, 34, 5, 2.5),
  );
}

function truck() {
  const wheel = (x) => g(
    { transform: `translate(${x} -19)` },
    svg('circle', { class: 'a-tire', r: 20 }),
    svg('circle', { class: 'a-hub', r: 8.5 }),
  );
  return g(
    {},
    svg('ellipse', { class: 'a-shadow', cx: 150, cy: 0, rx: 160, ry: 5 }),
    path('a-truck', 'M4 -24V-66L20 -112Q22 -118 29 -118H76V-24Z'),
    path('a-truck-glass', 'M17 -72L29 -106H52V-72Z'),
    rect('a-truck-line', 58, -106, 3, 78, 0),
    rect('a-post-fill', 48, -62, 9, 4, 2),
    rect('a-lamp', 2, -48, 9, 11, 2),
    path('a-truck', 'M84 -30V-136Q84 -148 96 -148H262Q300 -148 306 -112V-30Z'),
    path('a-truck-stripe', 'M84 -78H306V-60H84Z'),
    path('a-truck-line-stroke', 'M128 -148V-30M172 -148V-30M216 -148V-30M260 -148V-30', { fill: 'none', 'stroke-width': 3 }),
    rect('a-tire', 0, -32, 306, 10, 3),
    wheel(42),
    wheel(212),
    wheel(260),
  );
}

function barricade() {
  const board = (y) => {
    const stripes = [-60, -28, 4].map((x) => path('a-stripe', `M${x} ${y + 24}L${x + 16} ${y}H${x + 32}L${x + 16} ${y + 24}Z`));
    // The last one stops at the end of the board.
    stripes.push(path('a-stripe', `M36 ${y + 24}L52 ${y}H61V${y + 10}L52 ${y + 24}Z`));
    return g({}, rect('a-board', -62, y, 124, 24, 3), ...stripes, rect('a-board-edge', -62, y, 124, 24, 3, { fill: 'none', 'stroke-width': 3 }));
  };
  return g(
    {},
    svg('ellipse', { class: 'a-shadow', cx: 0, cy: 0, rx: 72, ry: 5 }),
    path('a-legs', 'M-44 -96L-56 0M-44 -96L-34 0M44 -96L34 0M44 -96L56 0', { fill: 'none', 'stroke-width': 7 }),
    board(-88),
    board(-52),
    svg('circle', { class: 'a-lamp', cx: -44, cy: -100, r: 9 }),
    svg('circle', { class: 'a-lamp', cx: 44, cy: -100, r: 9 }),
  );
}

function warningSign() {
  return g(
    {},
    svg('ellipse', { class: 'a-shadow', cx: 0, cy: 0, rx: 22, ry: 4 }),
    path('a-post', 'M0 0V-120', { fill: 'none', 'stroke-width': 7 }),
    g(
      { transform: 'translate(0 -152) rotate(45)' },
      rect('a-diamond', -36, -36, 72, 72, 8),
      rect('a-diamond-line', -30, -30, 60, 60, 5, { fill: 'none', 'stroke-width': 3.5 }),
    ),
    path('a-mark', 'M-5.5 -178H5.5L3.5 -147H-3.5Z'),
    svg('circle', { class: 'a-mark', cx: 0, cy: -135, r: 5.5 }),
  );
}

// PROPS is what else stands on the pavement in each state.
const PROPS = {
  wait: [stoop, 66],
  tonight: [streetLamp, 372],
  today: [truck, 268],
  suspended: [barricade, 326],
  possible: [warningSign, 344],
};

// scene draws the bins to put out, in a place that shows the state.
export function scene(state, kinds, label) {
  const [prop, x] = PROPS[state];
  // They stand clear of what's beside them.
  const left = state === 'wait' ? 130 : 12;
  const right = { wait: 392, tonight: 336, today: 268, suspended: 262, possible: 292 }[state];
  const both = kinds.includes('recycling');
  const middle = (left + right) / 2;
  const bins = [];
  if (kinds.includes('trash')) {
    bins.push(place(middle - (both ? 67 : 38), 196, 1, trashCan()));
  }
  if (both) {
    bins.push(place(middle + (kinds.includes('trash') ? 58 : 0), 200, 0.94, recyclingBin()));
  } else if (kinds.length > 0) {
    bins.push(place(middle + 60, 200, 0.9, bag()));
  }
  return svg(
    'svg',
    { class: 'scene', viewBox: '0 0 400 206', role: 'img', 'aria-label': label },
    place(x, 194, prop === stoop ? 0.86 : 1, prop()),
    ...bins,
  );
}

// street draws the row of houses and the pavement, as wide as the panel.
export function street() {
  const houses = [[0, 132, 'b'], [132, 146, 'a'], [278, 126, 'c'], [404, 150, 'b'], [554, 134, 'a'], [688, 142, 'c']];
  const lit = new Set(['0-0-0', '1-0-0', '3-1-1', '4-0-1', '5-0-2']);
  const tile = houses.map(([x, height, tone], i) => {
    const top = 170 - height;
    const windows = [0, 1].flatMap((floor) => [0, 1, 2].map((n) => (
      floor === 1 && n === 0
        ? rect('s-door', x + 14, 124, 22, 46, 1)
        : rect(lit.has(`${i}-${floor}-${n}`) ? 's-window s-lit' : 's-window', x + 16 + n * 39, floor === 0 ? top + 26 : 122, 18, floor === 0 ? 30 : 26, 1)
    )));
    return g({}, rect(`s-wall-${tone}`, x, top, x === 688 ? 142 : houses[i + 1][0] - x, height, 0), rect('s-cornice', x - 1, top - 3, x === 688 ? 144 : houses[i + 1][0] - x + 2, 9, 1), ...windows);
  });
  return svg(
    'svg',
    { class: 'street', 'aria-hidden': 'true', width: '100%', height: 206 },
    svg('defs', {}, svg('pattern', { id: 'cards-houses', width: 830, height: 206, patternUnits: 'userSpaceOnUse' }, ...tile)),
    svg('rect', { width: '100%', height: 171, fill: 'url(#cards-houses)' }),
    svg('rect', { class: 's-pavement', y: 170, width: '100%', height: 36 }),
  );
}

// binIcons is the small version, for lists. It's always beside words that
// say the same. isAlone leaves no room for a bin that isn't there, where
// icons don't have to line up.
export function binIcons(kinds, isAlone = false) {
  const can = g(
    {},
    path('i-can-line', 'M10 5V3.6h6V5', { fill: 'none', 'stroke-width': 2 }),
    rect('i-can', 3, 5, 20, 4, 1.6),
    path('i-can', 'M5 10.5H21L19.6 26.2Q19.4 28 17.6 28H8.4Q6.6 28 6.4 26.2Z'),
    path('i-gap', 'M10.6 14L11.2 24M15.4 14L14.8 24', { fill: 'none', 'stroke-width': 1.7 }),
  );
  const bin = g(
    {},
    rect('i-bin', 27, 11, 26, 4, 1.8),
    path('i-bin', 'M29 16.5H51L49.4 26.4Q49.1 28 47.4 28H32.6Q30.9 28 30.6 26.4Z'),
    arrows('i-sign', 40, 22, 3.1, 1.3),
  );
  const none = path('i-none', 'M5 10.5H21L19.6 26.2Q19.4 28 17.6 28H8.4Q6.6 28 6.4 26.2ZM3.5 7H22.5', { fill: 'none', 'stroke-width': 1.8, 'stroke-dasharray': '3 2.4' });
  return svg(
    'svg',
    { class: 'bins', viewBox: isAlone && !kinds.includes('recycling') ? '0 0 26 30' : '0 0 56 30', 'aria-hidden': 'true' },
    kinds.length === 0 && none,
    kinds.includes('trash') && can,
    kinds.includes('recycling') && bin,
  );
}

const ICONS = {
  chevron: 'M6 9.5l6 6 6-6',
  arrow: 'M4 12h15M13 6l6 6-6 6',
  external: 'M9 6H6.5A1.5 1.5 0 0 0 5 7.5v10A1.5 1.5 0 0 0 6.5 19h10a1.5 1.5 0 0 0 1.5-1.5V15M13 5h6v6M19 5l-8.5 8.5',
  week: 'M5 6.5h14v13H5zM5 10.5h14M8.5 4v4M15.5 4v4M9 14h2M13 14h2M9 16.7h2',
  year: 'M5 5h5.5v5.5H5zM13.5 5H19v5.5h-5.5zM5 13.5h5.5V19H5zM13.5 13.5H19V19h-5.5z',
  twice: 'M5 11a7 7 0 0 1 12-4l2 2M19 5v4h-4M19 13a7 7 0 0 1-12 4l-2-2M5 19v-4h4',
  bell: 'M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5zM10 20.5h4',
  pin: 'M12 20.5s6.5-6 6.5-11a6.5 6.5 0 0 0-13 0c0 5 6.5 11 6.5 11zM12 12a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8z',
  flag: 'M6 20.5V4.5M6 5h11.5l-2.5 4 2.5 4H6',
  source: 'M7 4h7.5L18 7.5V20H7zM14 4v4h4M9.8 12.5h5.4M9.8 16h5.4',
  alert: 'M12 4.5L21 19.5H3zM12 10v4.5M12 16.9v.2',
  check: 'M5 12.5l4.5 4.5L19 7.5',
};

export function icon(name, cls = '') {
  return svg('svg', { class: `icon ${cls}`, viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: ICONS[name] }));
}
