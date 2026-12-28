// Timeline: what happens, in the order it does.

import { h } from '../lib/dom.js';
import { daysFrom, isOff, isTrashOnly } from '../schedule/model.js';
import { icon } from './icons.js';
import { alerts, headline, philly } from './philly.js';
import { change, dayName, kindsText, monthDay, notices, offReason } from './words.js';

const MAX_STEPS = 10;

function pickupStep(p) {
  return isOff(p)
    ? { kind: 'off', glyph: 'none', title: 'No trash pickup', text: offReason(p) }
    : { kind: isTrashOnly(p) ? 'pickup is-trash-only' : 'pickup', glyph: 'check', title: 'Trash day', text: change(p) || kindsText(p.kinds) };
}

// steps are what happens on a day, in order.
const steps = (d) => [
  d.away === 0 && !d.pickup && !d.goesOut && { kind: 'plain', title: 'Today', text: 'Nothing to do' },
  d.holiday && { kind: 'holiday', glyph: 'holiday', title: d.holiday, text: 'City holiday' },
  d.pickup && pickupStep(d.pickup),
  d.goesOut && { kind: 'night', glyph: 'moon', title: `Put ${d.goesOut.kinds.join(' + ')} out`, text: d.away === 0 ? 'Tonight' : 'At night' },
].filter(Boolean).map((step) => ({ ...step, d }));

function draw(model) {
  const all = daysFrom(model, model.today, 21).flatMap(steps).slice(0, MAX_STEPS);
  return h('div', { class: 'wrap' },
    headline(model),
    // The steps have the changes.
    alerts({ ...notices(model), changes: [] }),
    h('ol', { class: 'timeline' }, all.map(({ d, kind, glyph, title, text }, i) => (
      h('li', { class: `step is-${kind}` },
        // A day with several steps is only named at the first.
        h('span', { class: 'step-date' }, d !== all[i - 1]?.d && [h('strong', {}, dayName(d)), monthDay(d)]),
        h('span', { class: 'step-dot' }, glyph && icon(glyph)),
        h('span', { class: 'step-text' }, h('strong', {}, title), text && h('span', {}, text)))))));
}

export const timeline = philly('timeline', draw);
