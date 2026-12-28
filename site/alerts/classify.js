// Works out trash collection closures from OEM's alerts.
//
// A new pickup date is never worked out here. The city has skipped pickups
// outright, so moving them by the number of closed days would be a guess.
//
// An alert can warn of a suspension, mention one that's over, or name trash
// beside something else that's suspended. Only a plain statement that
// collection is stopped counts as suspended. When it isn't clear, it's
// possible.

import { addDays, endOfWeek, local } from '../lib/dates.js';
import { webLink } from '../lib/links.js';
import { DATE_WORDS, datesIn, daysFrom } from './dates.js';

const SERVICE = /\b(?:trash|recycl(?:ing|ables?)|garbage|refuse|sanitation collections?)\b/gi;
const STOPPED = new RegExp([
  String.raw`\b(?:suspend(?:ed|ing|s)?|suspension|cancel(?:l?ed|l?ing|s)?|called off|halted|paused|on hold)\b`,
  String.raw`\b(?:will not|won['’]t) (?:(?:be )?(?:collect|pick)\w*|take place|occur|happen)`,
  String.raw`\b(?:no|(?:will not|won['’]t) be(?: any| a)?) (?:(?:trash|recycling|garbage|refuse|curbside|yard waste|and|or),? )+(?:pick[- ]?ups?|collections?)\b(?=[^\w\s]|$| (?:on|for|from|this|next|until|due|because|will|${DATE_WORDS})\b)`,
  String.raw`\bno (?:pick[- ]?ups?|collections?) of (?:trash|recycling|garbage|refuse)\b`,
].join('|'), 'i');
const DELAYED = /\b(?:delay(?:ed|s)?|behind schedule|days? behind|postponed?)\b/i;
const NEGATED = /(?:\b(?:not?|without|never|neither)\b|n['’]t\b)(?: \w+){0,3} (?:suspen|cancel|delay|behind)\w*(?:(?:,|,? (?:or|nor|and)) (?:suspen|cancel|delay)\w*)*/gi;

// The only words that can come between trash and "suspended" in a plain
// statement. In "trash truck crash: buses suspended" there are others.
const PLAIN = `trash|recycl\\w+|garbage|refuse|sanitation|curbside|residential|yard|waste|street|sweeping|collections?|pick|ups?|pickups?|city|other|all|the|its|of|services?|scheduled|${DATE_WORDS}`;
const PLAIN_AFTER = new RegExp(`^(?:[\\s,:/.&–—-]|['’]s?|(?:${PLAIN}|and|or|for|on|is|are|was|were|be|been|being|has|have|had|will|remains?|still|also|now|temporarily)\\b)*$`, 'i');
const PLAIN_BEFORE = new RegExp(`^(?:[\\s:/.–—-]|['’]s?|(?:${PLAIN})\\b)*$`, 'i');
const UNSURE = /\b(?:if|whether|unless|except|(?:earlier|later) this week)\b/i;
const PAST = /\b(?:was|were|had been|(?<!\b(?:is|are) )being)\b/i;

const OPEN_ENDED = /\buntil further notice\b/i;
// "Trash is suspended Friday, and pools are closed until further notice".
const OTHERS_OPEN_ENDED = /\b(?:is|are|will)\b.*\buntil further notice\b/i;
// "For the next two days".
const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven'];
const DAY_COUNT = new RegExp(String.raw`\bfor (?:the )?(?:next )?(${NUMBERS.join('|')}|[1-7]) days\b`, 'i');
const REST_OF_WEEK = /\b(?:rest|remainder|end) of (?:the|this) week\b/i;

const RESUMED = /\b(?:resum(?:e|es|ed|ing)|back (?:to normal|on (?:schedule|track)))\b/i;
const RUNNING = /\bon schedule\b|\bas (?:scheduled|usual|normal)\b|\b(?:normal|regular) schedule\b|(?:\b(?:not|no longer)|n['’]t)(?: \w+){0,2} (?:suspended|cancell?ed)\b|\bsuspension\b.{0,40}\b(?:lifted|ended|is over)\b|\b(?:lifted|ended) (?:the|its)\b.{0,30}\bsuspension\b/i;
// "Collections will resume once air quality improves" isn't a restart.
const NOT_YET = /(?:\bnot\b|n['’]t\b)(?: \w+){0,3} (?:resum|back|on|as|lifted|ended|over)|\b(?:once|when|until|if|unless|may|might|could)\b/i;
const RESTARTED = /(?<!\bbe )\b(?:resumed|lifted|ended)\b/i;

// What a sentence says next about the same collections: "is suspended Friday
// and will resume Monday".
const CLAUSE = /;|,? but\b|,? and (?=(?:is|are|was|were|will|has|have|remains?|may|resum\w+|delayed|postponed|back|\w+ days? behind)\b)|, (?=resum|delayed|back|\w+ days? behind)| after (?=being\b)/i;
// Where a sentence turns to something else that has a verb of its own:
// "is suspended today and schools are closed Wednesday". The subject is short,
// and isn't a day or a reason: "today and Friday because roads are icy".
const VERB = String.raw`(?:is|are|was|were|will|has|have|remains?)`;
const NEXT_SUBJECT = new RegExp(String.raw`,? and (?=(?!(?:${DATE_WORDS})\b)(?:(?!(?:because|due|as|while|when|if|since|that|which|who|so|for|until|after|before|with|${VERB})\b)[\w'’-]+ ){1,5}${VERB}\b)`, 'i');
const HAS_VERB = new RegExp(String.raw`\b${VERB}\b`, 'i');
// Another name for trash collection, once a sentence has said which.
const SAME_SUBJECT = new RegExp(String.raw`^(?:(?!${VERB}\b)[\w'’-]+ )*?(?:it|they|collections?|pick[- ]?ups?|service|crews|sanitation)\b`, 'i');
// "Due to the storm on Monday, trash collection is suspended" doesn't say
// it's suspended on Monday. The comma in "January 26, 2026," isn't the end.
const CAUSE = /\b(?:due to|because of|after|following)\b[^,]*(?:, (?=(?:\w+\.? )?\d)[^,]*)*,/i;

// The text message is cut short at about 138 characters.
const SMS_CUT = 130;

const SNOW_EMERGENCY = /\bsnow emergency\b/i;
const NO_SNOW_EMERGENCY = /\b(?:no|not)\b(?: (?:yet|been|declared|declaring|currently|in|under|a|the))* snow emergency\b|\bsnow emergency (?:is|was|has) not\b/gi;
// "Over" is also in "over 6 inches".
const SNOW_OVER = /\b(?:lift(?:ed|s|ing)?|ends?|ended|(?:is|now) over|over(?=\s*(?:[:.,;!–-]|$))|rescind(?:ed|s)?|expire[sd]?)\b/i;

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

const LINKS = /(?:\bhttps?:\/\/|(?<![\w.-])(?:[\w-]+\.)+(?:gov|com|org|net|ly)\b)\S*?(?=[.,;:!?)]*(?:\s|$))/gi;

// A period that isn't the end of a sentence: "Jan. 26", "Mon. and Tues.",
// "7 a.m. Monday".
const ABBREVIATION = /\b(?:(jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\.(?= \d)|(mon|tues?|wed|thu(?:rs?)?|fri|sat)\.(?= (?:and|&|through|thru|to|[-–]|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d))|([ap])\.m\.(?= (?:on|(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d)))/gi;

// statements returns what an alert says about trash collection, a sentence
// or part of one each.
function statements({ title, message, sms, body }) {
  const isCut = sms.length >= SMS_CUT && !/[.!?]$/.test(sms);
  return [
    ...sentences(title),
    ...sentences(message),
    // "July 2" at the end of one cut short may have been "July 20".
    ...sentences(sms).slice(0, isCut ? -1 : undefined),
    ...sentences(body),
  ].flatMap(clauses);
}

// sentences splits a text up. Links are left out: their addresses can have
// words and numbers of their own.
function sentences(text) {
  return text
    .replace(LINKS, '')
    .replace(ABBREVIATION, (_, month, day, half) => month ?? day ?? `${half}m`)
    .split(/\n|(?<=[.!?])\s+/);
}

// clauses splits up a sentence, and leaves out what comes before it gets to
// trash. A later part is still about trash if it doesn't say otherwise.
function clauses(sentence) {
  const out = [];
  for (const part of sentence.split(CLAUSE).flatMap(subjects)) {
    if (names(part)) {
      out.push(part);
    } else if (out.length > 0) {
      out.push(`trash ${part.trim()}`);
    }
  }
  return out;
}

// subjects splits a clause where it turns from trash to something else, and
// leaves out the rest. One that says something else is stopped first stays
// whole, since trash may be too: "buses are suspended and so is trash".
function subjects(clause) {
  const [first] = clause.split(NEXT_SUBJECT);
  const rest = clause.slice(first.length).replace(/^,? and /i, '');
  if (!rest || !HAS_VERB.test(first) || !(names(first) || !STOPPED.test(first))) {
    return [clause];
  }
  const isOthers = names(first) && !names(rest) && !SAME_SUBJECT.test(rest);
  return isOthers ? [first] : [first, ...subjects(rest)];
}

const names = (text) => text.search(SERVICE) >= 0;

// read returns what an alert says happens to collections: stops are the days
// without any, isOpen is set when they have no end, restart is the day they
// start again, and possible the first day they may run late or not at all.
// The last two are null if it doesn't say.
function read(alert, sent) {
  const said = statements(alert).map((text) => ({ text, ...stop(text, sent), restart: restartIn(text, sent) }));
  const stopped = said.filter((x) => x.isStopped);
  const isOpen = stopped.some((x) => x.isOpen);
  const restarts = said.map((x) => x.restart).filter(Boolean)
    // With a suspension in the same alert, one without a date may be about
    // something else.
    .filter((x) => x.isNamed || stopped.length === 0);
  const restart = restarts.map((x) => x.date).sort()[0] ?? null;

  let stops = [...new Set(stopped.flatMap((x) => x.dates))].sort();
  if (stops.length === 0 && stopped.length > 0) {
    // With no days named, it's from now until it starts again.
    stops = restart && !isOpen ? daysFrom(sent, addDays(restart, -1)) : [sent];
  }

  const unclear = said.filter((x) => x.isPossible);
  const [named] = unclear.flatMap((x) => datesIn(x.text.split(/\b(?:until|to)\b/i)[0], sent)).filter((d) => d >= sent).sort();
  const next = [sent, stops.at(-1) ?? restart ?? sent].sort()[1];
  return { stops, isOpen, restart, possible: unclear.length > 0 ? named ?? next : null };
}

// stop returns whether a clause plainly says there's no collection, with the
// days it names and whether it's until further notice, and whether it's
// possible that there's none, or that it's late.
function stop(clause, sent) {
  const [text] = clause.replace(NEGATED, ' ').split(RESUMED);
  const found = STOPPED.exec(text);
  if (!found || /\?$/.test(clause)) {
    return { isPossible: !found && DELAYED.test(clause.replace(NEGATED, ' ')) };
  }
  if (RUNNING.test(clause) && !NOT_YET.test(clause) && /suspension/i.test(found[0])) {
    // "The suspension of trash collection has been lifted".
    return {};
  }
  const end = found.index + found[0].length;
  const service = [...text.matchAll(SERVICE)];
  const before = service.findLast((m) => m.index < end);
  if (service.length === 0) {
    return { isPossible: true };
  }
  if (!before && !PLAIN_BEFORE.test(text.slice(end, service[0].index))) {
    // Something else is suspended. What it says of trash comes after.
    const own = text.slice(service[0].index);
    const isKnown = STOPPED.test(own) ? datesIn(text.slice(0, -own.length), sent).length === 0 : RUNNING.test(own);
    return isKnown ? stop(own, sent) : { isPossible: true };
  }
  const between = before ? text.slice(before.index, Math.max(before.index, found.index)) : '';
  if (UNSURE.test(text) || !PLAIN_AFTER.test(between)) {
    return { isPossible: true };
  }
  const isPast = PAST.test(between);
  const dates = stoppedDates(text, end, sent, isPast);
  if (isPast && dates.length === 0) {
    // It doesn't say whether it still is.
    return { isPossible: true };
  }
  const isOthers = OTHERS_OPEN_ENDED.test(text.slice(end));
  return { isStopped: true, isOpen: OPEN_ENDED.test(text) && !isOthers, dates, isPossible: isOthers };
}

// stoppedDates returns the days a clause says there's no collection. end is
// where it's done saying so.
function stoppedDates(clause, end, sent, isPast) {
  const text = clause.slice(0, end).replace(CAUSE, ' ');
  // What follows "until" is when it restarts.
  const [when, after = ''] = clause.slice(end).split(/\buntil\b/i);
  const dates = datesIn(text + when, sent, isPast);
  const from = dates[0] ?? sent;
  const [restart] = datesIn(after, sent);
  if (restart) {
    return [...dates, ...daysFrom(from, addDays(restart, -1))];
  }
  const count = DAY_COUNT.exec(when)?.[1].toLowerCase();
  if (count && dates.length <= 1) {
    return daysFrom(from, addDays(from, (Number(count) || NUMBERS.indexOf(count) + 1) - 1));
  }
  if (REST_OF_WEEK.test(when) || (dates.length === 0 && /\bthis week\b/i.test(text + when))) {
    return daysFrom(from, endOfWeek(from));
  }
  if (dates.length > 0 && /^\s*since\b/i.test(when)) {
    return daysFrom(from > sent ? addDays(from, -7) : from, sent);
  }
  // "Suspended through Friday" starts now.
  const [start, through] = when.split(/\b(?:through|thru)\b/i);
  if (dates.length > 0 && through && datesIn(text + start, sent).length === 0) {
    return [...dates, ...daysFrom(sent, from)];
  }
  return dates;
}

// restartIn returns the day a clause says there's collection from, and
// whether it named it, or null if it doesn't say there is.
function restartIn(clause, sent) {
  const { isStopped, isPossible } = stop(clause, sent);
  const found = RESUMED.exec(clause) ?? (isStopped || isPossible ? null : RUNNING.exec(clause));
  if (!found || NOT_YET.test(clause)) {
    return null;
  }
  const [when, after] = clause.slice(found.index).split(/\b(?:after|following)\b/i);
  const isPast = RESTARTED.test(when);
  const [date] = datesIn(when, sent, isPast);
  if (date) {
    return { date: isPast && date > sent ? sent : date, isNamed: true };
  }
  const lead = clause.slice(0, found.index);
  if (STOPPED.test(lead) || (after !== undefined && !isPast)) {
    return null;
  }
  const [named] = datesIn(lead, sent);
  return { date: named ?? sent, isNamed: Boolean(named) };
}

function suspensions(alerts, now) {
  let out = [];
  let open = null;
  for (const alert of alerts) {
    const sent = local(alert.sentAt).date;
    const { stops, isOpen, restart, possible } = read(alert, sent);
    if (isOpen) {
      open = { from: open?.from ?? stops[0], latest: alert };
      continue;
    }
    if (restart) {
      if (open) {
        out.push(closure(open.latest, 'suspended', open.from, restart));
        open = null;
      }
      out = out.map((c) => (c.kind === 'suspended' && c.to >= restart ? { ...c, to: addDays(restart, -1) } : c));
    }
    for (const [from, to] of ranges(stops)) {
      out.push(closure(alert, 'suspended', from, to));
    }
    if (possible) {
      out.push(closure(alert, 'possible', possible, endOfWeek(possible)));
    }
  }
  if (open) {
    out.push(...openClosures(open, now));
  }
  // One that was called off before it started never happened.
  return out.filter((c) => c.to >= c.from);
}

// openClosures returns the closure for a suspension without an end, or none
// once it's too old to go by.
function openClosures({ from, latest }, now) {
  const today = local(now).date;
  const updated = local(latest.sentAt).date;
  if (today >= addDays(updated, DROP_DAYS)) {
    return [];
  }
  const kind = today >= addDays(updated, STALE_DAYS) ? 'unknown' : 'suspended';
  // It covers the week ahead, and moves on with each run.
  const start = from > today ? from : today;
  return [closure(latest, kind, from, addDays(start, STALE_DAYS - 1))];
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
    if (!SNOW_EMERGENCY.test(`${alert.title}\n${alert.message}\n${alert.sms}`.replace(NO_SNOW_EMERGENCY, ''))) {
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
  };
}

const LINK = /https?:\/\/[^\s<>"']+|\b(?:bit\.ly|tinyurl\.com)\/[^\s<>"']+/i;

// link returns the first web link in an alert, or an empty string. The text
// message is cut short, sometimes in the middle of a link, so it's last.
function link(alert) {
  for (const text of [alert.message, alert.body, alert.sms]) {
    const found = LINK.exec(text)?.[0].replace(/[.,;:!?)]+$/, '');
    const url = found && webLink(/^https?:/i.test(found) ? found : `https://${found}`);
    if (url) {
      return url;
    }
  }
  return '';
}
