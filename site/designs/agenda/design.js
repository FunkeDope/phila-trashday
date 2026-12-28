// Agenda: the answer and the standing facts in a side panel, next to a
// timeline of the weeks ahead. On a phone the panel's sections and the
// timeline are tabs under the answer.

import { h, sourceLink } from '../../dom.js';
import { addDays, shortDate, weekOf } from '../../model.js';
import { bin, icon } from './icons.js';

// How many weeks to list before "Show the full year".
const WEEKS = 9;

const TABS = [['upcoming', 'Upcoming'], ['normal', 'Normal week'], ['calendar', 'Calendar'], ['saved', 'Saved']];

// The height of the bar that stays at the top on a phone. It's in style.css too.
const SUMMARY = 48;

const NARROW = window.matchMedia('(max-width: 899px)');

// What the person has chosen, which has to survive a redraw.
const ui = { address: '', tab: 'upcoming', filter: 'all', isFull: false, focus: '' };

// stop ends what the last render left watching the page.
let stop = () => {};

const list = (kinds) => (kinds.length > 1 ? `${kinds[0]} and ${kinds[1]}` : kinds[0]);
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const weekday = (short) => short.split(', ')[0];
const monthDay = (short) => short.split(', ')[1];
const isHappening = (p) => p.state !== 'canceled' && p.state !== 'suspended';

function range(from, to) {
  const [start, end] = [from, to].map((d) => monthDay(shortDate(d)));
  return start.split(' ')[0] === end.split(' ')[0] ? `${start} – ${end.split(' ')[1]}` : `${start} – ${end}`;
}

// changeText says what's different about a pickup, to go beside its date.
function changeText(p) {
  if (p.state === 'canceled') {
    return 'Second pickup canceled';
  }
  if (p.alert) {
    return p.usual ? `${p.alert.text} It was ${p.usual.short}.` : p.alert.text;
  }
  return `Moved from ${p.usual.short}`;
}

function changeIcon(p) {
  if (!isHappening(p)) {
    return icon('none');
  }
  return icon(p.usual ? 'moved' : 'alert');
}

function external(source, text) {
  return sourceLink(source, [text ?? source.title, icon('external')].flat(), { class: 'source' });
}

// reasons explains some pickups, naming each source once. alerts is where the
// City's notices come from, for a notice with no page of its own.
function reasons(pickups, alerts) {
  const notices = pickups.map((p) => p.alert).filter(Boolean);
  const alert = notices.find((a) => a.title);
  // A closed regular day is explained by its notice, not by being regular.
  const isClosed = (p) => p.alert && !p.usual;
  const cited = pickups.map((p) => (isClosed(p) ? null : p.reason.source));
  if (alert?.url) {
    cited.unshift({ title: 'Read the notice', url: alert.url });
  } else if (notices.length > 0) {
    cited.unshift(alerts);
  }
  const sources = new Map(cited.filter(Boolean).map((s) => [s.url, s]));
  return [
    pickups.map((p) => h('p', {}, h('strong', {}, p.short), ' ', isClosed(p) ? p.alert.text : p.reason.text)),
    alert && h('p', {}, 'City notice: ', alert.title),
    h('p', { class: 'source-list' }, [...sources.values()].map((s) => external(s))),
  ];
}

// The answer

function headline({ next, goesOut, missed, pickups }) {
  if (goesOut?.isTonight) {
    return 'Set out tonight';
  }
  if (missed.some((p) => p.away === 1)) {
    return 'Don’t set out tonight';
  }
  if (!next) {
    return 'No pickup scheduled';
  }
  if (next.away === 0) {
    // Tomorrow's could be next to today's when one has been moved.
    return pickups.some((p) => p.away === 1 && isHappening(p)) ? 'Pickups today and tomorrow' : 'Pickup today';
  }
  return 'Nothing tonight';
}

function tile(kind, isOut) {
  const name = isOut ? capital(kind) : `No ${kind}`;
  return h('li', { class: `tile tile-${kind}${isOut ? '' : ' tile-off'}` }, bin(kind), name);
}

