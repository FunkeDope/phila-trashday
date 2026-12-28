// Shows an address's trash day. The day is the page; everything else is
// small and below it.

import { h, sourceLink, svg } from './dom.js';

const SOON = 4;

const upperFirst = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const weekday = (d) => d.long.split(',')[0];
const monthDay = (d) => d.long.split(', ')[1];
const shortDay = (d) => d.short.split(',')[0];
const isOff = (p) => p.state === 'canceled' || p.state === 'suspended';

function bin(kind) {
  return svg(
    'svg',
    { class: `bin bin-${kind}`, viewBox: '0 0 24 24', 'aria-hidden': 'true' },
    svg('rect', { x: 9, y: 2, width: 6, height: 2.5, rx: 1 }),
    svg('rect', { x: 3, y: 4.5, width: 18, height: 3, rx: 1.2 }),
    svg('path', { d: 'M5 9h14l-1.4 12.2a1 1 0 0 1-1 .8H7.4a1 1 0 0 1-1-.8z' }),
  );
}

const bins = (kinds) => h('span', { class: 'bins' }, kinds.map(bin));
const kindsText = (kinds) => (kinds.length === 2 ? 'Trash and recycling' : upperFirst(kinds[0] ?? ''));

// missedText says why a pickup won't happen.
function missedText(p) {
  if (p.alert) {
    return p.alert.text;
  }
  return p.holiday ? `There’s no second pickup in a holiday week (${p.holiday}).` : 'There’s no second pickup in a holiday week.';
}

// changeText says what's different about the next pickup, or nothing.
function changeText(p) {
  if (p.alert) {
    return p.alert.text;
  }
  if (p.usual) {
    return p.holiday ? `Moved from ${weekday(p.usual)} because of ${p.holiday}.` : `Moved from ${weekday(p.usual)} by the City.`;
  }
  return '';
}

function setOut({ next, goesOut }) {
  if (next.away === 0) {
    return h('p', { class: 'out' }, `Have it out by ${goesOut.until}`);
  }
  let evening = goesOut.away < 7 ? weekday(goesOut) : `on ${goesOut.long}`;
  if (goesOut.isTonight) {
    evening = 'tonight';
  } else if (goesOut.away === 1) {
    evening = 'tomorrow';
  }
  return h('p', { class: 'out' }, `Put it out ${evening} after ${goesOut.from}`, h('span', {}, ` · by ${goesOut.until} ${next.away === 1 ? 'tomorrow' : weekday(next)}`));
}

function answer(model) {
  const { next, missed, closures } = model;
  const flags = missed.map((p) => h('p', { class: 'flag' }, h('strong', {}, `No pickup ${weekday(p)}, ${monthDay(p)}.`), ' ', missedText(p)));
  if (!closures.isKnown) {
    flags.push(h('p', { class: 'flag flag-quiet' }, closures.text));
  }
  if (model.warning) {
    flags.push(h('p', { class: 'flag flag-quiet' }, model.warning));
  }
  if (!next) {
    return h('section', { class: 'answer' }, flags, h('p', { class: 'day' }, 'No pickup scheduled'));
  }
  let day = weekday(next);
  let date = `${monthDay(next)} · ${next.relative}`;
  if (next.away <= 1) {
    day = upperFirst(next.relative);
    date = `${weekday(next)}, ${monthDay(next)}`;
  }
  const change = changeText(next);
  return h(
    'section',
    { class: `answer${model.goesOut.isTonight || next.away === 0 ? ' answer-now' : ''}`, 'aria-label': 'Next pickup' },
    flags,
    h('p', { class: 'label' }, next.away === 0 ? 'Trash day is' : 'Next trash day'),
    h('p', { class: 'day' }, day),
    h('p', { class: 'date' }, date),
    h('p', { class: 'what' }, bins(next.kinds), kindsText(next.kinds)),
    setOut(model),
    change && h('p', { class: 'change' }, change, next.alert?.url && [' ', sourceLink({ url: next.alert.url, title: next.alert.title }, 'City notice')]),
  );
}

function soon({ next, missed, pickups }) {
  // Missed pickups are already flagged above the answer.
  const later = pickups.filter((p) => p !== next && !missed.includes(p));
  const row = (p) => h(
    'li',
    { class: isOff(p) ? 'off' : '' },
    h('span', { class: 'when' }, p.short),
    isOff(p)
      ? h('span', { class: 'what' }, p.state === 'suspended' ? 'Suspended' : `No pickup (${p.holiday ?? 'holiday'} week)`)
      : h('span', { class: 'what' }, bins(p.kinds), kindsText(p.kinds), p.usual && h('small', {}, `Moved from ${shortDay(p.usual)}${p.holiday ? `, ${p.holiday}` : ''}`)),
  );
  const list = h('ul', { class: 'soon-list' }, later.slice(0, SOON).map(row));
  const more = later.length > SOON && h('button', {
    type: 'button',
    class: 'link',
    onclick: () => {
      list.replaceChildren(...later.map(row));
      more.remove();
    },
  }, 'Show the rest of the year');
  return h('section', { class: 'soon' }, h('h2', {}, 'Coming up'), list, more);
}

