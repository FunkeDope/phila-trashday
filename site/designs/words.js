// The words every design uses for the answer and for what's different about a
// pickup. Nothing here draws anything.

import { SOURCES } from '../schedule/explain.js';

export const upperFirst = (text) => text.charAt(0).toUpperCase() + text.slice(1);
export const weekday = (d) => d.long.split(',')[0];
export const dayName = (d) => d.short.split(',')[0];
// keep holds words on one line, like Jan 2.
export const keep = (text) => text.replaceAll(' ', '\u00a0');
export const monthDay = (d) => keep(d.short.split(', ')[1]);
export const kindsText = (kinds) => (kinds.length === 2 ? 'Trash + recycling' : upperFirst(`${kinds[0] ?? ''} only`));

// soon is a count of the days until something, once it's far enough off that
// its name alone isn't enough. Trash goes out the night before it's picked up,
// so the two have counts of their own.
const soon = ({ away }, unit = 'days') => (away >= 3 ? keep(`in ${away} ${unit}`) : '');

// say is the answer in parts: what to do, when, and the day or date that
// is. The day is always named: "tonight" and "Monday". Past tomorrow the
// evening is the day, so the date is given. On trash day it says to hurry
// until midnight: the truck comes at any hour, so it never says it's too late.
// It's a heading, so it's in title case.
// The City's set-out hours aren't shown, since they don't say when that is.
export function say({ next }) {
  const what = `Put ${next.kinds.map(upperFirst).join(' and ')} Out`;
  const { goesOut } = next;
  if (next.away === 0) {
    return { what: `Hurry! ${what}`, when: 'Today', day: weekday(next) };
  }
  if (goesOut.isTonight) {
    return { what, when: 'Tonight', day: weekday(goesOut) };
  }
  if (goesOut.away === 1) {
    return { what, when: 'Tomorrow Night', day: weekday(goesOut) };
  }
  return { what, when: `${weekday(goesOut)} Night`, day: [monthDay(goesOut), soon(goesOut, 'Days')].filter(Boolean).join(', ') };
}

// detail is the short line under it: the day the City collects, which is only
// ever called the trash day.
export function detail({ next }) {
  if (next.away === 0) {
    return 'Pickup can come any time today';
  }
  const count = soon(next);
  return `Trash day: ${keep(next.short)}${count && ` (${keep(`pickup ${count}`)})`}`;
}

// noPickup says a pickup is canceled. It's for a holiday that's often on
// another day of the week, so the holiday isn't named as if it were this day.
export const noPickup = (p) => `No trash pickup${p.holiday ? ' (holiday week)' : ''}`;

// movedFrom says which day a pickup was moved from, and what for.
export const movedFrom = (p) => `Moved from ${weekday(p.usual)}${p.holiday ? ` for ${p.holiday}` : ''}`;

// change says what's different about a pickup, or nothing.
export function change(p) {
  if (p.alert) {
    return p.alert.text;
  }
  if (p.state === 'canceled') {
    return noPickup(p);
  }
  return p.usual ? movedFrom(p) : '';
}

// changeSource is the page a change comes from: the alert's own, if it links
// to one, or the list of alerts. It's null for a change without a page.
export function changeSource(p) {
  if (!p.alert) {
    return p.source;
  }
  return p.alert.url ? { title: p.alert.title || 'City alert', url: p.alert.url } : SOURCES.alerts;
}

// notices are what's worth pointing out beside the answer: the changes up to
// the next pickup, and anything that couldn't be checked.
export function notices({ missed, next, closures, warning }) {
  return {
    changes: [...missed, next].filter((p) => p && change(p)).map((p) => ({ day: p.short, text: change(p), source: changeSource(p) })),
    doubts: [
      !closures.isKnown && { text: closures.text, source: SOURCES.alerts },
      warning && { text: warning, source: null },
    ].filter(Boolean),
  };
}

// upcoming is the next pickup and those after it, the canceled ones too.
export const upcoming = ({ pickups, next }, count) => (next ? pickups.slice(pickups.indexOf(next)).slice(0, count) : []);

// offReason is why there's no pickup.
export const offReason = (p) => p.alert?.text ?? (p.holiday ? `Holiday week: ${p.holiday}` : '');
