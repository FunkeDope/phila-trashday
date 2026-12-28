// The parts more than one design shows that aren't about a day: the controls
// for the calendar and the saved addresses, and the sources. Each design
// places them itself.

import { h, sourceLink } from '../lib/dom.js';
import { SOURCES } from '../schedule/explain.js';

// dayPart is the end of the answer, which moves to the next line whole if it
// doesn't fit.
export const dayPart = (day) => h('span', { class: 'say-day' }, `(${day})`);

// calendarParts are the controls for subscribing: when to be reminded, the
// link to add, and the address to copy.
export function calendarParts({ calendar }, actions) {
  const url = h('input', { type: 'text', readonly: true, value: calendar.url, 'aria-label': 'Calendar link' });
  const add = h('a', { class: 'button cal-link', href: calendar.webcal }, 'Add to calendar');
  const status = h('p', { class: 'status', role: 'status' });
  const alarm = h('select', {
    'aria-label': 'Reminder',
    onchange: () => {
      const links = actions.setAlarm(alarm.value);
      url.value = links.url;
      // The design may link to the calendar elsewhere too.
      document.querySelectorAll('a.cal-link').forEach((a) => {
        a.href = links.webcal;
      });
    },
  }, calendar.alarms.map((a) => h('option', { value: a.value, selected: a.value === calendar.alarm }, a.label)));
  const copy = h('button', {
    type: 'button',
    class: 'button',
    onclick: async () => {
      status.textContent = await actions.copy(url) ? 'Copied.' : 'Select the link and copy it.';
    },
  }, 'Copy link');
  return { url, add, alarm, copy, status };
}

// savedName is a saved address with the name it was given.
export const savedName = (a) => (a.label ? `${a.label}: ${a.address}` : a.address);

// savedParts are the other saved addresses, and the controls to save or
// remove this one.
export function savedParts({ saved }, actions) {
  const status = h('p', { class: 'status', role: 'status' });
  const attempt = (kept) => {
    status.textContent = kept ? '' : 'This browser doesn’t allow saving.';
  };
  const others = saved.filter((a) => !a.isCurrent).map((a) => (
    h('button', { type: 'button', class: 'link', onclick: () => actions.show(a.id) }, savedName(a))));
  const current = saved.find((a) => a.isCurrent);
  // The page moves the focus here after a change, since the button pressed is
  // gone by then.
  const props = { class: 'row saved-controls', tabindex: -1 };
  if (current) {
    return {
      others,
      status,
      form: h('div', props,
        h('span', {}, current.label ? `Saved as ${current.label}` : 'Saved'),
        !current.isDefault && h('button', { type: 'button', class: 'button', onclick: () => attempt(actions.makeDefault()) }, 'Open first'),
        h('button', { type: 'button', class: 'button', onclick: () => attempt(actions.remove()) }, 'Remove')),
    };
  }
  const label = h('input', { type: 'text', maxlength: 40, enterkeyhint: 'done', autocomplete: 'off', autocapitalize: 'words', placeholder: 'Name, like Home', 'aria-label': 'Name' });
  const onsubmit = (e) => {
    e.preventDefault();
    attempt(actions.save(label.value.trim()));
  };
  return { others, status, form: h('form', { ...props, onsubmit }, label, h('button', { type: 'submit', class: 'button' }, 'Save')) };
}

// sources is every page the answer comes from, closed until it's wanted.
export function sources({ record, usual, next, closures }) {
  const line = (text, ...links) => h('li', {}, text, ' ', links.map((link, i) => [i > 0 && ', ', link]));
  return h('details', { class: 'sources' },
    h('summary', {}, 'Sources'),
    h('ul', {},
      line('Trash days:', sourceLink(record, 'City record')),
      line('Holidays: no collection, and the rest of the week runs a day late. The City may announce changes.', sourceLink(SOURCES.holidays, 'City page')),
      usual.second && line('Twice a week: No second pickup in holiday weeks.', sourceLink(SOURCES.twiceSouth), sourceLink(SOURCES.twice)),
      next && line('Put out: the night before', sourceLink(SOURCES.rules, 'City rules')),
      line(closures.text, sourceLink(SOURCES.alerts, 'City alerts')),
      line('Check any address:', sourceLink(SOURCES.lookup, 'City lookup'))));
}
