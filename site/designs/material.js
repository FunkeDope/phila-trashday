// Material You, after Google's Material Design 3.

import { h } from '../lib/dom.js';
import { addButton } from './controls.js';
import { headline, system, twiceWeekly } from './system.js';

const draw = (model, actions) => h('div', { class: 'm3' },
  h('div', { class: 'm3-hero' }, headline(model), addButton(actions, 'm3-filled')),
  twiceWeekly(model));

export const material = system(draw);
