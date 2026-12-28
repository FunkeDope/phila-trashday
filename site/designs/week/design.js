// Week: this week and next as two strips of days, then a month to page
// through. Choosing a day in either shows its details.

import { h, svg, sourceLink } from '../../dom.js';
import { addDays, longDate, shortDate, weekOf } from '../../model.js';

// Where the page is one column, so the details follow whichever calendar was
// used. It matches the breakpoint in style.css.
const narrow = window.matchMedia('(max-width: 899px)');

const format = (options) => {
  const formatter = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options });
  return (date) => formatter.format(Date.parse(`${date}T00:00:00Z`));
};
const weekday = format({ weekday: 'long' });
const weekdayShort = format({ weekday: 'short' });
const monthDay = format({ month: 'short', day: 'numeric' });
const monthName = format({ month: 'long', year: 'numeric' });
const dayNumber = (date) => String(Number(date.slice(8)));
const monthOf = (date) => date.slice(0, 7);

const CHANGE_TAGS = {
  moved: 'Moved', canceled: 'Canceled', suspended: 'Suspended', possible: 'Alert', unknown: 'Alert', rescheduled: 'New date',
};
const isOff = (pickup) => pickup.state === 'canceled' || pickup.state === 'suspended';

// What's chosen and open, kept when the same address is drawn again.
let ui = { address: null };
let listeners = new AbortController();

export function render(root, model, actions) {
  if (ui.address !== model.address) {
    const selected = (model.next ?? model.missed[0])?.date ?? model.today;
    // The strips cover two weeks, so the month starts on what comes after.
    ui = { address: model.address, selected, month: monthOf(addDays(model.today, 14)), from: 'weeks', open: new Set(), focus: null };
  }
  listeners.abort();
  listeners = new AbortController();

  const days = dayIndex(model);
  const details = h('section', { class: 'details', id: 'day-details', 'aria-labelledby': 'day-heading' });
  const announcer = h('p', { class: 'visually-hidden', role: 'status' });
  const afterWeeks = h('div', { class: 'details-slot' });
  const afterMonth = h('div', { class: 'details-slot' });

  function drawDetails() {
    details.replaceChildren(...dayDetails(days, ui.selected, choose));
    (narrow.matches && ui.from === 'month' ? afterMonth : afterWeeks).append(details);
  }

  // select shows a day. from is the calendar it was chosen in.
  function select(date, from) {
    const chosen = document.activeElement;
    const before = chosen.getBoundingClientRect().top;
    ui.selected = date;
    ui.from = from;
    weeks.paint();
    if (from === 'weeks') {
      month.paint();
    } else {
      month.show(monthOf(date));
    }
    drawDetails();
    announcer.textContent = `Showing ${longDate(date)}.`;
    // Moving the details can push the calendar away from the pointer.
    if (chosen.isConnected && chosen !== document.body) {
      window.scrollBy({ top: chosen.getBoundingClientRect().top - before, behavior: 'instant' });
    }
  }

  // choose shows a day picked outside the calendars, and goes to it.
  function choose(date) {
    select(date, weeks.has(date) ? 'weeks' : 'month');
    details.querySelector('h2').focus({ preventScroll: true });
    details.scrollIntoView({ block: 'nearest' });
  }

  const weeks = weekStrips(days, (date) => select(date, 'weeks'));
  const month = monthCalendar(days, (date) => select(date, 'month'));
  narrow.addEventListener('change', drawDetails, { signal: listeners.signal });
  drawDetails();

  root.replaceChildren(
    place(model, actions),
    answer(model, choose),
    h('div', { class: 'columns' },
      h('div', { class: 'column-main' }, weeks.element, afterWeeks),
      h('div', { class: 'column-side' }, month.element, afterMonth, more(model, actions, days, choose))),
    announcer,
  );

  if (ui.focus) {
    root.querySelector(ui.focus)?.focus();
    ui.focus = null;
  }
}

