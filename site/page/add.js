// The choice of calendar app to add the pickups to. Each app takes them its
// own way, so the choices depend on the device too.

import { clockTime } from '../lib/dates.js';
import { h } from '../lib/dom.js';
import { appleLink, googleEvent, googleLink } from './calendar.js';

// device tells which kind of device this is. An iPad says it's a Mac, but has
// a touch screen.
export function device({ userAgent, maxTouchPoints = 0 } = navigator) {
  const isMac = /Macintosh/.test(userAgent);
  return {
    isApple: isMac || /iPhone|iPad|iPod/.test(userAgent),
    isPhone: /Android|iPhone|iPad|iPod/.test(userAgent) || (isMac && maxTouchPoints > 1),
  };
}

// showAdd asks which app, for the calendar and model on screen. download
// saves the file, and returns whether it could.
export function showAdd({ calendar, model, page, download }) {
  const { alarm, linkAlarm, url } = calendar;
  const { isApple, isPhone } = device();
  const status = h('p', { class: 'status', role: 'status' });
  const reminds = (time) => (time === 'off' ? 'No reminder.' : `Reminds you at ${clockTime(time)} the day before.`);
  const choice = (name, hint, href, props) => h('li', {},
    h('a', { href, onclick: () => dialog.close(), ...props }, name), h('p', {}, hint));

  const event = isPhone && googleEvent({ alarm, pickups: model.pickups, usual: model.usual, page });
  const google = event
    ? choice('Google Calendar', 'Repeats every week. It can’t follow holiday changes, so check here in a holiday week.', event, { target: '_blank', rel: 'noopener noreferrer' })
    : choice('Google Calendar', `Includes holiday changes.${alarm === 'off' ? '' : ' Google leaves reminders out, so set a notification for this calendar in its settings there.'}`,
      googleLink(url), { target: '_blank', rel: 'noopener noreferrer' });
  const apple = isApple
    ? choice('Apple Calendar', `Includes holiday changes. ${reminds(linkAlarm)}`, appleLink(url))
    : h('li', {}, h('strong', {}, 'Apple Calendar'), h('p', {}, 'Open this page on your iPhone, iPad or Mac.'));
  const file = h('li', {},
    h('button', {
      type: 'button',
      class: 'link',
      onclick: async () => {
        status.textContent = await download()
          ? 'Downloaded. Open the file to add it.'
          : 'The calendar didn’t load. Check your connection and try again.';
      },
    }, 'Outlook or another app'),
    h('p', {}, `Downloads a file. ${reminds(alarm)}`));

  const dialog = h('dialog', {
    class: 'add-dialog',
    'aria-labelledby': 'add-heading',
    onclose: () => dialog.remove(),
    // The dialog fills its own box, so a click on it is one outside.
    onclick: (e) => e.target === dialog && dialog.close(),
  },
  h('div', { class: 'add-body' },
    h('h2', { id: 'add-heading' }, 'Add to calendar'),
    h('ul', {}, isApple ? [apple, google] : [google, apple], file),
    status,
    h('button', { type: 'button', class: 'link', onclick: () => dialog.close() }, 'Close')));
  document.body.append(dialog);
  dialog.showModal();
}