function board({ next, goesOut, pickups }) {
  const hasTomorrow = pickups.some((p) => p.away === 1 && isHappening(p));
  const row = (label, value, extra) => h('div', { class: 'board-row' }, h('dt', {}, label), h('dd', {}, h('strong', {}, value), extra && h('span', {}, extra)));
  const hours = `${goesOut.from} – ${goesOut.until}`;
  let out = row('Set out', goesOut.isTonight ? 'Tonight' : goesOut.short, hours);
  if (next.away === 0) {
    out = row('Set out', `By ${goesOut.until}`, 'today');
  }
  return h(
    'dl',
    { class: 'board' },
    out,
    row('Pickup', next.short, next.relative),
    // Tonight they're too big to miss, but a glance at them on any other day
    // would say the opposite of the headline.
    !goesOut.isTonight && row('Bins', next.kinds.map((kind) => h('span', { class: 'board-bin' }, bin(kind), capital(kind))), next.kinds.length === 1 && 'only'),
    next.away === 0 && !hasTomorrow && row('Tonight', 'Nothing to set out'),
  );
}

function answer(model, thisWeek) {
  const { next, goesOut, closures } = model;
  // Whatever stands between now and the next pickup, and the rest of the week.
  const changes = model.pickups.filter((p) => p.state !== 'regular' && (model.missed.includes(p) || p === next || thisWeek.pickups.includes(p)));
  const isRegular = next?.state === 'regular';
  return h(
    'section',
    { class: `answer${goesOut?.isTonight ? ' is-tonight' : ''}`, 'aria-labelledby': 'agenda-address' },
    model.warning && h('p', { class: 'warning' }, icon('alert'), model.warning),
    h(
      'div',
      { class: 'address-row' },
      h('h1', { id: 'agenda-address' }, model.address),
      h('button', { type: 'button', class: `save-jump${model.savedAs ? ' is-saved' : ''}`, onclick: () => jumpToSaved() }, icon('bookmark'), model.savedAs ? model.savedAs.label || 'Saved' : 'Save'),
    ),
    h('p', { class: 'headline' }, headline(model)),
    goesOut?.isTonight && h('ul', { class: 'tiles', 'aria-label': 'What goes out' }, ['trash', 'recycling'].map((kind) => tile(kind, next.kinds.includes(kind)))),
    next && board(model),
    changes.length > 0 && h(
      'details',
      { class: 'changes' },
      h(
        'summary',
        {},
        h('span', { class: 'change-lines' }, changes.map((p) => h('span', { class: 'change-line' }, changeIcon(p), h('span', {}, h('strong', {}, p.short), ' ', changeText(p))))),
        h('span', { class: 'more' }, 'Why?', icon('chevron')),
      ),
      h('div', { class: 'explain' }, reasons(changes, closures.source)),
    ),
    next && h(
      'details',
      { class: 'basis' },
      h('summary', {}, isRegular ? [icon('check'), next.reason.text.replace(/\.$/, '')] : 'Set-out hours', h('span', { class: 'more' }, isRegular ? 'Why?' : 'Rules', icon('chevron'))),
      h(
        'div',
        { class: 'explain' },
        isRegular && next.reason.source && h('p', {}, h('strong', {}, 'Pickup day.'), ' ', external(next.reason.source)),
        h('p', {}, h('strong', {}, `Set-out hours, ${goesOut.from} to ${goesOut.until}.`), ' ', goesOut.note, goesOut.note && ' ', goesOut.source.note),
        h('p', { class: 'source-list' }, external(goesOut.source)),
      ),
    ),
    h('p', { class: `closures${closures.isKnown ? '' : ' is-unknown'}` }, icon(closures.isKnown ? 'check' : 'alert'), h('span', {}, closures.text)),
  );
}

// The timeline

// weeksOf groups pickups and holidays into weeks, Sunday to Saturday. A
// pickup stays with the week it was meant for, so Thanksgiving's Sunday
// pickup is under Thanksgiving, unless that week is over.
function weeksOf({ pickups, holidays, today, next }) {
  const weeks = new Map();
  const first = weekOf(today)[0];
  const weekFor = (date) => {
    const days = weekOf(date < today ? today : date);
    if (!weeks.has(days[0])) {
      weeks.set(days[0], { start: days[0], end: days[6], pickups: [], holidays: [], isThis: days[0] === first });
    }
    return weeks.get(days[0]);
  };
  weekFor(today);
  for (const p of pickups) {
    const week = weekFor(p.usual && p.usual.date < p.date ? p.usual.date : p.date);
    week.pickups.push(p);
    week.end = p.date > week.end ? p.date : week.end;
  }
  for (const holiday of holidays) {
    weekFor(holiday.date).holidays.push(holiday);
  }
  const sorted = [...weeks.values()].sort((a, b) => a.start.localeCompare(b.start));
  for (const week of sorted) {
    week.changes = week.pickups.filter((p) => p.state !== 'regular');
    week.hasNext = week.pickups.includes(next);
    week.isNext = week.start === addDays(first, 7);
  }
  return sorted;
}

