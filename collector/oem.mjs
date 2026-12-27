// Reads the Philadelphia Office of Emergency Management's alerts from its
// public Everbridge (Nixle) feed.

export const OEM_URL =
  'https://member.everbridge.net/nixle/eventSubscription/453003085612339/60423/page?pageNo=1&pageSize=100';

const TIMEOUT_MS = 20_000;

// fetchAlerts returns the newest alerts. Anything but a well-formed,
// non-empty list is an error: an empty answer means the feed broke, not that
// there are no closures.
export async function fetchAlerts(url = OEM_URL, fetchFn = fetch) {
  const res = await fetchFn(url, {
    headers: { accept: 'application/json', 'user-agent': 'phila-trashday-collector/1.0' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`OEM feed answered ${res.status}`);
  }
  const body = await res.json();
  if (!Array.isArray(body?.data) || body.data.length === 0) {
    throw new Error('OEM feed has no alerts');
  }
  const alerts = body.data.map(normalize).filter((a) => a.id && a.sentAt);
  if (alerts.length === 0) {
    throw new Error('OEM feed has no alerts in the expected format');
  }
  return alerts;
}

export function normalize(it) {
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
  return String(html ?? '')
    .replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr|ul|ol)>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m)
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n[ \n]*/g, '\n')
    .trim();
}
