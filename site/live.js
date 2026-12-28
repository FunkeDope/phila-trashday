// Checks the City's alerts for closures, through the relay, and marks the
// pickups they cover. The page shows the copy published with the site first
// and never waits for the relay: its answer is added when it comes.

import { classify } from './alerts/classify.js';
import { fetchAlerts, RELAY_URL } from './alerts/oem.js';

const SCHEMA_VERSION = 1;
const TIMEOUT_MS = 8000;

// readLive returns closures as closures.json has them, checked now.
export async function readLive(now, fetchFn = fetch) {
  const closures = classify(await fetchAlerts(RELAY_URL, fetchFn, TIMEOUT_MS), now);
  const at = new Date(now).toISOString();
  return { schemaVersion: SCHEMA_VERSION, generatedAt: at, sources: { oem: { ok: true, lastSuccessAt: at } }, closures };
}

// shareLive returns a function that checks the alerts at most once in
// maxAge milliseconds. The alerts are the same for every address, so each
// address looked at shares the check: its promise, and its value once it
// has answered. A check that failed is tried again the next time.
export function shareLive(maxAge, read = readLive) {
  let last = null;
  return (now) => {
    if (!last || now - last.at > maxAge) {
      const check = { at: now, value: null, promise: read(now) };
      check.promise.then((closures) => {
        check.value = closures;
      }, () => {
        if (last === check) {
          last = null;
        }
      });
      last = check;
    }
    return last;
  };
}

// showsSame tells whether two of model.js's models of an address show the
// same thing. The time closures were checked doesn't count while they're
// known: it's one line under Sources, and redrawing for it would close
// whatever the person reading had opened.
export function showsSame(a, b) {
  const shown = (model) => JSON.stringify({
    ...model, closures: { ...model.closures, text: model.closures?.isKnown ? '' : model.closures?.text },
  });
  return shown(a) === shown(b);
}

// applyClosures returns the schedule with each pickup's closure set from
// closures, replacing what the build set. A suspension outranks the other
// kinds, then the latest alert wins. The alerts never state a new date, so no
// pickup moves.
export function applyClosures(schedule, closures) {
  const rank = (c) => [c.kind === 'suspended' ? 1 : 0, c.sentAt];
  const better = (a, b) => {
    const [x, y] = [rank(a), rank(b)];
    return x[0] !== y[0] ? x[0] > y[0] : x[1] > y[1];
  };
  const collections = schedule.collections.map((item) => {
    const { status, closure_id: _, ...rest } = item;
    let best = null;
    for (const c of closures) {
      if (c.from <= item.date && item.date <= c.to && (!best || better(c, best))) {
        best = c;
      }
    }
    // A pickup the City gave a new date keeps it; none of these can.
    if (status === 'rescheduled') {
      return item;
    }
    return best ? { ...rest, status: best.kind, closure_id: best.id } : rest;
  });
  return { ...schedule, collections };
}
