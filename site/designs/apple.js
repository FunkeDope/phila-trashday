// Apple, after its Human Interface Guidelines for iOS.

import { h } from '../lib/dom.js';
import { addButton } from './controls.js';
import { headline, notes, system, twiceWeekly } from './system.js';

const draw = (model, actions) => h('div', { class: 'ios' },
  h('div', { class: 'ios-summary' }, headline(model)),
  twiceWeekly(model),
  notes(model),
  h('div', { class: 'ios-group ios-actions' }, addButton(actions, '', 'Add to Calendar')));

export const apple = system(draw, { placesNotes: true });
