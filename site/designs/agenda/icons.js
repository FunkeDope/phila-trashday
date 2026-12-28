// Line icons, and the two bins. A bin's shape tells it apart as well as its
// color: a lidded can for trash, a low open tote for recycling.

import { svg } from '../../dom.js';

const LINES = {
  out: ['M4 5v14', 'M8 12h11', 'M14.5 7.5 19 12l-4.5 4.5'],
  truck: ['M2.5 6h11v10.5h-11z', 'M13.5 9.5h4l3.5 3.5v3.5h-7.5', 'M5.2 16.5a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0-3.8 0', 'M15.2 16.5a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0-3.8 0'],
  none: ['M6.5 6.5l11 11', 'M17.5 6.5l-11 11'],
  flag: ['M6 21V4', 'M6 4.5h11.5l-2.5 4 2.5 4H6'],
  alert: ['M12 4 2.8 19.5h18.4z', 'M12 10v4.5', 'M12 17v.1'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  moved: ['M4 12h15', 'M13.5 6.5 19 12l-5.5 5.5'],
  chevron: ['M7 10l5 5 5-5'],
  bookmark: ['M7 4h10v16l-5-4-5 4z'],
  external: ['M8 6h10v10', 'M18 6 6.5 17.5'],
  today: ['M12 11.9v.2'],
};

export function icon(name) {
  return svg('svg', { class: `icon icon-${name}`, viewBox: '0 0 24 24', 'aria-hidden': 'true' }, LINES[name].map((d) => svg('path', { d })));
}

const BINS = {
  trash: [
    ['bin-body', 'M9 2.5h6a1 1 0 0 1 1 1V5h4a1 1 0 0 1 1 1v1.5H3V6a1 1 0 0 1 1-1h4V3.5a1 1 0 0 1 1-1zM4.8 9h14.4l-1 11.2a1.8 1.8 0 0 1-1.8 1.6H7.6a1.8 1.8 0 0 1-1.8-1.6z'],
    ['bin-mark', 'M9.2 12l.4 6.5M12 12v6.5M14.8 12l-.4 6.5'],
  ],
  recycling: [
    ['bin-body', 'M2 5.5h20a.5.5 0 0 1 .5.5v2a.5.5 0 0 1-.5.5H2a.5.5 0 0 1-.5-.5V6a.5.5 0 0 1 .5-.5zM3 10h18l-1.6 9.6a1.8 1.8 0 0 1-1.8 1.5H6.4a1.8 1.8 0 0 1-1.8-1.5z'],
    ['bin-mark', 'M10.3 13.6 12 11.7l1.7 1.9M15 15.3l1.1 2.9h-2.8M10.7 18.2H7.9L9 15.3'],
  ],
};

export function bin(kind) {
  return svg('svg', { class: `bin bin-${kind}`, viewBox: '0 0 24 24', 'aria-hidden': 'true' }, BINS[kind].map(([name, d]) => svg('path', { class: name, d })));
}
