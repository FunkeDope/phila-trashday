// Turns an address's schedule into everything a design shows, so the designs
// only lay it out. Nothing here touches the page.

import { displayAddress } from '../address/address.js';
import { addDays, daysBetween, local, longDate, shortDate, weekday } from '../lib/dates.js';
import { explain, recordSource } from './explain.js';
import { checkedNote, closureNotice } from './status.js';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// describe names a date in the ways designs need. away is in days from today.
function describe(date, today) {
  return { date, long: longDate(date), short: shortDate(date), away: daysBetween(today, date) };
}

// goesOutOn is the evening bins go out for a pickup: the one before.
function goesOutOn(date, today) {
  const evening = addDays(date, -1);
  return { ...describe(evening, today), isTonight: evening === today };
}

function stateOf(item) {
  if (item.skipped) {
    return 'canceled';
  }
  return item.status || (item.moved ? 'moved' : 'regular');
}

function pickup(item, data, closures, today) {
  const { source, holiday } = explain(item, data);
  const state = stateOf(item);
  return {
    ...describe(item.date, today),
    state,
    kinds: item.skipped ? [] : item.kinds,
    usual: item.moved ? describe(item.scheduled_date, today) : null,
    // The holiday a pickup moved or was canceled for.
    holiday,
    goesOut: isOff({ state }) ? null : goesOutOn(item.date, today),
    source,
    alert: item.skipped ? null : closureNotice(item, closures),
  };
}

// isOff tells whether a pickup won't happen, and isOn whether there's one
// that will.
export const isOff = (p) => p.state === 'canceled' || p.state === 'suspended';
export const isOn = (p) => Boolean(p) && !isOff(p);
// isTrashOnly is a second pickup of the week, which doesn't take recycling.
export const isTrashOnly = (p) => isOn(p) && !p.kinds.includes('recycling');

// buildModel returns what a design shows. data is a schedule file with its
// address, days and warning; now is in milliseconds and today is the date in
// Philadelphia.
export function buildModel({ data, closures, now, today = local(now).date }) {
  const pickups = [...data.collections, ...data.skipped.map((s) => ({ ...s, skipped: true }))]
    .filter((item) => item.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((item) => pickup(item, data, closures, today));
  const next = pickups.find((p) => !isOff(p)) ?? null;
  const day = (name) => ({ name, night: DAYS[(DAYS.indexOf(name) + 6) % 7] });

  return {
    today,
    address: displayAddress(data.address),
    record: recordSource(data.address),
    warning: data.warning,
    next,
    // Pickups that would have come before next, but won't.
    missed: next ? pickups.slice(0, pickups.indexOf(next)) : pickups,
    pickups,
    closures: checkedNote(closures, now),
    // The usual days. The second one is only for trash.
    usual: { first: day(data.primary_day), second: data.secondary_day ? day(data.secondary_day) : null },
    holidays: data.holidays.filter((h) => h.date >= today).map((h) => ({ ...describe(h.date, today), name: h.name })),
  };
}

// sundayOf returns the Sunday that starts the calendar week date is in.
export function sundayOf(date) {
  return addDays(date, -weekday(date));
}

// daysFrom returns count days from start, each with the pickup on it, the one
// that goes out that night, and the holiday, if there are any.
export function daysFrom(model, start, count) {
  const pickups = new Map();
  for (const p of model.pickups) {
    // A moved pickup can land on the day a second one was canceled.
    if (!pickups.has(p.date) || p.state !== 'canceled') {
      pickups.set(p.date, p);
    }
  }
  const nights = new Map(model.pickups.filter((p) => p.goesOut).map((p) => [p.goesOut.date, p]));
  const holidays = new Map(model.holidays.map((holiday) => [holiday.date, holiday.name]));
  return Array.from({ length: count }, (_, i) => {
    const date = addDays(start, i);
    return {
      ...describe(date, model.today),
      day: Number(date.slice(8)),
      pickup: pickups.get(date) ?? null,
      goesOut: nights.get(date) ?? null,
      holiday: holidays.get(date) ?? '',
    };
  });
}

// showsSame tells whether two models of an address show the same thing. The
// time closures were checked doesn't count while they're
// known: it's one line under Sources, and redrawing for it would
// interrupt whoever is reading.
export function showsSame(a, b) {
  const shown = (model) => JSON.stringify({
    ...model, closures: { ...model.closures, text: model.closures.isKnown ? '' : model.closures.text },
  });
  return shown(a) === shown(b);
}