function dateLabel(day) {
  if (day.away === 0 || day.away === 1) {
    return h('time', { datetime: day.date }, h('strong', {}, capital(day.relative)), h('span', {}, day.short));
  }
  return h('time', { datetime: day.date }, h('strong', {}, weekday(day.short)), h('span', {}, monthDay(day.short)));
}

function entry(day, name, node, ...body) {
  return h('li', { class: `entry entry-${name}` }, day ? dateLabel(day) : h('span', {}), h('span', { class: 'node' }, icon(node)), h('div', { class: 'entry-body' }, body));
}

const goods = (kinds) => h('span', { class: 'goods' }, kinds.map((kind) => bin(kind)), h('span', {}, capital(list(kinds))));

function pickupEntry(p) {
  if (!isHappening(p)) {
    return entry(p, 'off', 'none', h('p', { class: 'entry-title' }, changeText(p)));
  }
  const isChanged = p.state !== 'regular';
  return entry(
    p,
    isChanged ? 'changed' : 'pickup',
    'truck',
    h('p', { class: 'entry-title' }, 'Pickup', goods(p.kinds)),
    isChanged && h('p', { class: 'entry-change' }, changeIcon(p), changeText(p)),
  );
}

function whyEntry(day, name, node, title, note, pickups, alerts) {
  return entry(day, name, node, h(
    'details',
    { class: 'why' },
    h('summary', {}, h('span', {}, h('span', { class: 'entry-title' }, title), h('span', { class: 'entry-note' }, note)), h('span', { class: 'more' }, 'Why?', icon('chevron'))),
    h('div', { class: 'explain' }, reasons(pickups, alerts)),
  ));
}

// entries lists what happens in a week, in order.
function entries(week, model) {
  const { goesOut, next, today, pickups } = model;
  const rows = [];
  const add = (date, order, row) => rows.push({ date, order, row });

  if (week.isThis && !week.pickups.some((p) => p.away === 0) && goesOut?.date !== today) {
    const isOver = !week.pickups.some(isHappening);
    add(today, 0, entry(
      { date: today, short: shortDate(today), away: 0, relative: 'today' },
      'today entry-now',
      'today',
      h('p', { class: 'entry-title' }, pickups.length > 0 ? 'Nothing to set out' : 'No pickups listed'),
      isOver && next && h('p', { class: 'entry-note' }, `Next pickup ${next.short}`),
    ));
  }
  week.pickups.forEach((p) => add(p.date, 1, pickupEntry(p)));
  if (week.hasNext && goesOut.away >= 0) {
    add(goesOut.date, 3, entry(
      goesOut,
      goesOut.isTonight ? 'out entry-now' : 'out',
      'out',
      h('p', { class: 'entry-title' }, 'Set out', goods(next.kinds)),
      h('p', { class: 'entry-note' }, `From ${goesOut.from}, by ${goesOut.until} ${weekday(next.short)}`),
    ));
  }

  const alerted = week.changes.filter((p) => p.alert);
  if (alerted.length > 0) {
    const { title } = alerted.find((p) => p.alert.title)?.alert ?? {};
    add(alerted[0].date, 2, whyEntry(null, 'notice', 'alert', title || 'City notice', title ? 'City notice' : '', alerted, model.closures.source));
  }
  let forHoliday = week.changes.filter((p) => !p.alert);
  for (const holiday of week.holidays) {
    if (forHoliday.length > 0) {
      add(holiday.date, 2, whyEntry(holiday, 'holiday', 'flag', holiday.name, 'City holiday', forHoliday));
      forHoliday = [];
    } else {
      add(holiday.date, 2, entry(holiday, 'holiday', 'flag', h('p', { class: 'entry-title' }, holiday.name), h('p', { class: 'entry-note' }, 'City holiday')));
    }
  }
  if (forHoliday.length > 0) {
    // The holiday has passed, so it isn't listed any more.
    add(forHoliday[0].date, 2, whyEntry(null, 'holiday', 'flag', 'Holiday week', '', forHoliday));
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order).map(({ row }) => row);
}

