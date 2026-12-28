// Lays out an address's schedule with Bootstrap's standard components.

import { h, sourceLink } from './dom.js';

const ROWS = 8;

const upperFirst = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const kindsText = (kinds) => (kinds.length > 0 ? upperFirst(kinds.join(' and ')) : '');
const isOff = (p) => p.state === 'canceled' || p.state === 'suspended';

function headline({ next, goesOut }) {
  if (!next) {
    return h('p', { class: 'fs-4' }, 'No upcoming pickup.');
  }
  let setOut = `Put it out ${goesOut.long} after ${goesOut.from}, or by ${goesOut.until} on pickup day.`;
  if (goesOut.isTonight) {
    setOut = `Put it out tonight after ${goesOut.from}, or by ${goesOut.until} tomorrow.`;
  } else if (next.away === 0) {
    setOut = `It has to be out by ${goesOut.until}.`;
  }
  return h(
    'div',
    { class: 'mb-3' },
    h('p', { class: 'mb-1 text-body-secondary' }, 'Next pickup'),
    h('p', { class: 'fs-2 fw-semibold lh-sm mb-1' }, next.long),
    h('p', { class: 'mb-0' }, `${kindsText(next.kinds)}, ${next.relative}. ${setOut}`),
  );
}

// changeText says what's different about a pickup, in a few words.
function changeText(pickup) {
  if (pickup.alert) {
    return pickup.alert.text;
  }
  if (pickup.state === 'canceled') {
    return 'No pickup (holiday week)';
  }
  return pickup.usual ? `Moved from ${pickup.usual.short}` : '';
}

function notices({ next, missed, closures, warning }) {
  const list = missed.map((p) => h('p', { class: 'alert alert-warning mb-2' }, h('strong', {}, `No pickup ${p.long}. `), p.alert ? p.alert.text : p.reason.text));
  if (next?.alert) {
    list.push(h('p', { class: 'alert alert-warning mb-2' }, next.alert.text));
  }
  if (!closures.isKnown) {
    list.push(h('p', { class: 'alert alert-secondary mb-2' }, closures.text));
  }
  if (warning) {
    list.push(h('p', { class: 'alert alert-secondary mb-2' }, warning));
  }
  return list;
}

function upcoming({ pickups, holidayNote }) {
  const row = (p) => h(
    'tr',
    {},
    h('td', { class: `text-nowrap${isOff(p) ? ' text-decoration-line-through' : ''}` }, p.short),
    h('td', {}, isOff(p) ? 'None' : kindsText(p.kinds)),
    h('td', {}, changeText(p)),
  );
  const body = h('tbody', {}, pickups.slice(0, ROWS).map(row));
  const more = pickups.length > ROWS && h('button', {
    type: 'button',
    class: 'btn btn-link p-0',
    onclick: () => {
      body.replaceChildren(...pickups.map(row));
      more.remove();
    },
  }, 'Show the full year');
  return h(
    'section',
    { class: 'my-4' },
    h('h2', { class: 'h4' }, 'Upcoming pickups'),
    h('table', { class: 'table mb-2' }, h('thead', {}, h('tr', {}, ['Date', 'Pickup', 'Change'].map((t) => h('th', { scope: 'col' }, t)))), body),
    more,
    h('p', { class: 'form-text' }, holidayNote),
  );
}

function item(title, ...body) {
  return h('details', { class: 'accordion-item' }, h('summary', { class: 'accordion-button' }, title), h('div', { class: 'accordion-body' }, body));
}

const cite = (source) => h('p', { class: 'small' }, 'Source: ', sourceLink(source));

