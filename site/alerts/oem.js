// Reads the Philadelphia Office of Emergency Management's alerts from its
// public Everbridge (Nixle) feed.

// The page reads it here. The build's collector (collector/) reads it too, for
// the copy published with the site and the calendars.

export const OEM_URL =
  'https://member.everbridge.net/nixle/eventSubscription/453003085612339/60423/page?pageNo=1&pageSize=100';

// RELAY_URL is the same feed through a Cloudflare Worker (trash-relay, in the
// owner's skiddie.life repository), because the feed has no CORS header and a
// browser can't read it from another site.
export const RELAY_URL = 'https://trash-relay.kyle5077.workers.dev/alerts';

const TIMEOUT_MS = 20_000;

// fetchAlerts returns the newest alerts. Anything but a well-formed,
// non-empty list is an error: an empty answer means the feed broke, not that
// there are no closures.
export async function fetchAlerts(url = OEM_URL, fetchFn = fetch, timeout = TIMEOUT_MS) {
  // A browser sets its own user agent; Node takes this one.
  const headers = typeof window === 'undefined' ? { accept: 'application/json', 'user-agent': 'phila-trashday-collector/1.0' } : { accept: 'application/json' };
  const res = await fetchFn(url, { headers, signal: AbortSignal.timeout(timeout) });
  if (!res.ok) {
    throw new Error(`OEM feed answered ${res.status}`);
  }
  const body = await res.json();
  if (!Array.isArray(body?.data) || body.data.length === 0) {
    throw new Error('OEM feed has no alerts');
  }
  const alerts = body.data.map(normalize).filter((a) => a.id && isTime(a.sentAt));
  if (alerts.length === 0) {
    throw new Error('OEM feed has no alerts in the expected format');
  }
  return alerts;
}

const isTime = (ms) => ms > 0 && !Number.isNaN(new Date(ms).getTime());

// normalize returns what's used of an alert in the feed. A field that's
// missing or of another type is empty, so one bad alert doesn't cost the
// others.
export function normalize(alert) {
  const it = alert ?? {};
  return {
    id: String(it.notificationId ?? it.publicationId ?? ''),
    title: toText(it.title),
    message: toText(it.textMessage),
    sms: toText(it.smsMessage),
    body: toText(it.rtfContent),
    sentAt: typeof it.notificationSendDate === 'number' ? it.notificationSendDate : 0,
  };
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—' };

// toText turns an alert's HTML into plain text, with a line for each block so
// a heading isn't read as part of the sentence after it.
export function toText(html) {
  if (typeof html !== 'string') {
    return '';
  }
  return html
    .replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr|ul|ol)>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (all, decimal, hex, name) => (
      name ? ENTITIES[name.toLowerCase()] ?? all : character(decimal ? Number(decimal) : parseInt(hex, 16))))
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n[ \n]*/g, '\n')
    .trim();
}

// character returns the character with a code, or the replacement character,
// as browsers show, if there's none.
const character = (code) => (code <= 0x10ffff ? String.fromCodePoint(code) : '\uFFFD');
