// Checks the City's alerts for closures, through the relay, and marks the
// pickups they cover. The page shows the copy published with the site first
// and never waits for the relay: its answer is added when it comes.

import { classify } from '../alerts/classify.js';
import { closuresFile } from '../alerts/closures.js';
import { fetchAlerts, RELAY_URL } from '../alerts/oem.js';

const TIMEOUT_MS = 8000;

// readLive returns closures as closures.json has them, checked now.
export async function readLive(now, fetchFn = fetch) {
  return closuresFile(classify(await fetchAlerts(RELAY_URL, fetchFn, TIMEOUT_MS), now), now);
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

// applyClosures returns the schedule with each pickup's closure set from
// closures, replacing what the build set. A suspension outranks the other
// kinds, then the latest alert wins. The alerts never state a new date, so no
// pickup moves.
export function applyClosures(schedule, closures) {
  const collections = schedule.collections.map((item) => {
    // A pickup the City gave a new date keeps it; none of these can.
    if (item.status === 'rescheduled') {
      return item;
    }
    const { status: _, closure_id: __, ...rest } = item;
    const [closure] = closures.filter((c) => c.from <= item.date && item.date <= c.to).sort(byRank);
    return closure ? { ...rest, status: closure.kind, closure_id: closure.id } : rest;
  });
  return { ...schedule, collections };
}

const byRank = (a, b) => (b.kind === 'suspended') - (a.kind === 'suspended') || b.sentAt.localeCompare(a.sentAt);
