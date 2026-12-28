// Material You, after Google's Material Design 3.

import { h } from '../lib/dom.js';
import { headline, system, twiceWeekly } from './system.js';

const draw = (model) => h('div', { class: 'm3' },
  h('div', { class: 'm3-hero' },
    headline(model),
    h('a', { class: 'm3-filled cal-link', href: model.calendar.webcal }, 'Add to calendar')),
  twiceWeekly(model));

export const material = system(draw);
