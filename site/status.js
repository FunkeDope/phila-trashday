// Decides what to say about closures, set-out times and moved pickups.

// How old the last successful check for closures can be before they're
// unknown. The site is rebuilt every 15 minutes, but GitHub can run late.
const FRESH_MS = 2 * 60 * 60 * 1000;

const checkedTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});

// checkedNote says when closures were last checked, or that they're unknown.
// file is closures.json, or null if it couldn't be read.
export function checkedNote(file, now) {
  const at = Date.parse(file?.sources?.oem?.lastSuccessAt ?? '');
  if (Number.isNaN(at)) {
    return { known: false, text: 'Closure status unknown.' };
  }
  const when = checkedTime.format(at);
  if (now - at > FRESH_MS) {
    return { known: false, text: `Closure status unknown. Last checked ${when}.` };
  }
  return { known: true, text: `Closures last checked ${when}.` };
}

const MESSAGES = {
  suspended: 'Collection suspended. New date not announced.',
  possible: 'Collection may be delayed or suspended.',
  unknown: 'Collection may still be suspended.',
  rescheduled: 'The City moved this pickup.',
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

// webLink returns url if it's a web address. Alerts are written elsewhere, so
// anything else, like a javascript: link, is dropped.
export function webLink(url) {
  return url && URL.canParse(url) && /^https?:$/.test(new URL(url).protocol) ? url : '';
}

// setOutTime is when trash can go out the evening before a pickup, by the
// city's rules: 5 PM from October to March, and 7 PM from April to September.
export function setOutTime(evening) {
  const month = evening.getMonth() + 1;
  return month >= 4 && month <= 9 ? '7 PM' : '5 PM';
}

// today returns the date in Philadelphia, as local midnight.
export function today(now = Date.now()) {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(now).split('-').map(Number);
  return new Date(y, m - 1, d);
}