function weekItem(week, model) {
  const dates = range(week.start, week.end);
  let name = dates;
  if (week.isThis || week.isNext) {
    name = week.isThis ? 'This week' : 'Next week';
  }
  if (!week.isThis && !week.hasNext && week.changes.length === 0) {
    return h(
      'li',
      { class: 'week week-quiet' },
      h('h3', {}, name),
      h(
        'ul',
        { class: 'days' },
        week.pickups.map((p) => h('li', {}, h('span', {}, h('strong', {}, weekday(p.short)), ' ', h('span', { class: 'month' }, monthDay(p.short).split(' ')[0]), ` ${monthDay(p.short).split(' ')[1]}`), p.kinds.map((kind) => bin(kind)), h('span', { class: 'visually-hidden' }, list(p.kinds)))),
        week.holidays.map((holiday) => h('li', { class: 'day-holiday' }, icon('flag'), h('span', {}, `${holiday.name}, ${weekday(holiday.short)}`))),
        week.pickups.length === 0 && h('li', {}, 'No pickup listed'),
      ),
    );
  }
  const count = week.changes.length;
  return h(
    'li',
    { class: `week week-open${count > 0 ? ' week-changed' : ''}` },
    h(
      'div',
      { class: 'week-head' },
      h('h3', {}, name),
      name !== dates && h('span', { class: 'week-dates' }, dates),
      count > 0 && h('span', { class: 'week-count' }, count === 1 ? '1 change' : `${count} changes`),
    ),
    h('ol', { class: 'entries' }, entries(week, model)),
  );
}

function upcoming(model, weeks) {
  const changed = weeks.filter((week) => week.changes.length > 0);
  const items = h('ol', { class: 'weeks' });
  const more = h('button', { type: 'button', class: 'button more-weeks', onclick: () => {
    ui.isFull = !ui.isFull;
    draw();
  } });
  const filters = [['all', 'All'], ['changes', `Changes only (${changed.length})`]].map(([value, label]) => h('button', {
    type: 'button',
    'data-filter': value,
    onclick: () => {
      ui.filter = value;
      draw();
    },
  }, label));

  function draw() {
    const matching = ui.filter === 'all' ? weeks : changed;
    const shown = ui.filter === 'all' && !ui.isFull ? matching.slice(0, WEEKS) : matching;
    items.replaceChildren(...shown.map((week) => weekItem(week, model)));
    if (shown.length === 0) {
      items.append(h('li', { class: 'empty' }, 'No changes are listed for the next year.'));
    }
    more.hidden = ui.filter !== 'all' || weeks.length <= WEEKS;
    more.textContent = ui.isFull ? 'Show fewer weeks' : 'Show the full year';
    filters.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.filter === ui.filter)));
  }
  draw();

  return [
    h('div', { class: 'toolbar' }, h('h2', { id: 'agenda-h-upcoming' }, 'Upcoming'), h('div', { class: 'segments', role: 'group', 'aria-label': 'Show' }, filters)),
    items,
    more,
    h('p', { class: 'fine' }, model.holidayNote),
    h('p', { class: 'fine' }, external(model.normal.lookup, 'Check the City’s own lookup')),
  ];
}

// The side panel's sections

function fact(label, value, ...body) {
  return h('details', { class: 'fact' }, h('summary', {}, h('span', {}, label), h('span', { class: 'fact-value' }, value), icon('chevron')), h('div', { class: 'explain' }, body));
}

function normalWeek({ normal, twice, holidays, sources }) {
  const days = [normal.first, normal.second].filter(Boolean).sort((a, b) => a.index - b.index);
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return [
    h('h2', { id: 'agenda-h-normal' }, 'Normal week'),
    h('div', { class: 'diagram', 'aria-hidden': 'true' }, names.map((name, i) => {
      const day = days.find((d) => d.index === i);
      return h('div', { class: day ? 'is-pickup' : '' }, h('span', {}, name), h('span', { class: 'diagram-bins' }, day?.kinds.map((kind) => bin(kind))));
    })),
    h('ul', { class: 'normal-days' }, days.map((day) => h('li', {}, h('strong', {}, day.name), ` ${list(day.kinds)}${day === normal.second ? ' only' : ''}`))),
    h(
      'div',
      { class: 'facts' },
      fact(
        'Two pickups a week',
        twice.isEligible ? 'Yes' : 'No',
        h('p', {}, twice.answer),
        h('p', { class: 'source-list' }, external(twice.answerSource)),
        h('h3', {}, 'Where there are two'),
        h('p', {}, twice.why),
        h('ul', { class: 'areas' }, twice.areas.map((area) => h('li', {}, h('strong', {}, area.name), h('span', {}, area.bounds)))),
        h('h3', {}, 'Rules'),
        h('ul', { class: 'rules' }, twice.rules.map((rule) => h('li', {}, rule.text))),
        h('p', { class: 'source-list' }, [...new Map([...twice.areas, ...twice.rules].map(({ source }) => [source.url, source])).values()].map((s) => external(s))),
      ),
      fact(
        'City holidays',
        holidays.length > 0 ? `Next ${holidays[0].short}` : 'None listed',
        h('ul', { class: 'holidays' }, holidays.map((holiday) => h('li', {}, h('span', {}, holiday.short), holiday.name))),
      ),
      fact(
        'Sources',
        String(sources.length),
        h('ul', { class: 'sources' }, sources.map((source) => h('li', {}, external(source), source.quote && h('q', {}, source.quote), source.note && h('p', {}, source.note)))),
      ),
    ),
  ];
}

