// A grid of days that can be tapped, for the Philly designs with a calendar.

import { h, sourceLink } from '../lib/dom.js';
import { isOff, isOn, isTrashOnly } from '../schedule/model.js';
import { change, changeSource, kindsText, offReason, weekday } from './words.js';

// about says everything about a day in a line, for screen readers.
function about(d) {
  return [
    d.holiday && `${d.holiday} (City holiday)`,
    d.pickup && (isOff(d.pickup) ? change(d.pickup) : `Trash day: ${kindsText(d.pickup.kinds).toLowerCase()}`),
    isOn(d.pickup) && change(d.pickup),
    d.goesOut && `Put ${d.goesOut.kinds.join(' and ')} out at night`,
  ].filter(Boolean).join('. ');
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
  const source = changed && changeSource(pickup);
  const lines = [
    pickup && (isOff(pickup)
      ? h('p', {}, h('strong', {}, 'No trash pickup'))
      : h('p', {}, h('strong', {}, 'Trash day: '), kindsText(pickup.kinds))),
    pickup && isOff(pickup) && offReason(pickup) && h('p', {}, offReason(pickup)),
    isOn(pickup) && changed && h('p', {}, changed),
    isOn(pickup) && h('p', {}, d.away === 0 ? 'Hurry! Pickup can come any time today' : `Put it out ${weekday(pickup.goesOut)} night`),
    goesOut && h('p', {}, h('strong', {}, `Put ${goesOut.kinds.join(' and ')} out ${d.away === 0 ? 'tonight' : 'at night'}`)),
    holiday && !(pickup && pickup.holiday === holiday) && h('p', {}, `City holiday: ${holiday}`),
    source && h('p', {}, sourceLink(source, 'Source')),
  ].filter(Boolean);
  return [h('h4', {}, d.away === 0 ? `Today, ${d.long}` : d.long), ...lines];
}

// picker is a grid of days. Those with something on them can be tapped, which
// explains the day under the grid; tapping it again puts that away. hasEvent
// says which days those are, and inside draws what's in a day.
export function picker(days, name, hasEvent, inside) {
  const panel = h('div', { class: 'day-details', hidden: true });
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
      onclick: () => pick(d),
    }, inside(d, i));
    // The number and marks only make sense in the grid, so a screen reader
    // gets the day in words instead.
    [...button.children].forEach((child) => child.setAttribute('aria-hidden', 'true'));
    button.append(h('span', { class: 'visually-hidden' }, `${d.long}: ${about(d)}`));
    buttons.set(d, button);
    return button;
  });
  return [h('ol', { class: name }, cells.map((cell) => h('li', {}, cell))),
    // What's around the details is always there, so they're read out.
    h('div', { 'aria-live': 'polite' }, panel)];
}
