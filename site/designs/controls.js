// The parts more than one design shows that aren't about a day: the controls
// for the calendar and the saved addresses, and the sources. Each design
// places them itself.

import { clockTime } from '../lib/dates.js';
import { h, sourceLink } from '../lib/dom.js';
import { DEFAULT_ALARM } from '../page/calendar.js';
import { SOURCES } from '../schedule/explain.js';

// dayPart is the end of the answer, which moves to the next line whole if it
// doesn't fit.
export const dayPart = (day) => h('span', { class: 'say-day' }, `(${day})`);

// addParts are the button that adds the calendar, and what came of it.
export function addParts(actions, look = 'button', text = 'Add to calendar') {
  const status = h('p', { class: 'status', role: 'status' });
  const add = h('button', {
    type: 'button',
    class: `${look} add-calendar`,
    onclick: async () => {
      status.textContent = await actions.addCalendar()
        ? 'Downloaded. Open the file to add it to your calendar.'
        : 'The calendar didn’t load. Check your connection and try again.';
    },
  }, text);
  return { add, status };
}

// calendarParts are the controls for the calendar: whether and when to be
// reminded, the button to add it, and the link to copy.
export function calendarParts({ calendar }, actions) {
  let { alarm, linkAlarm } = calendar;
  const { add, status } = addParts(actions);
  const url = h('input', { type: 'text', readonly: true, value: calendar.url, 'aria-label': 'Calendar link' });
  const time = h('input', {
    type: 'time',
    required: true,
    value: alarm === 'off' ? DEFAULT_ALARM : alarm,
    hidden: alarm === 'off',
    'aria-label': 'Reminder time',
    // It's empty while a time is half typed.
    onchange: () => time.value && set(time.value),
    onblur: () => {
      time.value ||= alarm;
    },
  });
  const remind = h('select', {
    'aria-label': 'Reminder',
    onchange: () => {
      time.hidden = remind.value === 'off';
      set(time.hidden ? 'off' : time.value);
    },
  },
  h('option', { value: 'on', selected: alarm !== 'off' }, 'Remind me the day before'),
  h('option', { value: 'off', selected: alarm === 'off' }, 'No reminder'));
  const set = (value) => {
    const changed = actions.setAlarm(value);
    ({ alarm, linkAlarm } = changed);
    url.value = changed.url;
    status.textContent = '';
  };
  const copy = h('button', {
    type: 'button',
    class: 'button',
    onclick: async () => {
      const text = await actions.copy(url) ? 'Copied.' : 'Select the link and copy it.';
      status.textContent = alarm === linkAlarm ? text : `${text} Its reminder is at ${clockTime(linkAlarm)}.`;
    },
  }, 'Copy link');
  return { url, add, remind, time, copy, status };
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