function calendar(model, actions) {
  const { calendar: links } = model;
  const status = h('p', { class: 'status', role: 'status' });
  const url = h('input', { id: 'agenda-url', type: 'text', readonly: true, value: links.url, 'aria-label': 'Calendar link' });
  const subscribe = h('a', { class: 'button button-main', href: links.webcal }, 'Add to calendar');
  const json = h('a', { class: 'source', href: links.json }, 'Schedule as JSON');
  const alarm = h('select', {
    id: 'agenda-alarm',
    'aria-label': 'Reminder the evening before',
    onchange: () => {
      const changed = actions.setAlarm(alarm.value);
      url.value = changed.url;
      subscribe.href = changed.webcal;
      json.href = changed.json;
      status.textContent = 'Link updated. Add it again to change the reminder in your calendar.';
    },
  }, links.alarms.map(({ value, label }) => h('option', { value, selected: value === links.alarm }, value === 'off' ? label : `${label} reminder`)));
  const copy = h('button', {
    type: 'button',
    class: 'button',
    onclick: async () => {
      status.textContent = await actions.copy(url) ? 'Link copied.' : 'Copying was blocked. The link is selected, so copy it from there.';
    },
  }, 'Copy');
  return [
    h('div', { class: 'panel-head' }, h('h2', { id: 'agenda-h-calendar' }, 'Calendar'), h('p', {}, 'Reminders come the evening before')),
    h('div', { class: 'field-row' }, alarm, subscribe),
    status,
    fact(
      'Use a link instead',
      '',
      h('div', { class: 'copy-row' }, url, copy),
      h('p', {}, 'For calendar apps that subscribe by address.'),
      h('p', {}, 'Calendar apps refresh on their own schedule, so check here for a same-day closure.'),
      h('p', {}, json),
    ),
  ];
}

function saved(model, actions) {
  const status = h('p', { class: 'status', role: 'status' });
  // A redraw replaces the button that was pressed, so focus goes to the
  // heading of the section it was in.
  const change = (act) => {
    ui.focus = 'agenda-h-saved';
    if (!act()) {
      ui.focus = '';
      status.textContent = 'This browser didn’t keep the change.';
    }
  };
  const label = h('input', { id: 'agenda-label', type: 'text', maxlength: '30', placeholder: 'Label, like Home', 'aria-label': 'Label (optional)' });
  const { savedAs } = model;
  return [
    h('h2', { id: 'agenda-h-saved', tabindex: '-1' }, 'Saved addresses'),
    model.saved.length > 0 && h('ul', { class: 'saved' }, model.saved.map((a) => h('li', {}, h(
      'button',
      { type: 'button', 'aria-current': a.isCurrent && 'true', onclick: () => !a.isCurrent && actions.show(a.id) },
      h('strong', {}, a.label || a.address),
      a.label && h('span', {}, a.address),
      a.isDefault && h('span', { class: 'saved-mark' }, 'Default'),
    )))),
    savedAs
      ? h(
        'div',
        { class: 'saved-actions' },
        !savedAs.isDefault && h('button', { type: 'button', class: 'button', onclick: () => change(() => actions.makeDefault()) }, 'Make default'),
        h('button', { type: 'button', class: 'button', onclick: () => change(() => actions.remove()) }, `Remove ${savedAs.label || 'this address'}`),
      )
      : h('form', {
        class: 'copy-row',
        onsubmit: (e) => {
          e.preventDefault();
          change(() => actions.save(label.value));
        },
      }, label, h('button', { type: 'submit', class: 'button' }, 'Save')),
    status,
    h('p', { class: 'fine' }, 'Kept in this browser. The default opens first.'),
  ];
}