function questions(model, actions) {
  const { next, goesOut, normal, twice, calendar, closures, sources, savedAs, saved } = model;
  const second = normal.second && `, and ${normal.second.name} (trash only)`;
  const url = h('input', { class: 'form-control', type: 'text', readonly: true, value: calendar.url, 'aria-label': 'Calendar link' });
  const subscribe = h('a', { class: 'btn btn-primary', href: calendar.webcal }, 'Add to calendar');
  const copied = h('p', { class: 'form-text', role: 'status' });
  const alarm = h('select', {
    class: 'form-select',
    id: 'alarm',
    onchange: () => {
      const links = actions.setAlarm(alarm.value);
      url.value = links.url;
      subscribe.href = links.webcal;
      copied.textContent = '';
    },
  }, calendar.alarms.map((a) => h('option', { value: a.value, selected: a.value === calendar.alarm }, a.label)));
  const copy = h('button', {
    type: 'button',
    class: 'btn btn-outline-secondary',
    onclick: async () => {
      copied.textContent = await actions.copy(url) ? 'Link copied.' : 'Copy the selected link.';
    },
  }, 'Copy');
  const refused = h('p', { class: 'form-text', role: 'status' });
  const attempt = (kept) => {
    if (!kept) {
      refused.textContent = 'This browser didn’t allow saving.';
    }
  };
  const label = h('input', { class: 'form-control', type: 'text', id: 'label', maxlength: 40, placeholder: 'Home' });

  return h(
    'section',
    { class: 'accordion' },
    next && item(
      `Why ${next.short}?`,
      h('p', {}, next.reason.text),
      next.reason.source && cite(next.reason.source),
      next.alert?.url && h('p', { class: 'small' }, 'City notice: ', sourceLink({ url: next.alert.url, title: next.alert.title || 'read it' })),
      h('p', {}, `Set-out hours are ${goesOut.from} the evening before to ${goesOut.until} on pickup day. ${goesOut.note}`),
      cite(goesOut.source),
    ),
    item(
      'What’s my normal schedule?',
      h('p', {}, h('strong', {}, normal.first.name), ' (trash and recycling)', second, '.'),
      cite(normal.record),
      h('p', { class: 'small' }, 'Check it on the ', sourceLink(normal.lookup), '.'),
    ),
    item(
      'Do I get two pickups a week?',
      h('p', {}, twice.answer),
      cite(twice.answerSource),
      h('p', {}, twice.why),
      h('ul', {}, twice.areas.map((a) => h('li', {}, `${a.name}: ${a.bounds} (`, sourceLink(a.source), ')'))),
      h('p', {}, twice.rules.map((r) => r.text).join(' ')),
    ),
    item(
      'Get reminders on my calendar',
      h('label', { class: 'form-label', for: 'alarm' }, 'Remind me the evening before'),
      h('div', { class: 'd-flex gap-2 mb-3' }, alarm, h('div', { class: 'flex-shrink-0' }, subscribe)),
      h('div', { class: 'input-group' }, url, copy),
      copied,
    ),
    item(
      savedAs ? 'Saved address' : 'Save this address',
      saved.filter((a) => !a.isCurrent).map((a) => h('p', {}, h('button', { type: 'button', class: 'btn btn-link p-0', onclick: () => actions.show(a.id) }, `${a.label || 'Saved'}: ${a.address}`))),
      savedAs
        ? h('div', { class: 'd-flex gap-2' },
          !savedAs.isDefault && h('button', { type: 'button', class: 'btn btn-outline-primary', onclick: () => attempt(actions.makeDefault()) }, 'Make default'),
          h('button', { type: 'button', class: 'btn btn-outline-danger', onclick: () => attempt(actions.remove()) }, `Remove ${savedAs.label || 'address'}`))
        : h('form', {
          onsubmit: (e) => {
            e.preventDefault();
            attempt(actions.save(label.value.trim()));
          },
        }, h('label', { class: 'form-label', for: 'label' }, 'Name'), h('div', { class: 'input-group' }, label, h('button', { type: 'submit', class: 'btn btn-primary' }, 'Save'))),
      refused,
    ),
    item(
      'Where does this come from?',
      h('p', {}, `${closures.text} Source: `, sourceLink(closures.source)),
      h('ul', {}, sources.map((s) => h('li', { class: 'mb-2' }, sourceLink(s), (s.quote || s.note) && h('div', { class: 'small text-body-secondary' }, s.quote ? `“${s.quote}”` : s.note)))),
    ),
  );
}

// render replaces what's in root with the schedule in model.
export function render(root, model, actions) {
  root.replaceChildren(
    h('h1', { class: 'h5 mb-3' }, model.address, model.savedAs?.label && ` (${model.savedAs.label})`),
    headline(model),
    ...notices(model),
    upcoming(model),
    questions(model, actions),
  );
}
