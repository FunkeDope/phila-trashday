// Material You, after Google's Material Design 3.

import { h } from '../lib/dom.js';
import { addParts } from './controls.js';
import { headline, system, twiceWeekly } from './system.js';

function draw(model, actions) {
  const { add, status } = addParts(actions, 'm3-filled');
  return h('div', { class: 'm3' },
    h('div', { class: 'm3-hero' }, headline(model), add, status),
    twiceWeekly(model));
}

export const material = system(draw);
