// The Cards design: one panel that says what to do next and changes with the
// situation, then what's different, the next pickups, and a list that opens
// everything else.

import { h, sourceLink } from '../../dom.js';
import { binIcons, icon, scene, street } from './art.js';

// How many pickups to list before the full year.
const LISTED = 6;

// How far ahead a change is worth pointing out, in days.
const SOON = 7;

const TAGS = {
  moved: 'Moved',
  canceled: 'Canceled',
  suspended: 'Suspended',
  possible: 'May be delayed',
  unknown: 'Unconfirmed',
  rescheduled: 'New date',
};

const isDoubtful = (p) => p.state === 'possible' || p.state === 'unknown';
const isOff = (p) => p.state === 'canceled' || p.state === 'suspended';
const weekday = (day) => day.long.split(',')[0];
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const things = (kinds) => (kinds.length > 0 ? kinds.join(' and ') : 'nothing');
const contents = (kinds) => (kinds.length === 1 ? `${capital(kinds[0])} only` : capital(things(kinds)));

// opened remembers which rows are open when the page is drawn again for the
// same address.
let opened = new Set();
let shownAddress = '';

// Sources

const link = (source, text) => sourceLink(source, [text ?? source.title, icon('external')], { class: 'source' });

function cite(source) {
  return source && h('p', { class: 'cite' }, link(source), source.quote && h('q', {}, source.quote), source.note && h('span', {}, source.note));
}

// because is the reason for a pickup and who says so.
function because(p, model) {
  const { alert, reason } = p;
  return [
    alert && h('p', {}, alert.title ? `City notice: ${alert.title}` : alert.text),
    alert && h('p', { class: 'cite' }, alert.url ? link({ url: alert.url }, 'Read the City’s notice') : link(model.closures.source)),
    h('p', {}, reason.text),
    cite(reason.source),
  ];
}

// The panel

// situation decides what the panel says. Putting bins out tonight comes
// first, then a pickup that won't happen or might not.
function situation(model) {
  const { next, goesOut, missed } = model;
  const suspended = missed.find((p) => p.state === 'suspended');
  const notTonight = 'Nothing goes out tonight.';

  if (goesOut?.isTonight) {
    return {
      state: isDoubtful(next) ? 'possible' : 'tonight',
      about: next,
      headline: `Put out ${things(next.kinds)} tonight`,
      lead: next.alert?.text ?? (next.kinds.length === 1 ? 'Trash only. No recycling with this pickup.' : ''),
    };
  }
  if (suspended) {
    return {
      state: 'suspended',
      about: suspended,
      headline: suspended.away === 0 ? 'Today’s pickup is suspended' : `${weekday(suspended)}’s pickup is suspended`,
      lead: `${notTonight} New date not announced.`,
    };
  }
  if (!next) {
    return { state: 'wait', about: null, headline: 'Nothing goes out tonight', lead: 'No later pickup is listed for this address.' };
  }
  if (isDoubtful(next)) {
    const day = next.away === 0 ? 'Today’s' : `${weekday(next)}’s`;
    return {
      state: 'possible',
      about: next,
      headline: next.state === 'possible' ? `${day} pickup may be delayed` : `${day} pickup may be suspended`,
      lead: next.away === 0 ? next.alert.text : `${notTonight} ${next.alert.text}`,
    };
  }
  if (next.away === 0) {
    return { state: 'today', about: next, headline: 'Pickup is today', lead: `${contents(next.kinds)}.` };
  }
  let when = `on ${goesOut.long}`;
  if (goesOut.away === 1) {
    when = 'tomorrow evening';
  } else if (goesOut.away < 7) {
    when = `${weekday(goesOut)} evening`;
  }
  const goes = next.kinds.length > 1 ? 'go' : 'goes';
  return { state: 'wait', about: next, headline: 'Nothing goes out tonight', lead: `${contents(next.kinds)} ${goes} out ${when}.` };
}

const stop = (label, value, detail) => h('div', { class: 'stop' }, h('dt', {}, label), h('dd', {}, h('strong', {}, value), h('span', {}, detail)));