// dayIndex answers what happens on a date.
function dayIndex(model) {
  const byDate = new Map();
  const entry = (date) => {
    if (!byDate.has(date)) {
      byDate.set(date, { pickup: null, movedTo: null, through: null, outFor: null, holiday: null });
    }
    return byDate.get(date);
  };
  for (const pickup of model.pickups) {
    const day = entry(pickup.date);
    // A pickup that's happening matters more than one that isn't.
    if (!day.pickup || isOff(day.pickup)) {
      day.pickup = pickup;
    }
    if (!isOff(pickup)) {
      entry(addDays(pickup.date, -1)).outFor = pickup;
    }
    if (pickup.usual && !isOff(pickup)) {
      entry(pickup.usual.date).movedTo = pickup;
      for (let date = addDays(pickup.usual.date, 1); date < pickup.date; date = addDays(date, 1)) {
        entry(date).through = pickup;
      }
    }
  }
  for (const holiday of model.holidays) {
    entry(holiday.date).holiday = holiday;
  }
  const last = model.pickups.at(-1)?.date ?? model.today;
  return {
    model,
    last,
    get: (date) => ({ pickup: null, movedTo: null, through: null, outFor: null, holiday: null, ...byDate.get(date) }),
    // A canceled pickup has no kinds, so its bins are the ones it would have had.
    kinds: (pickup) => (pickup.kinds.length > 0 ? pickup.kinds : model.normal.second?.kinds ?? ['trash']),
  };
}