function week({ normal, twice }) {
  const day = (d) => h('li', {}, h('span', { class: 'when' }, d.name), h('span', { class: 'what' }, bins(d.kinds), kindsText(d.kinds)));
  return h(
    'section',
    { class: 'week' },
    h('h2', {}, 'Your normal week'),
    h('ul', { class: 'soon-list' }, day(normal.first), normal.second && day(normal.second)),
    twice.isEligible && h(
      'p',
      { class: 'aside' },
      `You get two pickups a week because your block is in the City’s twice-weekly area, which covers dense neighborhoods with little room to store trash. In a week with a City holiday, there’s no ${normal.second.name} pickup.`,
    ),
  );
}

const section = (title, ...body) => h('details', {}, h('summary', {}, title), h('div', { class: 'panel' }, body));

function reminders({ calendar }, actions) {
  const url = h('input', { type: 'text', readonly: true, value: calendar.url, 'aria-label': 'Calendar link' });
  const add = h('a', { class: 'button', href: calendar.webcal }, 'Add to calendar');
  const status = h('p', { class: 'note', role: 'status' });
  const alarm = h('select', {
    'aria-label': 'Reminder time',
    onchange: () => {
      const links = actions.setAlarm(alarm.value);
      url.value = links.url;
      add.href = links.webcal;
      status.textContent = '';
    },
  }, calendar.alarms.map((a) => h('option', { value: a.value, selected: a.value === calendar.alarm }, a.value === 'off' ? 'No reminder' : `Remind me at ${a.label}`)));
  const copy = h('button', {
    type: 'button',
    class: 'button button-quiet',
    onclick: async () => {
      status.textContent = await actions.copy(url) ? 'Link copied.' : 'Select the link and copy it.';
    },
  }, 'Copy');
  return section(
    'Calendar reminders',
    h('p', {}, 'Every pickup goes on your calendar, with a reminder the evening before. Holiday changes update by themselves.'),
    h('div', { class: 'row' }, alarm, add),
    h('p', { class: 'aside' }, 'For Google Calendar, copy this link and add it under Other calendars, From URL.'),
    h('div', { class: 'row' }, url, copy),
    status,
  );
}

function saving({ savedAs, saved }, actions) {
  const status = h('p', { class: 'note', role: 'status' });
  const attempt = (kept) => {
    status.textContent = kept ? '' : 'This browser doesn’t allow saving.';
  };
  const others = saved.filter((a) => !a.isCurrent).map((a) => (
    h('button', { type: 'button', class: 'link', onclick: () => actions.show(a.id) }, a.label ? `${a.label}: ${a.address}` : a.address)));
  if (savedAs) {
    const name = savedAs.label || 'this address';
    return section(
      `Saved as ${savedAs.label || 'an address'}`,
      h('p', {}, savedAs.isDefault ? `${upperFirst(name)} opens when you come back.` : `${upperFirst(name)} is saved in this browser.`),
      others.length > 0 && [h('p', { class: 'aside' }, 'Your other addresses:'), others],
      h('div', { class: 'row' },
        !savedAs.isDefault && h('button', { type: 'button', class: 'button button-quiet', onclick: () => attempt(actions.makeDefault()) }, 'Open this one first'),
        h('button', { type: 'button', class: 'button button-quiet', onclick: () => attempt(actions.remove()) }, `Remove ${name}`)),
      status,
    );
  }
  const label = h('input', { type: 'text', maxlength: 40, placeholder: 'Name, like Home', 'aria-label': 'Name' });
  return section(
    'Save this address',
    h('p', {}, 'Saved addresses stay in this browser, so you don’t have to type them again.'),
    others.length > 0 && [h('p', { class: 'aside' }, 'Already saved:'), others],
    h('form', {
      class: 'row',
      onsubmit: (e) => {
        e.preventDefault();
        attempt(actions.save(label.value.trim()));
      },
    }, label, h('button', { type: 'submit', class: 'button' }, 'Save')),
    status,
  );
}

function sources(model) {
  const { normal, twice, goesOut, closures, holidayNote } = model;
  const s = Object.fromEntries(model.sources.map((x) => [x.title, x]));
  const fact = (title, text, ...links) => h('li', {}, h('strong', {}, title), h('span', {}, text, ' ', links.filter(Boolean).map((l, i) => [i > 0 && ', ', l])));
  const days = normal.second ? `${normal.first.name} and ${normal.second.name}` : normal.first.name;
  return section(
    'Where this comes from',
    h('ul', { class: 'facts' },
      fact('Pickup days', `${days}, from the City’s record for this address.`, sourceLink(normal.record, 'Address record')),
      fact('Holidays', `No pickup on City holidays, and the rest of that week runs a day late. ${holidayNote}`, sourceLink(s['City holidays and closures'], 'City holidays page')),
      twice.isEligible && fact('Two pickups a week', 'The City’s notices list which neighborhoods get a second pickup.', ...twice.areas.map((a) => a.source).filter((x, i, all) => all.indexOf(x) === i).map((x) => sourceLink(x))),
      goesOut && fact('Set-out times', `After ${goesOut.from} the evening before, and by ${goesOut.until}. ${goesOut.note}`, sourceLink(goesOut.source, 'City rules')),
      fact('Closures', `From the City’s emergency alerts, checked every 15 minutes. ${closures.text}`, sourceLink(closures.source, 'Alerts')),
    ),
    h('p', { class: 'aside' }, 'To check an address yourself, use the ', sourceLink(normal.lookup, 'City’s lookup'), '.'),
  );
}

// render replaces what's in root with the schedule in model.
export function render(root, model, actions) {
  root.replaceChildren(
    answer(model),
    soon(model),
    week(model),
    h('section', { class: 'tools' }, reminders(model, actions), saving(model, actions), sources(model)),
  );
}
