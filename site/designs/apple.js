// Apple, after its Human Interface Guidelines for iOS.

import { h } from '../lib/dom.js';
import { addParts } from './controls.js';
import { headline, notes, system, twiceWeekly } from './system.js';

function draw(model, actions) {
  const { add, status } = addParts(actions, '', 'Add to Calendar');
  return h('div', { class: 'ios' },
    h('div', { class: 'ios-summary' }, headline(model)),
    twiceWeekly(model),
    notes(model),
    h('div', { class: 'ios-group ios-actions' }, add),
    status);
}

export const apple = system(draw, { placesNotes: true });
