// Works out trash collection closures from OEM's alerts.
//
// A new pickup date is never worked out here. The city has skipped pickups
// outright, so moving them by the number of closed days would be a guess.

import { addDays, datesIn, endOfWeek, local } from './dates.mjs';

const SERVICE = /\b(trash|recycl(?:ing|ables?)|garbage|refuse|sanitation collections?)\b/i;
const STOPPED = /\b(suspend(?:ed|ing|s)?|suspension|cancel(?:l?ed|l?ing|s)?|will not (?:be )?(?:collect|pick)\w*|no (?:trash|recycling|garbage|refuse|curbside)\b[^.]{0,40}(?:pick-?ups?|collections?))\b/i;
const DELAYED = /\b(delay(?:ed|s)?|behind schedule|days? behind|postponed?)\b/i;
const NEGATED = /\b(?:not|no|without|never)\b(?: \w+){0,3} (?:suspen\w+|cancel\w*|delay\w*)/i;
const RESUMED = /\bresum(?:e|es|ed|ing)\b/i;
// "Collections will resume once air quality improves" isn't a restart.
const NOT_YET_RESUMED = /\bnot\b[^.]{0,20}\bresum|\bresum\w*\b[^.]*\b(?:once|when|if|after)\b/i;
const OPEN_ENDED = /\buntil further notice\b/i;

const SNOW_EMERGENCY = /\bsnow emergency\b/i;
const SNOW_OVER = /\b(lift(?:ed|s|ing)?|ends?|ended|over|rescind(?:ed|s)?|expire[sd]?)\b/i;

// How far ahead an emergency that isn't over yet can affect collections.
// Emergencies are declared ahead of a storm, often on a weekend: both of
// 2026's were, for suspensions that began on Monday.
const SNOW_DAYS_AHEAD = 4;

// An open-ended suspension with no news for STALE_DAYS becomes unknown, and
// is dropped after DROP_DAYS.
const STALE_DAYS = 7;
const DROP_DAYS = 30;

// classify returns the closures in alerts, oldest first, as of now.
export function classify(alerts, now) {
  const sorted = [...alerts].sort((a, b) => a.sentAt - b.sentAt);
  return [...suspensions(sorted, now), ...snowEmergencies(sorted)]
    .sort((a, b) => a.sentAt.localeCompare(b.sentAt));
}

function sentences(alert) {
  return [alert.title, alert.message, alert.sms, alert.body]
    .flatMap((text) => text.split(/\n|(?<=[.!?])\s+/))
    .filter(Boolean);
}

function suspensions(alerts, now) {
  const out = [];
  let open = null;
  const closeOpen = () => {
    if (open) {
      out.push(openClosure(open, now));
    }
    open = null;
  };

  for (const alert of alerts) {
    const sent = local(alert.sentAt).date;
    const about = sentences(alert).filter((s) => SERVICE.test(s) && !NEGATED.test(s));
    const stopped = about.filter((s) => STOPPED.test(s));

    if (stopped.length > 0) {
      if (stopped.some((s) => OPEN_ENDED.test(s))) {
        open = { first: open?.first ?? alert, latest: alert };
        continue;
      }
      const named = [...new Set(stopped.flatMap((s) => stoppedDates(s, sent)))].sort();
      for (const [from, to] of ranges(named.length > 0 ? named : [sent])) {
        out.push(closure(alert, 'suspended', from, to));
      }
      continue;
    }
    const resumed = about.filter((s) => RESUMED.test(s) && !NOT_YET_RESUMED.test(s));
    if (open && resumed.length > 0) {
      const restart = resumed.flatMap((s) => datesIn(s, sent)).sort()[0] ?? sent;
      out.push(closure(open.latest, 'suspended', local(open.first.sentAt).date, addDays(restart, -1)));
      open = null;
      continue;
    }
    if (about.some((s) => DELAYED.test(s))) {
      out.push(closure(alert, 'possible', sent, endOfWeek(sent)));
    }
  }
  closeOpen();
  return out.filter((c) => c && c.to >= c.from);
}

// stoppedDates returns the days a sentence says there's no collection. What
// follows "resume" or "until" is when it restarts.
function stoppedDates(sentence, sent) {
  const [stopped] = sentence.split(/\bresum\w*\b/i);
  const [before, after] = stopped.split(/\buntil\b/i);
  const dates = datesIn(before, sent);
  const [restart] = after ? datesIn(after, sent) : [];
  if (restart) {
    for (let d = dates[0] ?? sent; d < restart; d = addDays(d, 1)) {
      dates.push(d);
    }
  }
  return dates;
}

function openClosure({ first, latest }, now) {
  const today = local(now).date;
  const from = local(first.sentAt).date;
  const updated = local(latest.sentAt).date;
  if (today >= addDays(updated, DROP_DAYS)) {
    return null;
  }
  const kind = today >= addDays(updated, STALE_DAYS) ? 'unknown' : 'suspended';
  // It covers the week ahead, and moves on with each run.
  return closure(latest, kind, from, addDays(today, STALE_DAYS - 1));
}

// ranges groups sorted dates into runs of consecutive days.
function ranges(dates) {
  const out = [];
  for (const d of dates) {
    const last = out.at(-1);
    if (last && addDays(last[1], 1) === d) {
      last[1] = d;
    } else {
      out.push([d, d]);
    }
  }
  return out;
}

// snowEmergencies returns a possible closure for each snow emergency. OEM's
// snow emergency alerts haven't said what happens to collections, but both
// of 2026's came with a suspension, and ran late for the rest of the week
// after they were lifted.
function snowEmergencies(alerts) {
  const out = [];
  for (const alert of alerts) {
    if (!SNOW_EMERGENCY.test(`${alert.title}\n${alert.message}\n${alert.sms}`)) {
      continue;
    }
    const { date, hour } = local(alert.sentAt);
    // One sent after noon is too late to matter for that day's pickup.
    const from = hour < 12 ? date : addDays(date, 1);
    // The rest of the week runs late even once it's over.
    const until = SNOW_OVER.test(alert.title) ? date : addDays(date, SNOW_DAYS_AHEAD);
    const next = closure(alert, 'possible', from, endOfWeek(until));
    const last = out.at(-1);
    if (last && date <= addDays(last.to, 1)) {
      // The same storm: the latest alert has the current state of it, but
      // may not have a link.
      out[out.length - 1] = { ...next, from: last.from, url: next.url || last.url };
    } else {
      out.push(next);
    }
  }
  return out.filter((c) => c.to >= c.from);
}

function closure(alert, kind, from, to) {
  return {
    id: `oem-${alert.id}`,
    kind,
    from,
    to,
    title: alert.title,
    url: link(alert),
    sentAt: new Date(alert.sentAt).toISOString(),
    moves: [],
  };
}

const LINK = /https?:\/\/[^\s<>"']+|\b(?:bit\.ly|tinyurl\.com)\/\w+/i;

// link returns the first web link in an alert, or an empty string. The text
// message is cut short, sometimes in the middle of a link, so it's last.
function link(alert) {
  for (const text of [alert.message, alert.body, alert.sms]) {
    const found = LINK.exec(text)?.[0].replace(/[.,;:!?)]+$/, '');
    if (found) {
      const url = found.startsWith('http') ? found : `https://${found}`;
      if (URL.canParse(url)) {
        return url;
      }
    }
  }
  return '';
}
