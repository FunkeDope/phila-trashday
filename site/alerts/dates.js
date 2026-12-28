// Finds the dates a sentence in an alert names.

import { addDays, daysBetween, weekday } from '../lib/dates.js';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

const DATE = /\b(?<name>jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*\.? (?<day>\d{1,2})(?:st|nd|rd|th)?(?!\d)(?:,? \d{4}\b)?|(?<![\d/])(?<month>\d{1,2})\/(?<dayOf>\d{1,2})(?!\d)(?:\/\d{2,4}\b)?/gi;

// The days after the first in "January 26-27" and "January 26, 27 and 28".
// Unless there's a bare hyphen, what comes next has to look like the end of
// the date, so "January 2 - 12 inches of snow" is one day.
const MORE_DAYS = /(?:(?<to>[-–])(?=\d+(?:st|nd|rd|th)?(?![\w/:%]))|(?:(?<through> [-–—] | (?:through|thru|to) (?:the )?)|,? (?:and|&) (?:the )?|, )(?=\d+(?:st|nd|rd|th)?(?:[.,;)]|$| (?:and|&|due|because|for|trash|recycling)\b)))(?<day>\d{1,2})(?:st|nd|rd|th)?(?:, \d{4}\b)?/iy;

// "Tonight's press conference" and "Sunday's storm" say nothing about when
// there's no collection, unless it's the collection that's that day's.
const NOT_ANOTHERS = String.raw`(?!['’]s\b(?! (?:and|or|trash|recycl\w+|garbage|refuse|curbside|collections?|pick[- ]?ups?)\b))`;
// "Sun" alone is left out: it's also a word, and nothing is collected then.
const DAY = new RegExp(String.raw`\b(?:(?<next>next) )?(?<weekday>sunday|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs?(?:day)?)?|fri(?:day)?|sat(?:urday)?)\b${NOT_ANOTHERS}`, 'gi');
// The weekdays before the one beside a date: "Monday" in "Monday through
// Wednesday, July 22", and in "Monday and Wednesday, July 22".
const WEEKDAY = String.raw`(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?`;
const LEADING_DAYS = new RegExp(String.raw`\b(?<leading>${WEEKDAY}(?:(?:,| ?[-–—]| through| thru| to|,? and| &) ?${WEEKDAY})*)(?:,| ?[-–—]| through| thru| to|,? and| &) ?(?<beside>${WEEKDAY}),? (?:the )?$`, 'i');

const RELATIVE_DAYS = { yesterday: -1, today: 0, tonight: 0, tomorrow: 1 };
const RELATIVE = new RegExp(String.raw`\b(?:yesterday|today|tonight|tomorrow)\b${NOT_ANOTHERS}`, 'gi');

// DATE_WORDS matches the words a date is made of.
export const DATE_WORDS = String.raw`(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?=\.? \d)|(?:sun|mon|tues|wednes|thurs|fri|satur)day|mon|tues?|wed|thu(?:rs?)?|fri|sat|\d+(?:st|nd|rd|th)?|yesterday|today|tonight|tomorrow|this|next|week|through|thru|to`;

const TIME = /\b\d{1,2}(?::\d\d)? ?[ap]\.?m\b\.?/gi;
const RANGE = /^[\s,.]*(?:[-–—]|through|thru|to)[\s,.]*$/i;

// datesIn returns the dates a sentence names, sorted. sent is the day it was
// sent, which settles the year and what a bare weekday or "tomorrow" means. A
// weekday is the next one, or the nearest if the sentence is in the past.
export function datesIn(sentence, sent, isPast = false) {
  const text = sentence.replace(TIME, ' ');
  let named = calendarDates(text, sent);
  // A weekday beside a date only repeats it.
  const hasDates = named.length > 0;
  if (!hasDates) {
    named = [...text.matchAll(DAY)].map((m) => {
      const ahead = (weekdayIn(m.groups.weekday) - weekday(sent) + 7) % 7;
      const days = isPast && ahead > 3 ? ahead - 7 : ahead;
      return mention(m, addDays(sent, days === 0 && m.groups.next ? 7 : days));
    });
  }
  named.push(...[...text.matchAll(RELATIVE)].map((m) => mention(m, addDays(sent, RELATIVE_DAYS[m[0].toLowerCase()]))));
  named.sort((a, b) => a.start - b.start);

  const dates = new Set();
  named.forEach(({ date, start, through }, i) => {
    const last = named[i - 1];
    const between = last && text.slice(last.end, start);
    if (last && (through || RANGE.test(hasDates ? between.replace(DAY, '') : between))) {
      // A weekday is the next one, so in "Monday through Wednesday" sent on a
      // Tuesday, the range already started.
      const from = !hasDates && date < last.date ? addDays(last.date, -7) : last.date;
      if (from !== last.date) {
        dates.delete(last.date);
      }
      daysFrom(from, date).forEach((d) => dates.add(d));
    }
    dates.add(date);
  });
  return [...dates].sort();
}

// daysFrom returns the days from one date to another, inclusive.
export function daysFrom(from, to) {
  return Array.from({ length: Math.max(0, daysBetween(from, to) + 1) }, (_, i) => addDays(from, i));
}

const mention = (match, date) => ({ date, start: match.index, end: match.index + match[0].length });

function calendarDates(text, sent) {
  const out = [];
  for (const match of text.matchAll(DATE)) {
    const { name, day, month, dayOf } = match.groups;
    const m = name ? MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1 : Number(month);
    let latest = Number(day ?? dayOf);
    const date = nearest(m, latest, sent);
    if (!date) {
      continue;
    }
    out.push(...leadingDays(text.slice(0, match.index), date), mention(match, date));
    MORE_DAYS.lastIndex = match.index + match[0].length;
    for (let more = MORE_DAYS.exec(text); more; more = MORE_DAYS.exec(text)) {
      const next = Number(more.groups.day);
      const nextDate = next > latest && nearest(m, next, sent);
      if (!nextDate) {
        break;
      }
      latest = next;
      out.push({ ...mention(more, nextDate), through: Boolean(more.groups.to ?? more.groups.through) });
    }
  }
  return out;
}

// leadingDays returns the weekdays that lead up to a date, given the text
// before it.
function leadingDays(before, date) {
  const found = LEADING_DAYS.exec(before);
  if (!found || weekdayIn(found.groups.beside) !== weekday(date)) {
    return [];
  }
  return [...found.groups.leading.matchAll(new RegExp(WEEKDAY, 'gi'))].map((m) => {
    const days = (weekday(date) - weekdayIn(m[0]) + 7) % 7;
    return mention({ index: found.index + m.index, 0: m[0] }, addDays(date, -days));
  });
}

const weekdayIn = (word) => WEEKDAYS.indexOf(word.slice(0, 3).toLowerCase());

// nearest returns the date with a month and day closest to sent, so an alert
// in December can name a day in January.
function nearest(month, day, sent) {
  const year = Number(sent.slice(0, 4));
  const pad = (n) => String(n).padStart(2, '0');
  const distance = (d) => Math.abs(daysBetween(sent, d));
  return [year - 1, year, year + 1]
    .map((y) => `${y}-${pad(month)}-${pad(day)}`)
    // Dates that don't exist, like 2/30, don't survive the round trip.
    .filter((d) => !Number.isNaN(Date.parse(d)) && addDays(d, 0) === d)
    .sort((a, b) => distance(a) - distance(b))[0];
}
