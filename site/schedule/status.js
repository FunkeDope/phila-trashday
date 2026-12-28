// Decides what to say about closures.

import { webLink } from '../lib/links.js';

// How old the last successful check for closures can be before they're
// unknown. The page checks for itself each time it's opened, so this is for
// when it couldn't, and the copy published with the site is all there is.
const FRESH_MS = 2 * 60 * 60 * 1000;

const checkedTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});

// checkedNote says when closures were last checked, or that they're unknown.
// file is closures.json, or null if it couldn't be read.
export function checkedNote(file, now) {
  const at = Date.parse(file?.sources?.oem?.lastSuccessAt ?? '');
  if (Number.isNaN(at)) {
    return { isKnown: false, text: 'Closure status unknown.' };
  }
  const when = checkedTime.format(at);
  if (now - at > FRESH_MS) {
    return { isKnown: false, text: `Closure status unknown. Last checked ${when}.` };
  }
  return { isKnown: true, text: `Closures last checked ${when}.` };
}

const MESSAGES = {
  suspended: 'Suspended. No new date yet.',
  possible: 'May be delayed or suspended.',
  unknown: 'May still be suspended.',
  rescheduled: 'Moved by the City.',
};

// closureNotice returns what to say about a pickup's closure, or null if it
// has none.
export function closureNotice(collection, file) {
  if (!collection?.status) {
    return null;
  }
  const closure = file?.closures?.find((c) => c.id === collection.closure_id);
  return {
    text: MESSAGES[collection.status] ?? MESSAGES.possible,
    title: closure?.title ?? '',
    url: webLink(closure?.url),
  };
}