// The page

let jumpToSaved = () => {};

export function render(root, model, actions) {
  stop();
  if (ui.address !== model.address) {
    Object.assign(ui, { address: model.address, tab: 'upcoming', filter: 'all', isFull: false });
  }
  const weeks = weeksOf(model);
  const panels = {
    upcoming: upcoming(model, weeks), normal: normalWeek(model), calendar: calendar(model, actions), saved: saved(model, actions),
  };
  for (const [id] of TABS) {
    panels[id] = h('section', { class: `panel panel-${id}`, id: `agenda-${id}` }, panels[id]);
  }
  const tabs = TABS.map(([id, name]) => h('button', {
    type: 'button', role: 'tab', id: `agenda-tab-${id}`, 'aria-controls': `agenda-${id}`, onclick: () => select(id),
  }, name));
  const tablist = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Schedule', onkeydown: onKey }, tabs);
  const top = answer(model, weeks[0]);
  const summary = h(
    'div',
    { class: 'summary', 'aria-hidden': 'true', hidden: true },
    h('strong', {}, headline(model)),
    model.next && h('span', {}, `Pickup ${model.next.short}`, model.next.kinds.map((kind) => bin(kind))),
  );
  const side = h('div', { class: 'side' }, top, tablist, panels.normal, panels.calendar, panels.saved);

  // The sections are only tabs on a phone. Elsewhere they're all shown, as
  // plain sections with their own headings.
  function layOut() {
    for (const [i, [id]] of TABS.entries()) {
      const isChosen = ui.tab === id;
      const panel = panels[id];
      tabs[i].setAttribute('aria-selected', String(isChosen));
      tabs[i].tabIndex = isChosen ? 0 : -1;
      panel.hidden = NARROW.matches && !isChosen;
      panel.setAttribute('aria-labelledby', NARROW.matches ? `agenda-tab-${id}` : `agenda-h-${id}`);
      if (NARROW.matches) {
        panel.setAttribute('role', 'tabpanel');
      } else {
        panel.removeAttribute('role');
      }
    }
    pin();
  }

  function select(id) {
    ui.tab = id;
    layOut();
    // Start a newly chosen section at its top, not wherever the last was.
    const past = top.getBoundingClientRect().bottom - SUMMARY;
    if (past < 0) {
      window.scrollBy({ top: past, behavior: 'instant' });
    }
  }

  function onKey(e) {
    const at = TABS.findIndex(([id]) => id === ui.tab);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1 + TABS.length, Home: 0, End: TABS.length - 1 }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      select(TABS[to % TABS.length][0]);
      tabs[to % TABS.length].focus();
    }
  }

  // Next to a long timeline the side panel stays in view if it fits in the
  // window, and otherwise only the answer does. An answer with so much opened
  // that it would cover the sections below it scrolls away like the rest,
  // unless it's already being read from further down the page.
  function pin() {
    const fits = [...side.children].reduce((sum, child) => sum + child.offsetHeight, 0) <= window.innerHeight;
    const isDown = window.scrollY > side.offsetTop;
    const isShort = top.offsetHeight < window.innerHeight * 0.48;
    side.classList.toggle('is-pinned', fits);
    top.classList.toggle('is-pinned', !fits && (isShort || (isDown && top.classList.contains('is-pinned'))));
  }

  jumpToSaved = () => {
    if (NARROW.matches) {
      select('saved');
    }
    const target = panels.saved.querySelector('#agenda-label') ?? panels.saved.querySelector('h2');
    target.focus();
  };

  root.replaceChildren(h('div', { class: 'agenda' }, summary, side, panels.upcoming));

  const sizes = new ResizeObserver(pin);
  [top, panels.normal, panels.calendar, panels.saved].forEach((section) => sizes.observe(section));
  const views = new IntersectionObserver(([{ isIntersecting, boundingClientRect }]) => {
    summary.hidden = isIntersecting || boundingClientRect.top > 0;
  }, { rootMargin: `-${SUMMARY}px 0px 0px` });
  views.observe(top);
  NARROW.addEventListener('change', layOut);
  window.addEventListener('resize', pin);
  stop = () => {
    sizes.disconnect();
    views.disconnect();
    NARROW.removeEventListener('change', layOut);
    window.removeEventListener('resize', pin);
  };
  layOut();

  if (ui.focus) {
    document.getElementById(ui.focus)?.focus();
    ui.focus = '';
  }
}