// times is when to put bins out and when they're picked up.
function times(model, state) {
  const { next, goesOut } = model;
  if (!next) {
    return null;
  }
  // After a suspended pickup, these are for the one that follows.
  const isLater = state === 'suspended';
  let stops = [
    stop(isLater ? 'Next, put out' : 'Put out', goesOut.isTonight ? 'Tonight' : goesOut.short, `From ${goesOut.from}`),
    stop(isLater ? 'Next pickup' : 'Pickup', next.short, `Out by ${goesOut.until}`),
  ];
  if (next.away === 0) {
    const after = model.pickups.find((p) => p.away > 0 && !isOff(p));
    stops = [
      stop('Out by', goesOut.until, 'Today'),
      after && stop('Pickup after this', after.short, contents(after.kinds)),
    ];
  }
  return h('dl', { class: 'times' }, stops[0], stops[1] && h('div', { class: 'times-arrow', 'aria-hidden': 'true' }, icon('arrow')), stops[1]);
}

function whyThen(model) {
  const { next, goesOut } = model;
  return next && h(
    'details',
    { class: 'why' },
    h('summary', {}, `Why ${next.short}?`, icon('chevron', 'chevron')),
    h(
      'div',
      { class: 'why-body' },
      because(next, model),
      h('p', {}, `Bins can go out from ${goesOut.from} the evening before until ${goesOut.until} on pickup day. ${goesOut.note}`),
      h('p', { class: 'cite' }, link(goesOut.source)),
    ),
  );
}

function savedTabs(model, actions) {
  const { saved, savedAs } = model;
  if (saved.length === 0 || (saved.length === 1 && savedAs)) {
    return null;
  }
  return h('nav', { class: 'places', 'aria-label': 'Saved addresses' }, saved.map((a) => h(
    'button',
    { type: 'button', 'aria-current': a.isCurrent && 'true', onclick: () => actions.show(a.id) },
    a.label || a.address,
  )));
}

function panel(model, actions) {
  const { state, about, headline, lead } = situation(model);
  const kinds = about?.kinds ?? [];
  const label = kinds.length > 0 ? `${contents(kinds)}: ${kinds.map((k) => (k === 'trash' ? 'gray trash can' : 'blue recycling bin')).join(' and ')}` : 'No bins';
  return {
    state,
    element: h(
      'section',
      { class: 'panel', 'aria-label': `Next step for ${model.address}` },
      savedTabs(model, actions),
      h('h1', {}, headline),
      lead && h('p', { class: 'lead' }, lead),
      times(model, state),
      whyThen(model),
      h('div', { class: 'picture' }, street(), scene(state, kinds, label)),
    ),
  };
}

// What's different

function dateTile(p) {
  const [month, day] = p.short.split(', ')[1].split(' ');
  return h('span', { class: `tile${isOff(p) ? ' is-off' : ''}`, 'aria-hidden': 'true' }, h('span', {}, month), h('b', {}, day));
}

function noticeTitle(p) {
  switch (p.state) {
    case 'canceled':
      return `No pickup ${p.long}`;
    case 'suspended':
      return `No pickup ${p.long}`;
    case 'possible':
      return `${p.long} may be delayed or suspended`;
    case 'unknown':
      return `${p.long} may still be suspended`;
    default:
      return `Pickup moves to ${p.long}`;
  }
}

// noticeDetail adds to the title without saying it again.
function noticeDetail({ state, alert, reason }) {
  if (alert?.title) {
    return `City notice: ${alert.title}`;
  }
  if (state === 'possible' || state === 'unknown') {
    return '';
  }
  return alert?.text ?? reason.text;
}