const kindsText = (kinds) => {
  const text = ['trash', 'recycling'].filter((kind) => kinds.includes(kind)).join(' and ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};
const changeText = (pickup) => {
  if (pickup.state === 'canceled') {
    return 'Second pickup canceled.';
  }
  if (pickup.alert) {
    return pickup.alert.text;
  }
  return pickup.usual ? `Moved from ${pickup.usual.long}.` : '';
};

// Icons. The two bins differ in shape as well as color: a lidded can, and the
// City's open blue tub.

function bin(kind) {
  if (kind === 'trash') {
    return svg('svg', { class: 'bin bin-trash', viewBox: '0 0 24 26', 'aria-hidden': 'true' },
      svg('path', { class: 'bin-body', d: 'M9 3.6V2.5c0-.6.4-1 1-1h4c.6 0 1 .4 1 1v1.1h5.2c.7 0 1.3.6 1.3 1.3v1.4H2.5V4.9c0-.7.6-1.3 1.3-1.3zM4.3 8.3h15.4l-1.2 14.3a2 2 0 0 1-2 1.9h-9a2 2 0 0 1-2-1.9z' }),
      svg('path', { class: 'bin-mark', d: 'M9 11.5l.5 9.5M15 11.5l-.5 9.5' }));
  }
  return svg('svg', { class: 'bin bin-recycling', viewBox: '0 0 24 26', 'aria-hidden': 'true' },
    svg('path', { class: 'bin-body', d: 'M2 7h20c.6 0 1 .4 1 1v2.2H1V8c0-.6.4-1 1-1zM2.7 11.7h18.6l-1.7 11a2.1 2.1 0 0 1-2.1 1.8h-11a2.1 2.1 0 0 1-2.1-1.8z' }),
    svg('path', { class: 'bin-mark', d: 'M10.2 15.8L12 13.7l1.8 2.1M15.3 18l1 2.6-2.7.7M10.4 21.3l-2.7-.7 1-2.6' }));
}

const icon = (d, name = '') => svg('svg', { class: `icon ${name}`, viewBox: '0 0 20 20', 'aria-hidden': 'true' }, svg('path', { d }));
const CHEVRON_LEFT = 'M12.5 4.5L7 10l5.5 5.5';
const CHEVRON_RIGHT = 'M7.5 4.5L13 10l-5.5 5.5';
const CHEVRON_DOWN = 'M4.5 7.5L10 13l5.5-5.5';
const CHECK = 'M4 10.5l4 4 8-9';
const ALERT = 'M10 2.5l8 14.5H2zM10 8v4.2M10 14.3v.3';

// bins draws a day's bins, trash always above recycling, so each kind keeps
// its row across the week.
function bins(kinds, state = '') {
  return h('span', { class: `bins ${state}` }, ['trash', 'recycling'].map((kind) => (
    h('span', { class: 'bin-slot' }, kinds.includes(kind) && bin(kind)))));
}

function dayBins(days, day) {
  if (day.pickup) {
    return bins(days.kinds(day.pickup), isOff(day.pickup) ? 'bins-off' : '');
  }
  return day.movedTo ? bins(day.movedTo.kinds, 'bins-gone') : bins([]);
}

// Above the calendars

function place(model, actions) {
  return h('div', { class: 'place' },
    h('h1', {}, model.address),
    h('nav', { class: 'place-saved', 'aria-label': 'Saved addresses' },
      model.saved.map((saved) => h('button', {
        type: 'button', 'aria-current': saved.isCurrent && 'true', onclick: () => !saved.isCurrent && actions.show(saved.id),
      }, saved.label || saved.address)),
      !model.savedAs && h('button', {
        type: 'button',
        class: 'place-save',
        onclick: () => {
          const row = document.getElementById('more-saved');
          row.open = true;
          ui.open.add('saved');
          row.querySelector('input').focus();
        },
      }, 'Save address')));
}

function answer(model, choose) {
  const { next, goesOut } = model;
  let state = 'quiet';
  let headline = 'No pickup is confirmed.';
  let more = '';
  if (next) {
    const kinds = kindsText(next.kinds);
    const verb = next.kinds.length > 1 ? 'go' : 'goes';
    if (goesOut.isTonight) {
      state = 'tonight';
      headline = `Put out ${kinds.toLowerCase()} tonight.`;
      more = `Any time from ${goesOut.from} to ${goesOut.until}. Pickup is tomorrow, ${next.long}.`;
    } else if (next.away === 0) {
      state = 'today';
      headline = `${kinds} pickup is today.`;
      more = `Have it out by ${goesOut.until}.`;
    } else {
      headline = 'Nothing goes out tonight.';
      const when = goesOut.away === 1 ? `tomorrow, ${goesOut.long}` : goesOut.long;
      more = `${kinds} ${verb} out ${when}, from ${goesOut.from}, for pickup ${weekday(next.date)}.`;
    }
  }

  const thisWeek = weekOf(model.today);
  const changed = model.pickups.filter((p) => p.state !== 'regular' && (model.missed.includes(p) || p === next || thisWeek.includes(p.date)));
  const notices = [
    model.warning && notice(model.warning),
    ...changed.map((p) => h('li', {}, h('button', { type: 'button', class: 'notice', onclick: () => choose(p.date) },
      icon(ALERT, 'icon-alert'),
      h('span', { class: 'notice-text' }, h('strong', {}, p.short), ` ${p.state === 'moved' ? `Moved from ${weekday(p.usual.date)}.` : changeText(p)}`),
      h('span', { class: 'notice-why' }, 'Why?')))),
    !model.closures.isKnown && notice(model.closures.text, 'notice-quiet'),
  ].filter(Boolean);

  return h('section', { class: `answer answer-${state}`, 'aria-label': 'Next pickup' },
    h('div', { class: 'answer-main' },
      state !== 'quiet' && bins(next.kinds),
      h('div', {},
        h('h2', {}, headline),
        more && h('p', {}, more))),
    notices.length > 0
      ? h('ul', { class: 'notices', 'aria-label': 'Changes' }, notices)
      : h('p', { class: 'no-changes' }, icon(CHECK), 'No changes to the rest of this week.'));
}

const notice = (text, look = '') => h('li', {}, h('p', { class: `notice ${look}` }, icon(ALERT, 'icon-alert'), h('span', { class: 'notice-text' }, text)));

// Calendars

// dayLabel says everything a day's cell shows.
function dayLabel(days, date) {
  const { today } = days.model;
  const day = days.get(date);
  const { pickup, movedTo, outFor, holiday } = day;
  const parts = [longDate(date)];
  if (date === today) {
    parts.push('today');
  }
  if (holiday) {
    parts.push(`City holiday, ${holiday.name}`);
  }
  if (pickup && isOff(pickup)) {
    parts.push(changeText(pickup).replace(/\.$/, ''));
  } else if (pickup) {
    parts.push(`${kindsText(pickup.kinds)} pickup`, changeText(pickup).replace(/\.$/, ''));
  }
  if (movedTo) {
    parts.push(`Pickup moved to ${movedTo.long}`);
  }
  if (outFor) {
    parts.push(`Put out ${kindsText(outFor.kinds).toLowerCase()} from ${outFor.goesOut.from}`);
  }
  if (parts.length === 1 || (parts.length === 2 && date === today)) {
    parts.push(date < today ? 'passed' : 'no pickup');
  }
  return parts.filter(Boolean).join('. ');
}

function dayClass(days, date) {
  const { pickup, movedTo, holiday } = days.get(date);
  return [
    date < days.model.today && 'is-past',
    date === days.model.today && 'is-today',
    holiday && 'is-holiday',
    ((pickup && pickup.state !== 'regular') || movedTo) && 'is-changed',
  ].filter(Boolean).join(' ');
}

// gridKeys moves the focus between days, as in any calendar grid.
function gridKeys(focus) {
  return (e) => {
    const date = e.target.closest('[data-date]')?.dataset.date;
    if (!date || e.altKey || e.ctrlKey || e.metaKey) {
      return;
    }
    const week = weekOf(date);
    const to = {
      ArrowLeft: addDays(date, -1), ArrowRight: addDays(date, 1), ArrowUp: addDays(date, -7), ArrowDown: addDays(date, 7), Home: week[0], End: week[6],
      PageUp: addDays(date, -28), PageDown: addDays(date, 28),
    }[e.key];
    if (to) {
      e.preventDefault();
      focus(to);
    }
  };
}

function markSelected(buttons, fallback) {
  const reachable = buttons.has(ui.selected) ? ui.selected : fallback;
  for (const [date, button] of buttons) {
    button.parentElement.setAttribute('aria-selected', String(date === ui.selected));
    button.tabIndex = date === reachable ? 0 : -1;
  }
}

function weekStrips(days, onselect) {
  const { today } = days.model;
  const buttons = new Map();

  function cell(date) {
    const day = days.get(date);
    const { pickup, movedTo, through, outFor, holiday } = day;
    let tag = '';
    if (pickup && pickup.state !== 'regular') {
      tag = CHANGE_TAGS[pickup.state];
    } else if (holiday) {
      tag = 'Holiday';
    }
    const isPickup = pickup && !isOff(pickup);
    const button = h('button', {
      type: 'button', class: `day ${dayClass(days, date)}`, 'data-date': date, 'aria-label': dayLabel(days, date), 'aria-current': date === today && 'date', onclick: () => onselect(date),
    },
    h('span', { class: 'day-name' }, date === today ? 'Today' : weekdayShort(date)),
    h('span', { class: 'day-number' }, dayNumber(date)),
    h('span', { class: `day-tag ${tag && tag !== 'Holiday' ? 'day-tag-change' : ''}` }, tag),
    h('span', { class: 'day-bins' },
      (pickup?.usual && isPickup) && h('span', { class: 'hop hop-end' }),
      through && h('span', { class: 'hop hop-through' }),
      dayBins(days, day),
      movedTo && h('span', { class: 'hop hop-start' })),
    h('span', { class: `lane ${isPickup && outFor ? 'lane-both' : ''}` },
      isPickup && h('span', { class: 'out out-end' }, pickup.goesOut.until),
      outFor && h('span', { class: 'out out-start' }, outFor.goesOut.from)));
    buttons.set(date, button);
    return h('div', { role: 'gridcell' }, button);
  }

  const strip = (name, dates) => {
    const id = `week-${name.toLowerCase().replace(' ', '-')}`;
    return h('div', { class: 'week', role: 'row', 'aria-labelledby': id },
      h('div', { class: 'week-title', role: 'rowheader', id }, h('strong', {}, name), h('span', {}, `${monthDay(dates[0])} – ${monthDay(dates[6])}`)),
      h('div', { class: 'week-days', role: 'presentation' }, dates.map(cell)));
  };

  const thisWeek = weekOf(today);
  const element = h('section', { class: 'weeks', 'aria-labelledby': 'weeks-heading' },
    h('h2', { class: 'visually-hidden', id: 'weeks-heading' }, 'This week and next week'),
    h('div', {
      role: 'grid', 'aria-labelledby': 'weeks-heading', onkeydown: gridKeys((date) => buttons.get(date)?.focus()),
    }, strip('This week', thisWeek), strip('Next week', weekOf(addDays(today, 7)))),
    legend());

  const paint = () => markSelected(buttons, today);
  paint();
  return { element, paint, has: (date) => buttons.has(date) };
}

function legend() {
  return h('ul', { class: 'legend', 'aria-label': 'Key' },
    h('li', {}, bin('trash'), 'Trash'),
    h('li', {}, bin('recycling'), 'Recycling'),
    h('li', {}, h('span', { class: 'key-out' }), 'Set out'),
    h('li', {}, h('span', { class: 'key-holiday' }), 'City holiday'));
}

function monthCalendar(days, onselect) {
  const first = monthOf(days.model.today);
  const last = monthOf(days.last);
  const buttons = new Map();
  const step = (n) => monthOf(addDays(`${ui.month}-15`, n * 30));

  const title = h('h2', { id: 'month-heading', 'aria-live': 'polite' });
  const grid = h('div', { class: 'month-days', role: 'grid', 'aria-labelledby': 'month-heading', onkeydown: gridKeys((date) => {
    if (monthOf(date) < first || monthOf(date) > last) {
      return;
    }
    if (monthOf(date) !== ui.month) {
      show(monthOf(date));
    }
    for (const [other, button] of buttons) {
      button.tabIndex = other === date ? 0 : -1;
    }
    buttons.get(date).focus();
  }) });
  const previous = h('button', { type: 'button', class: 'month-step', 'aria-label': 'Previous month', onclick: () => show(step(-1)) }, icon(CHEVRON_LEFT));
  const next = h('button', { type: 'button', class: 'month-step', 'aria-label': 'Next month', onclick: () => show(step(1)) }, icon(CHEVRON_RIGHT));

  function cell(date) {
    if (monthOf(date) !== ui.month) {
      return h('div', { role: 'gridcell' });
    }
    const button = h('button', {
      type: 'button', class: `date ${dayClass(days, date)}`, 'data-date': date, 'aria-label': dayLabel(days, date), 'aria-current': date === days.model.today && 'date', onclick: () => onselect(date),
    }, h('span', { class: 'day-number' }, dayNumber(date)), dayBins(days, days.get(date)));
    buttons.set(date, button);
    return h('div', { role: 'gridcell' }, button);
  }

  function show(name) {
    if (name >= first && name <= last && (name !== ui.month || buttons.size === 0)) {
      ui.month = name;
      buttons.clear();
      const rows = [];
      for (let sunday = weekOf(`${name}-01`)[0]; monthOf(sunday) <= name; sunday = addDays(sunday, 7)) {
        rows.push(h('div', { class: 'month-week', role: 'row' }, weekOf(sunday).map(cell)));
      }
      grid.replaceChildren(
        h('div', { class: 'month-week month-names', role: 'row' }, weekOf(days.model.today).map((date) => (
          h('div', { role: 'columnheader', 'aria-label': weekday(date) }, weekdayShort(date))))),
        ...rows);
      title.textContent = monthName(`${name}-01`);
      previous.disabled = name === first;
      next.disabled = name === last;
    }
    paint();
  }

  const paint = () => markSelected(buttons, ui.month === first ? days.model.today : `${ui.month}-01`);
  show(ui.month);
  return { element: h('section', { class: 'month' }, h('div', { class: 'month-head' }, title, previous, next), grid), show, paint };
}

// Day details

function dayDetails(days, date, choose) {
  const { model } = days;
  const { pickup, movedTo, outFor, holiday } = days.get(date);
  const rows = [];
  const sources = [];
  const row = (label, ...value) => rows.push(h('div', {}, h('dt', {}, label), h('dd', {}, value)));
  const goTo = (p) => h('button', { type: 'button', class: 'text-button', onclick: () => choose(p.date) }, p.long);
  // why gives the reason for the day. During a closure that's the City's
  // notice, and the reason is only why the pickup was due then.
  const why = ({ reason, alert }) => {
    if (alert) {
      row('Notice', alert.url ? sourceLink(alert, alert.title || 'City notice') : alert.title || 'From the City', !alert.url && [' ', sourceLink(model.closures.source)]);
    }
    row(alert ? 'Day' : 'Why', reason.text, reason.source && [' ', sourceLink(reason.source)]);
    if (reason.source) {
      sources.push(reason.source);
    }
  };

  if (holiday) {
    row('Holiday', holiday.name);
  }
  if (pickup && isOff(pickup)) {
    row('Pickup', h('strong', { class: 'off' }, pickup.alert ? changeText(pickup) : 'Canceled'));
    why(pickup);
  } else if (pickup) {
    const { date: evening, from, until, note, source } = pickup.goesOut;
    row('Pickup', h('strong', { class: 'with-bins' }, pickup.kinds.map(bin), kindsText(pickup.kinds)), pickup.alert && h('span', { class: 'change' }, changeText(pickup)));
    row('Set out', h('span', { class: 'window' }, `${from} ${weekday(evening)}`, h('span', {}, ' to '), `${until} ${weekday(date)}`), note && h('span', { class: 'aside' }, note));
    why(pickup);
    sources.push(source);
  }
  if (movedTo) {
    row('Pickup', h('strong', { class: 'off' }, 'Moved to '), goTo(movedTo));
    why(movedTo);
  }
  if (outFor) {
    row('Evening', h('span', {}, `Put out ${kindsText(outFor.kinds).toLowerCase()} from ${outFor.goesOut.from}, for pickup `, goTo(outFor), '.'));
  }
  if (!pickup && !movedTo && date >= model.today) {
    rows.unshift(h('div', {}, h('dt', {}, 'Pickup'), h('dd', {}, 'None')));
  }

  const quoted = sources.filter((source) => source.quote || source.note);
  const away = Math.round((Date.parse(date) - Date.parse(model.today)) / (24 * 60 * 60 * 1000));
  const relative = away === 0 ? 'Today' : away === 1 ? 'Tomorrow' : away > 1 ? `In ${away} days` : 'Passed';
  return [
    h('div', { class: 'details-head' }, h('h2', { id: 'day-heading', tabindex: '-1' }, longDate(date)), h('p', {}, relative)),
    rows.length > 0 && h('dl', {}, rows),
    quoted.length > 0 && h('details', { class: 'quotes' },
      h('summary', {}, 'What the City says', icon(CHEVRON_DOWN)),
      h('ul', {}, quoted.map(sourceItem))),
  ].filter(Boolean);
}

const sourceItem = (source) => h('li', {}, sourceLink(source), source.quote && h('q', {}, source.quote), source.note && h('p', {}, source.note));

// Everything else, as rows that show their answer and open for the rest.

function more(model, actions, days, choose) {
  const { normal, twice, closures } = model;
  const row = (id, title, value, ...body) => h('details', {
    id: `more-${id}`, open: ui.open.has(id), ontoggle: (e) => ui.open[e.target.open ? 'add' : 'delete'](id),
  }, h('summary', {}, h('span', { class: 'more-title' }, title), h('span', { class: 'more-value' }, value), icon(CHEVRON_DOWN)), h('div', { class: 'more-body' }, body));
  const normalDays = [normal.first, normal.second].filter(Boolean);

  return h('section', { class: 'more', 'aria-labelledby': 'more-heading' },
    h('h2', { id: 'more-heading' }, 'About this address'),
    row('normal', 'Normal schedule', normalDays.map((d) => d.name.slice(0, 3)).join(', '),
      h('ul', { class: 'normal' }, normalDays.map((d) => h('li', {}, h('strong', {}, d.name), h('span', { class: 'with-bins' }, d.kinds.map(bin), kindsText(d.kinds))))),
      h('p', {}, 'From the ', sourceLink(normal.record), '. You can check it with the ', sourceLink(normal.lookup), '.')),
    row('twice', 'Two pickups a week', twice.isEligible ? 'Yes' : 'No',
      h('p', {}, twice.answer, ' ', sourceLink(twice.answerSource)),
      h('p', {}, twice.why, ' The areas are:'),
      h('ul', { class: 'areas' }, twice.areas.map((a) => h('li', {}, h('strong', {}, a.name), h('span', {}, a.bounds), sourceLink(a.source)))),
      h('ul', { class: 'rules' }, twice.rules.map((r) => h('li', {}, r.text))),
      h('p', {}, sourceLink(twice.rules[0].source, `Rules: ${twice.rules[0].source.title}`))),
    row('holidays', 'Holidays and changes', model.holidays[0] ? `Next ${monthDay(model.holidays[0].date)}` : '', holidays(model, choose)),
    row('calendar', 'Add to your calendar', '', calendar(model, actions)),
    row('saved', 'Saved address', model.savedAs ? model.savedAs.label || 'Saved' : 'Not saved', saved(model, actions)),
    row('sources', 'Sources', '', h('ul', { class: 'sources' }, model.sources.map(sourceItem))),
    h('p', { class: 'closures' }, closures.text, ' ', sourceLink(closures.source)));
}

// holidays lists each holiday with what it does to that week's pickups.
function holidays(model, choose) {
  const effect = (holiday) => {
    const week = weekOf(holiday.date);
    const changes = model.pickups.filter((p) => ['moved', 'canceled'].includes(p.state) && week.includes(p.usual?.date ?? p.date));
    return changes.map((p) => (p.state === 'moved' ? `${weekday(p.usual.date)} pickup moves to ${shortDate(p.date)}.` : `No ${weekday(p.date)} pickup.`)).join(' ') || 'No change to your pickups.';
  };
  return [
    h('ul', { class: 'holidays' }, model.holidays.map((holiday) => h('li', {}, h('button', { type: 'button', onclick: () => choose(holiday.date) },
      h('span', { class: 'holiday-date' }, holiday.short),
      h('span', {}, h('strong', {}, holiday.name), h('span', {}, effect(holiday))))))),
    h('p', {}, model.holidayNote),
  ];
}

function calendar(model, actions) {
  const { alarms, alarm, url, webcal, json } = model.calendar;
  const link = h('a', { class: 'button', href: webcal }, 'Subscribe');
  const field = h('input', { id: 'calendar-url', type: 'text', readonly: true, value: url });
  const status = h('p', { class: 'form-status', role: 'status' });
  return [
    h('p', {}, 'Adds every pickup, with holiday changes. Calendar apps refresh on their own schedule, so check here for a same-day closure.'),
    h('div', { class: 'field' }, h('label', { for: 'calendar-alarm' }, 'Reminder the night before'),
      h('select', {
        id: 'calendar-alarm',
        onchange: (e) => {
          const links = actions.setAlarm(e.target.value);
          link.href = links.webcal;
          field.value = links.url;
          status.textContent = 'Links updated. If you already subscribed, subscribe again.';
        },
      }, alarms.map((a) => h('option', { value: a.value, selected: a.value === alarm }, a.label)))),
    link,
    h('div', { class: 'field' }, h('label', { for: 'calendar-url' }, 'Or paste this link into your calendar app'),
      h('div', { class: 'joined' }, field, h('button', {
        type: 'button',
        class: 'button button-quiet',
        onclick: async () => {
          status.textContent = await actions.copy(field) ? 'Copied.' : 'Couldn’t copy. The link is selected, so you can copy it yourself.';
        },
      }, 'Copy'))),
    status,
    h('p', {}, h('a', { href: json }, 'Schedule as JSON')),
  ];
}

function saved(model, actions) {
  const status = h('p', { class: 'form-status', role: 'status' });
  // attempt runs an action that redraws the page, so the focus returns here.
  // It isn't the summary, which the same press of Enter would close.
  const attempt = (action) => {
    ui.focus = '#saved-status';
    if (!action()) {
      ui.focus = null;
      status.textContent = 'This browser didn’t keep the change. Private windows and blocked site data can cause this.';
    }
  };
  if (!model.savedAs) {
    const label = h('input', { id: 'save-label', type: 'text', maxlength: '30', autocomplete: 'off' });
    return [
      h('form', { class: 'field', onsubmit: (e) => {
        e.preventDefault();
        attempt(() => actions.save(label.value.trim()));
      } }, h('label', { for: 'save-label' }, `Name for ${model.address}, like Home (optional)`),
      h('div', { class: 'joined' }, label, h('button', { type: 'submit', class: 'button' }, 'Save'))),
      h('p', { id: 'saved-status', tabindex: '-1' }, 'Not saved. Saved addresses stay in this browser.'),
      status,
    ];
  }
  return [
    h('p', { id: 'saved-status', tabindex: '-1' }, `${model.address} is saved${model.savedAs.label ? ` as ${model.savedAs.label}` : ''} in this browser.`, model.savedAs.isDefault && ' It’s your default.'),
    h('div', { class: 'buttons' },
      !model.savedAs.isDefault && h('button', { type: 'button', class: 'button', onclick: () => attempt(actions.makeDefault) }, 'Make default'),
      h('button', { type: 'button', class: 'button button-quiet', onclick: () => attempt(actions.remove) }, 'Remove')),
    status,
  ];
}
