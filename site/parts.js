// What more than one layout uses: the words for the answer, and the controls
// for the calendar and the saved addresses. It lays nothing out.

import { h, sourceLink } from './dom.js';

export const upperFirst = (text) => text.charAt(0).toUpperCase() + text.slice(1);
export const weekday = (d) => d.long.split(',')[0];
// keep holds words on one line, like 7 AM.
export const keep = (text) => text.replaceAll(' ', '\u00a0');
export const isOff = (p) => p.state === 'canceled' || p.state === 'suspended';
export const kindsText = (kinds) => (kinds.length === 2 ? 'Trash + recycling' : upperFirst(`${kinds[0] ?? ''} only`));


// cite links a line to the City pages it comes from.
export function cite(...sources) {
  const links = sources.filter((source) => source?.url).map((source, i) => [i > 0 && ', ', sourceLink(source)]);
  return links.length > 0 && h('span', { class: 'cite' }, links.length > 1 ? ' Sources: ' : ' Source: ', links);
}

// An alert's own page, as a source.
export const alertSource = (alert) => alert.url && { title: alert.title || 'City alert', url: alert.url };

// soon is a count of the days until something, once it's far enough off that
// its name alone isn't enough. Trash goes out the night before it's picked up,
// so the two have counts of their own.
const soon = ({ away }, what = '') => (away >= 3 ? keep(`${what}in ${away} days`) : '');

// say is the answer in parts: what to do, when, and the day or date that
// is. The day is always named: "tonight" and "Monday". Past tomorrow the
// evening is the day, so the date is given. On trash day it says to hurry
// until midnight: the truck comes at any hour, so it never says it's too late.
// It's a heading, so it's in title case.
// The City's set-out hours aren't shown, since they don't say when that is.
export function say({ next, goesOut }) {
  const what = `Put ${next.kinds.map(upperFirst).join(' and ')} Out`;
  if (next.away === 0) {
    return { what: `Hurry! ${what}`, when: 'Today', day: weekday(next) };
  }
  if (goesOut.isTonight) {
    return { what, when: 'Tonight', day: weekday(goesOut) };
  }
  return goesOut.away === 1
    ? { what, when: 'Tomorrow Night', day: weekday(goesOut) }
    : { what, when: `${weekday(goesOut)} Night`, day: [keep(goesOut.short.split(', ')[1]), soon(goesOut).replace('days', 'Days')].filter(Boolean).join(', ') };
}

// noPickup says a pickup is canceled. It's for a holiday that's often on
// another day of the week, so the holiday isn't named as if it were this day.
export const noPickup = (p) => `No trash pickup${p.holiday ? ' (holiday week)' : ''}`;

// movedFrom says which day a pickup was moved from, and what for.
export const movedFrom = (p) => `Moved from ${weekday(p.usual)}${p.holiday ? ` for ${p.holiday}` : ''}`;

// dayPart is the end of that, which moves to the next line whole if it
// doesn't fit.
export const dayPart = (day) => h('span', { class: 'say-day' }, `(${day})`);

// detail is the short line under it: the day the City collects, which is only
// ever called the trash day.
export const detail = ({ next }) => (next.away === 0 ? 'Pickup can come any time today' : `Trash day: ${keep(next.short)}${next.away >= 3 ? ` (${soon(next, 'pickup ')})` : ''}`);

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
      // The layout may link to the calendar too.
      document.querySelectorAll('a.cal-link').forEach((a) => {
        a.href = links.webcal;
      });
    },
  }, calendar.alarms.map((a) => h('option', { value: a.value, selected: a.value === calendar.alarm }, a.value === 'off' ? 'No reminder' : `Reminder ${a.label}`)));
  const copy = h('button', {
    type: 'button',
    class: 'button',
    onclick: async () => {
      status.textContent = await actions.copy(url) ? 'Copied.' : 'Select the link and copy it.';
    },
  }, 'Copy link');
  return { url, add, alarm, copy, status };
}

// savedParts are the other saved addresses, and the controls to save or
// remove this one.
export function savedParts({ saved, savedAs }, actions) {
  const status = h('p', { class: 'status', role: 'status' });
  const attempt = (kept) => {
    status.textContent = kept ? '' : 'This browser doesn’t allow saving.';
  };
  const label = h('input', { type: 'text', maxlength: 40, enterkeyhint: 'done', autocomplete: 'off', autocapitalize: 'words', placeholder: 'Name, like Home', 'aria-label': 'Name' });
  const others = saved.filter((a) => !a.isCurrent).map((a) => (
    h('button', { type: 'button', class: 'link', onclick: () => actions.show(a.id) }, a.label ? `${a.label}: ${a.address}` : a.address)));
  const form = savedAs
    ? h('div', { class: 'row' },
      h('span', {}, savedAs.label ? `Saved as ${savedAs.label}` : 'Saved'),
      !savedAs.isDefault && h('button', { type: 'button', class: 'button', onclick: () => attempt(actions.makeDefault()) }, 'Open first'),
      h('button', { type: 'button', class: 'button', onclick: () => attempt(actions.remove()) }, 'Remove'))
    : h('form', {
      class: 'row',
      onsubmit: (e) => {
        e.preventDefault();
        attempt(actions.save(label.value.trim()));
      },
    }, label, h('button', { type: 'submit', class: 'button' }, 'Save'));
  return { others, form, status };
}

// sources is every page the answer comes from, closed until it's wanted.
export function sources({ normal, twice, goesOut, closures, holidayNote, sources: list }) {
  const find = (title) => list.find((s) => s.title === title);
  const line = (text, ...links) => h('li', {}, text, ' ', links.filter(Boolean).map((l, i) => [i > 0 && ', ', l]));
  return h(
    'details',
    { class: 'sources' },
    h('summary', {}, 'Sources'),
    h('ul', {},
      line('Trash days:', sourceLink(normal.record, 'City record')),
      line(`Holidays: no collection, and the rest of the week runs a day late. ${holidayNote}`, sourceLink(find('City holidays and closures'), 'City page')),
      twice.isEligible && line(`Twice a week: ${twice.holidayRule}`, ...[...new Set(twice.areas.map((a) => a.source))].map((s) => sourceLink(s))),
      goesOut && line('Put out: the night before', sourceLink(goesOut.source, 'City rules')),
      line(closures.text, sourceLink(closures.source, 'City alerts')),
      line('Check any address:', sourceLink(normal.lookup, 'City lookup'))),
  );
}