function notices(model) {
  const { missed, next, pickups, warning } = model;
  const changed = pickups.filter((p) => p.state !== 'regular' && (missed.includes(p) || p === next || p.away <= SOON));
  const alsoTomorrow = next?.away === 0 && pickups.find((p) => p.away === 1 && !isOff(p) && !changed.includes(p));
  if (changed.length === 0 && !warning && !alsoTomorrow) {
    return null;
  }
  return h(
    'section',
    { class: 'notices', 'aria-labelledby': 'cards-different' },
    h('h2', { id: 'cards-different', class: 'visually-hidden' }, 'What’s different'),
    warning && h('p', { class: 'notice notice-plain' }, icon('alert'), warning),
    alsoTomorrow && h('p', { class: 'notice notice-plain' }, icon('alert'), `There’s another pickup tomorrow, ${alsoTomorrow.long}: ${things(alsoTomorrow.kinds)}.`),
    changed.map((p) => h(
      'details',
      { class: 'notice', 'data-kind': p.state },
      h(
        'summary',
        {},
        dateTile(p),
        h('span', { class: 'notice-text' }, h('strong', {}, noticeTitle(p)), noticeDetail(p) && h('span', {}, noticeDetail(p))),
        icon('chevron', 'chevron'),
      ),
      h(
        'div',
        { class: 'notice-body' },
        p.alert && h('p', {}, p.alert.text),
        p.alert && h('p', { class: 'cite' }, p.alert.url ? link({ url: p.alert.url }, 'Read the City’s notice') : link(model.closures.source)),
        !p.alert && cite(p.reason.source),
      ),
    )),
  );
}

function closureStatus({ closures }) {
  return h(
    'p',
    { class: `checked${closures.isKnown ? '' : ' is-unknown'}` },
    icon(closures.isKnown ? 'check' : 'alert'),
    h('span', {}, closures.text, ' ', link(closures.source, 'Closure alerts')),
  );
}

// The next pickups

const tag = (p) => TAGS[p.state] && h('span', { class: 'tag', 'data-kind': p.state }, TAGS[p.state]);
const collected = (p) => (p.state === 'canceled' ? 'No pickup' : contents(p.kinds));

function upcoming(model, openYear) {
  return h(
    'section',
    { class: 'upcoming', 'aria-labelledby': 'cards-upcoming' },
    h('h2', { id: 'cards-upcoming' }, 'Next pickups'),
    h('ul', { class: 'pickups' }, model.pickups.slice(0, LISTED).map((p) => h('li', {}, h(
      'details',
      { class: 'pickup', name: 'cards-pickup', 'data-kind': p.state },
      h(
        'summary',
        {},
        binIcons(p.kinds),
        h('span', { class: 'pickup-date' }, h('strong', {}, p.short), h('span', {}, collected(p))),
        tag(p) ?? h('span', { class: 'pickup-away' }, capital(p.relative)),
        icon('chevron', 'chevron'),
      ),
      h('div', { class: 'pickup-body' }, because(p, model)),
    )))),
    h('button', { type: 'button', class: 'quiet', onclick: openYear }, 'See the full year', icon('arrow')),
  );
}

// Everything else, in rows that open

function row(id, name, title, value, ...body) {
  const details = h(
    'details',
    { class: 'row', open: opened.has(id), ontoggle: () => (details.open ? opened.add(id) : opened.delete(id)) },
    h('summary', {}, icon(name, 'row-icon'), h('span', { class: 'row-title' }, title), h('span', { class: 'row-value' }, value), icon('chevron', 'chevron')),
    h('div', { class: 'row-body' }, ...body),
  );
  return details;
}

function normalRow({ normal }) {
  const { first, second } = normal;
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const on = (i) => [first, second].find((d) => d?.index === i);
  return row(
    'normal',
    'week',
    'Normal schedule',
    second ? `${first.name}, ${second.name}` : first.name,
    h('div', { class: 'strip', 'aria-hidden': 'true' }, days.map((name, i) => h(
      'span',
      { class: on(i) ? 'is-on' : null },
      name.slice(0, 3),
      on(i) && binIcons(on(i).kinds, true),
    ))),
    h(
      'ul',
      { class: 'plain' },
      [first, second].filter(Boolean).map((d) => h('li', {}, h('strong', {}, d.name), `: ${contents(d.kinds).toLowerCase()}`)),
    ),
    h('p', { class: 'cite' }, link(normal.record)),
    h('p', { class: 'cite' }, link(normal.lookup)),
  );
}

function twiceRow({ twice }) {
  // Several areas and rules come from the same notice, which is linked once.
  const cited = [...new Set([...twice.areas, ...twice.rules].map((x) => x.source))];
  const number = (source) => h('sup', {}, String(cited.indexOf(source) + 1));
  return row(
    'twice',
    'twice',
    'Two pickups a week',
    twice.isEligible ? 'Yes' : 'No',
    h('p', {}, twice.answer),
    h('p', { class: 'cite' }, link(twice.answerSource)),
    h('h3', {}, 'Who gets two'),
    h('p', {}, twice.why),
    h('ul', { class: 'areas' }, twice.areas.map((a) => h('li', {}, h('strong', {}, a.name, number(a.source)), h('span', {}, a.bounds)))),
    h('h3', {}, 'Rules for the second pickup'),
    h('ul', { class: 'bulleted' }, twice.rules.map((r) => h('li', {}, r.text, number(r.source)))),
    h('ol', { class: 'cited' }, cited.map((s) => h('li', {}, link(s)))),
  );
}

function yearRow(model) {
  const { pickups } = model;
  const monthName = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' });
  const months = new Map();
  for (const p of pickups) {
    const key = p.date.slice(0, 7);
    months.set(key, [...months.get(key) ?? [], p]);
  }
  const day = (p) => [h('span', { class: 'year-day' }, p.short.split(',')[0], ' ', h('b', {}, String(Number(p.date.slice(8))))), binIcons(p.kinds), h('span', { class: 'visually-hidden' }, collected(p))];
  return row(
    'year',
    'year',
    'Full year',
    pickups.length > 0 ? `To ${monthName.format(Date.parse(pickups.at(-1).date))}` : 'None listed',
    h('div', { class: 'year' }, [...months].map(([key, list]) => h(
      'section',
      {},
      h('h3', {}, monthName.format(Date.parse(`${key}-01`))),
      h('ul', {}, list.map((p) => h('li', {}, p.state === 'regular'
        ? h('div', { class: 'year-line' }, day(p))
        : h('details', {}, h('summary', { class: 'year-line' }, day(p), tag(p), icon('chevron', 'chevron')), h('div', { class: 'year-body' }, because(p, model)))))),
    ))),
  );
}

function holidaysRow({ holidays, holidayNote, sources }) {
  const source = sources.find((s) => s.url.includes('city-holidays'));
  return row(
    'holidays',
    'flag',
    'City holidays',
    holidays.length > 0 ? `Next: ${holidays[0].short}` : 'None listed',
    h('ul', { class: 'pairs' }, holidays.map((d) => h('li', {}, h('span', {}, d.short), h('strong', {}, d.name)))),
    h('p', {}, holidayNote),
    source && h('p', { class: 'cite' }, link(source)),
  );
}

function calendarRow({ calendar }, actions) {
  const label = (value) => calendar.alarms.find((a) => a.value === value)?.label ?? '';
  const shown = (value) => (value === 'off' ? 'No reminder' : `Reminder at ${label(value)}`);
  const subscribe = h('a', { class: 'primary', href: calendar.webcal }, 'Add to calendar');
  const url = h('input', { id: 'cards-url', type: 'text', readonly: true, value: calendar.url });
  const json = h('a', { class: 'source', href: calendar.json }, 'Schedule as JSON');
  const status = h('p', { class: 'said', role: 'status' });
  const details = row(
    'calendar',
    'bell',
    'Calendar and reminder',
    shown(calendar.alarm),
    h(
      'div',
      { class: 'field' },
      h('label', { for: 'cards-alarm' }, 'Remind me the evening before at'),
      h('select', {
        id: 'cards-alarm',
        onchange: (e) => {
          const links = actions.setAlarm(e.target.value);
          subscribe.href = links.webcal;
          url.value = links.url;
          json.href = links.json;
          details.querySelector('.row-value').textContent = shown(e.target.value);
          status.textContent = 'Link updated. If you already subscribed, subscribe again to change the reminder.';
        },
      }, calendar.alarms.map((a) => h('option', { value: a.value, selected: a.value === calendar.alarm }, a.label))),
    ),
    subscribe,
    h('div', { class: 'field' }, h('label', { for: 'cards-url' }, 'Or paste this link into your calendar app'), h(
      'div',
      { class: 'joined' },
      url,
      h('button', {
        type: 'button',
        onclick: async () => {
          status.textContent = await actions.copy(url) ? 'Link copied.' : 'The link is selected. Copy it from here.';
        },
      }, 'Copy'),
    )),
    status,
    h('p', { class: 'small' }, 'Calendars update on their own schedule, so check here for closures.'),
    h('p', { class: 'cite' }, json),
  );
  return details;
}

function savedRow(model, actions, redrawn) {
  const { saved, savedAs, address } = model;
  const status = h('p', { class: 'said', role: 'status' });
  // A change that's kept redraws the page, so the focus is put back here.
  const change = (act) => () => {
    if (act()) {
      redrawn();
    } else {
      status.textContent = 'This browser didn’t save the change. Private windows and some settings block it.';
    }
  };
  const name = h('input', { id: 'cards-label', type: 'text', maxlength: 40, autocomplete: 'off', placeholder: 'Home' });
  const save = change(() => actions.save(name.value.trim()));
  let value = 'Not saved';
  if (savedAs) {
    value = savedAs.label || 'Saved';
  }
  return row(
    'saved',
    'pin',
    'Saved addresses',
    value,
    savedAs
      ? [
        h('p', {}, h('strong', {}, savedAs.label || address), savedAs.isDefault ? ' is saved, and opens first.' : ' is saved.'),
        h(
          'div',
          { class: 'buttons' },
          !savedAs.isDefault && h('button', { type: 'button', onclick: change(() => actions.makeDefault()) }, 'Make default'),
          h('button', { type: 'button', onclick: change(() => actions.remove()) }, 'Remove'),
        ),
      ]
      : h(
        'form',
        { class: 'field', onsubmit: (e) => { e.preventDefault(); save(); } },
        h('label', { for: 'cards-label' }, `Name for ${address} (optional)`),
        h('div', { class: 'joined' }, name, h('button', { type: 'submit' }, 'Save')),
      ),
    status,
    saved.some((a) => !a.isCurrent) && [
      h('h3', {}, 'Switch to'),
      h('ul', { class: 'switch' }, saved.filter((a) => !a.isCurrent).map((a) => h('li', {}, h(
        'button',
        { type: 'button', onclick: () => actions.show(a.id) },
        h('span', {}, a.label && h('strong', {}, a.label), a.address),
        icon('arrow'),
      )))),
    ],
    h('p', { class: 'small' }, 'Saved only in this browser.'),
  );
}

function sourcesRow({ sources }) {
  return row(
    'sources',
    'source',
    'Sources',
    `${sources.length} listed`,
    h('ul', { class: 'sources' }, sources.map((s) => h('li', {}, cite(s)))),
  );
}

export function render(root, model, actions) {
  if (model.address !== shownAddress) {
    shownAddress = model.address;
    opened = new Set();
  }
  const year = yearRow(model);
  const openYear = () => {
    year.open = true;
    year.querySelector('summary').focus({ preventScroll: true });
    year.scrollIntoView({ block: 'start' });
  };
  // Saving draws the page again, which replaces this root's children first.
  const refocus = () => root.querySelector('.row-saved summary')?.focus({ preventScroll: true });
  const saved = savedRow(model, actions, refocus);
  saved.classList.add('row-saved');

  const { state, element } = panel(model, actions);
  root.replaceChildren(
    h(
      'div',
      { class: 'stage', 'data-state': state },
      h('div', { class: 'stage-inner' }, element, h('div', { class: 'sheet' }, notices(model), closureStatus(model), upcoming(model, openYear))),
    ),
    h(
      'div',
      { class: 'more' },
      h('section', { 'aria-labelledby': 'cards-schedule' }, h('h2', { id: 'cards-schedule' }, 'Your schedule'), h('div', { class: 'rows' }, normalRow(model), twiceRow(model), holidaysRow(model), year)),
      h('section', { 'aria-labelledby': 'cards-tools' }, h('h2', { id: 'cards-tools' }, 'Reminders and sources'), h('div', { class: 'rows' }, calendarRow(model, actions), saved, sourcesRow(model))),
    ),
  );
}
