import { addDays, weekdayOf } from "../ics/dates";
import type { CourseCode, Day, IsoDate } from "../schema";
import { nicknamedDept } from "../search/nicknames";
import { newYorkClock } from "./list";
import type { TaskFields } from "./tasks";
import { type WeekStart, weekStartOf } from "./weeks";

// Todo's composer reads a task the way people type one (docs/V3.md §3.10):
// "read ch 4 for hist200 fri 5pm", "PS3 due tomorrow 11:59pm cmsc351",
// "exam 2 oct 14". It finds at most one date, one time and one course, says
// where each was in the text (the composer highlights them), and leaves the
// rest as the title. Pure: "now" is an argument, and dates are New York's.
// A small grammar of our own rather than a library: it's the few forms
// students type, every match has its place in the text, and it's tested
// here against New York's clock.

export type QuickAddKind = "date" | "time" | "course";

/** One recognized part of the text: what it is, and where. */
export interface QuickAddPart {
  kind: QuickAddKind;
  /** Where it starts and ends in the text (end exclusive). */
  start: number;
  end: number;
}

export interface QuickAddParse {
  /** The text without the recognized parts. */
  title: string;
  date: IsoDate | null;
  /** Minutes after midnight in New York. */
  time: number | null;
  course: CourseCode | null;
  /** In the order they appear in the text. */
  parts: QuickAddPart[];
}

export interface QuickAddOptions {
  /** The instant it's read at: "tomorrow" is New York's. */
  now: number;
  /** The courses a code can name: the person's plans' and ELMS's. */
  courses: readonly CourseCode[];
  /** "next week" starts on this day. */
  weekStart?: WeekStart;
  /** Kinds that are settled another way (picked, or cleared): their words stay in the title. */
  ignore?: ReadonlySet<QuickAddKind>;
}

const WEEKDAYS: Record<string, Day> = {
  mon: "M",
  monday: "M",
  tue: "Tu",
  tues: "Tu",
  tuesday: "Tu",
  wed: "W",
  weds: "W",
  wednesday: "W",
  thu: "Th",
  thur: "Th",
  thurs: "Th",
  thursday: "Th",
  fri: "F",
  friday: "F",
  sat: "Sa",
  saturday: "Sa",
  sun: "Su",
  sunday: "Su",
};

const DAY_ORDER: readonly Day[] = ["M", "Tu", "W", "Th", "F", "Sa", "Su"];

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const WEEKDAY_WORDS = Object.keys(WEEKDAYS)
  .sort((a, b) => b.length - a.length)
  .join("|");
const MONTH_WORDS = Object.keys(MONTHS)
  .sort((a, b) => b.length - a.length)
  .join("|");

/** Words that lead into a date or time and go with it: "due fri", "due by 5pm", "@ 5pm". */
const LEADS = String.raw`(?:(?:due|by|on|at|before)\s+){0,2}(?:@\s*)?`;
const LEAD = `(?:${LEADS})`;
/** Not inside a word: "fri" in "friend" isn't Friday. */
const START = String.raw`(?<![\p{L}\p{N}])`;
/** Nor the start of one, or of whose it is: "today's notes" aren't due today. */
const END = String.raw`(?![\p{L}\p{N}]|['’]\p{L})`;
/**
 * Neither end of "5-7pm", "5 to 7pm" or "5pm - 7pm": one time would leave the
 * other in the title. "Exam 2 - 5pm" isn't one: a bare number first, spaced.
 */
const ONE_TIME = String.raw`(?<!\d(?:\s?[ap]m)?(?:[-–]|\s+to\s+)|(?::\d{2}|\d\s?[ap]m)\s+[-–]\s+)`;
const NOT_FROM = String.raw`(?![-–]\d|\s+(?:to|[-–])\s+\d{1,2}(?::\d{2}|\s?[ap]\.?m))`;
/** Nor of "fri-sun", "mon/wed", "dec 28-30" or "12/28 to 12/30", the same way. */
const DAYS = `(?:\\d{4}-\\d{2}-\\d{2}|(?:${WEEKDAY_WORDS})|(?:${MONTH_WORDS})\\.?\\s+\\d{1,2}|\\d{1,2}/\\d{1,2})`;
const TO = String.raw`(?:\s?[-–]\s?|/|\s+to\s+)`;
const ONE_DAY = `(?<!${START}${DAYS}${TO})`;
const NOT_FROM_DAY = `(?!${TO}${DAYS}${END}|[-–]\\d{1,2}(?![\\d:]|\\s?[ap]\\.?m))`;
/**
 * Not "the SAT" or "The Sun Also Rises", nor "the Friday after break", which
 * isn't the coming one. "The Friday quiz" is.
 */
const NOT_THE = `(?<!${START}the\\s+(?=(?:sat|sun)(?!\\p{L})|(?:${WEEKDAY_WORDS})\\s+(?:after|before)(?!\\p{L})))`;
/** A date's own weekday goes with it: "Friday, Oct 16". */
const ITS_DAY = String.raw`(?:(?:${WEEKDAY_WORDS})\.?,?\s+)?`;
const ORDINAL = `(?:st|nd|rd|th)?`;
/** Where a day's words end: nothing after them, or a time or a course. */
const DAY_ENDS = String.raw`(?=[\s,.;!)]*(?:$|at\s+\d|(?:(?:at|by|for)\s+|@\s*)?(?:noon|midnight|eod|\d{1,2}(?::\d{2}|\s?[ap]\.?m)|\p{L}{2,7}\s?\d{3}\p{L}?${END})))`;
/**
 * The part of a day that goes with it, so "hw due sunday night" isn't "hw
 * night". "Sunday morning run" is a morning run.
 */
const PART_OF_DAY = String.raw`(?:\s+(?:morning|afternoon|evening|night)${DAY_ENDS})?`;

interface Candidate {
  kind: QuickAddKind;
  start: number;
  end: number;
  value: IsoDate | number | CourseCode;
}

type Rule = {
  kind: QuickAddKind;
  pattern: RegExp;
  read: (match: RegExpExecArray, ctx: Context) => Candidate["value"] | null;
};

interface Context {
  today: IsoDate;
  weekStart: WeekStart;
  courses: ReadonlyMap<string, CourseCode>;
  /**
   * Which half of the day the date read says: "tonight" and "friday night" are
   * the evening, "friday morning" the morning (dates are read before times).
   */
  half: "morning" | "night" | null;
}

const rx = (source: string) => new RegExp(source, "giu");

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function isoOf(year: number, month: number, day: number): IsoDate | null {
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month))
    return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${year}-${pad(month)}-${pad(day)}`;
}

/**
 * A month and day without a year: this year's, unless that's more than a
 * month gone (Todo keeps 30 days back), then next year's. "jan 20" typed in
 * November is the coming January.
 */
function nextMonthDay(
  month: number,
  day: number,
  today: IsoDate,
): IsoDate | null {
  const year = Number(today.slice(0, 4));
  const date = isoOf(year, month, day);
  if (date === null) return isoOf(year + 1, month, day);
  return date < addDays(today, -30) ? isoOf(year + 1, month, day) : date;
}

function fullYear(text: string | undefined, today: IsoDate): number | null {
  if (text === undefined) return null;
  const n = Number(text);
  if (text.length === 2) return 2000 + n;
  return text.length === 4 ? n : Number(today.slice(0, 4));
}

/** The next `day` on or after `today`: "fri" on a Friday is today. */
function comingWeekday(day: Day, today: IsoDate): IsoDate {
  const from = DAY_ORDER.indexOf(weekdayOf(today));
  const to = DAY_ORDER.indexOf(day);
  return addDays(today, (to - from + 7) % 7);
}

/** The next `day` of a month on or after `today`: "the 31st" skips a month without one. */
function comingDayOfMonth(day: number, today: IsoDate): IsoDate | null {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  // No two months in a row lack the same day, so three have the coming one.
  for (const ahead of [0, 1, 2]) {
    const m = month - 1 + ahead;
    const date = isoOf(year + Math.floor(m / 12), (m % 12) + 1, day);
    if (date !== null && date >= today) return date;
  }
  return null;
}

/** 1–12 with am/pm, or a 24-hour clock, as minutes after midnight. */
function clock(
  hourText: string,
  minuteText: string | undefined,
  meridiem: string | undefined,
): number | null {
  const hour = Number(hourText);
  const minute = minuteText === undefined ? 0 : Number(minuteText);
  if (minute > 59) return null;
  if (meridiem !== undefined) {
    if (hour < 1 || hour > 12) return null;
    const pm = meridiem.toLowerCase().startsWith("p");
    return ((hour % 12) + (pm ? 12 : 0)) * 60 + minute;
  }
  if (hour > 23) return null;
  return hour * 60 + minute;
}

/** What may follow "by 5" for it to be a time: nothing, a day or a course. */
const ENDS_BY = new RegExp(
  `^[\\s,.;!]*(?:$|(?:(?:on|for)\\s+)?(?:(?:next\\s+|this\\s+)?(?:today|tonight|tod|tomorrow|tmrw|tmr|tmw|week|${DAYS})|[a-z]{4}\\s?\\d{3}[a-z]{0,2})${END})`,
  "iu",
);

// In order of preference: where two overlap, the earlier rule wins
// ("exam 2 oct 14" is October 14th, not "2 oct").
const RULES: readonly Rule[] = [
  {
    // "oct 14", "October 14th", "oct. 14, 2026"
    kind: "date",
    pattern: rx(
      `${START}${ONE_DAY}${LEAD}${ITS_DAY}(${MONTH_WORDS})\\.?\\s+(\\d{1,2})${ORDINAL}(?:,?\\s+(\\d{4}))?${END}${NOT_FROM_DAY}`,
    ),
    read: (m, { today }) => {
      const month = MONTHS[(m[1] ?? "").toLowerCase()] ?? 0;
      const day = Number(m[2]);
      const year = fullYear(m[3], today);
      return year === null
        ? nextMonthDay(month, day, today)
        : isoOf(year, month, day);
    },
  },
  {
    // "2026-10-14", not "2026-12-28 to 2026-12-30"
    kind: "date",
    pattern: rx(
      `${START}${ONE_DAY}${LEAD}(\\d{4})-(\\d{2})-(\\d{2})${END}${NOT_FROM_DAY}`,
    ),
    read: (m) => isoOf(Number(m[1]), Number(m[2]), Number(m[3])),
  },
  {
    // "10/14", "10/14/26", "10/14/2026"
    // Not "1/2 of the chapter".
    kind: "date",
    pattern: rx(
      `${START}${ONE_DAY}${LEAD}${ITS_DAY}(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?${END}(?!\\s+of\\b)${NOT_FROM_DAY}`,
    ),
    read: (m, { today }) => {
      const month = Number(m[1]);
      const day = Number(m[2]);
      const year = fullYear(m[3], today);
      return year === null
        ? nextMonthDay(month, day, today)
        : isoOf(year, month, day);
    },
  },
  {
    // "14 oct", "14th October"
    kind: "date",
    pattern: rx(
      `${START}${LEAD}${ITS_DAY}(\\d{1,2})${ORDINAL}\\s+(${MONTH_WORDS})\\.?(?:,?\\s+(\\d{4}))?${END}`,
    ),
    read: (m, { today }) => {
      const month = MONTHS[(m[2] ?? "").toLowerCase()] ?? 0;
      const day = Number(m[1]);
      const year = fullYear(m[3], today);
      return year === null
        ? nextMonthDay(month, day, today)
        : isoOf(year, month, day);
    },
  },
  {
    kind: "date",
    pattern: rx(`${START}${LEAD}(today|tonight|tod)${END}`),
    read: (_, { today }) => today,
  },
  {
    kind: "date",
    pattern: rx(`${START}${LEAD}(tomorrow|tmrw|tmr|tmw)${PART_OF_DAY}${END}`),
    read: (_, { today }) => addDays(today, 1),
  },
  {
    // "in 3 days", "in a week", "in 2 weeks"
    kind: "date",
    pattern: rx(`${START}${LEAD}in\\s+(a|an|\\d{1,3})\\s+(days?|weeks?)${END}`),
    read: (m, { today }) => {
      const n = /^an?$/i.test(m[1] ?? "") ? 1 : Number(m[1]);
      return addDays(today, /^w/i.test(m[2] ?? "") ? n * 7 : n);
    },
  },
  {
    // "next week": the day it starts on (Monday, or Sunday by the setting).
    kind: "date",
    pattern: rx(`${START}${LEAD}next\\s+week${END}`),
    read: (_, { today, weekStart }) =>
      addDays(weekStartOf(today, weekStart), 7),
  },
  {
    // "next fri": that day of next week.
    kind: "date",
    pattern: rx(
      `${START}${LEAD}next\\s+(${WEEKDAY_WORDS})\\.?${PART_OF_DAY}${END}`,
    ),
    read: (m, { today, weekStart }) => {
      const day = WEEKDAYS[(m[1] ?? "").toLowerCase()];
      if (!day) return null;
      const next = addDays(weekStartOf(today, weekStart), 7);
      return comingWeekday(day, next);
    },
  },
  {
    // "fri", "this friday": the coming one, today included.
    kind: "date",
    pattern: rx(
      `${START}${NOT_THE}${ONE_DAY}${LEAD}(?:this\\s+)?(${WEEKDAY_WORDS})\\.?${PART_OF_DAY}${END}${NOT_FROM_DAY}`,
    ),
    read: (m, { today }) => {
      const day = WEEKDAYS[(m[1] ?? "").toLowerCase()];
      return day ? comingWeekday(day, today) : null;
    },
  },
  {
    // "the 15th", "due on the 1st": the coming one. Only where a date can end,
    // so "the 3rd chapter" and "the 19th century" are the title's.
    kind: "date",
    pattern: rx(
      `${START}${LEAD}the\\s+(\\d{1,2})(?:st|nd|rd|th)${END}${DAY_ENDS}`,
    ),
    read: (m, { today }) => comingDayOfMonth(Number(m[1]), today),
  },
  {
    // "5pm", "11:59 p.m.", "at 5:30pm", "by 9am"
    kind: "time",
    // A lone "a" or "p" only right after the number: "3 a day" isn't 3am. And
    // "hw 4a" is a problem's part, unless "at" or minutes say it's a time.
    pattern: rx(
      `${START}${ONE_TIME}(${LEADS})(\\d{1,2})(?::(\\d{2}))?(?:\\s?([ap])\\.?m\\.?|([ap]))${END}${NOT_FROM}`,
    ),
    read: (m) =>
      m[5]?.toLowerCase() === "a" && !m[1] && m[3] === undefined
        ? null
        : clock(m[2] ?? "", m[3], m[4] ?? m[5]),
  },
  {
    // "noon", "midnight" (the end of that day, as ELMS means it), "eod"
    kind: "time",
    pattern: rx(`${START}${LEAD}(noon|midnight|eod|end of day)${END}`),
    read: (m) =>
      (m[1] ?? "").toLowerCase() === "noon" ? 12 * 60 : 23 * 60 + 59,
  },
  {
    // "at 17:00", "17:00", "at 5", "5:30" (1–7 read as afternoon, 8–11 as
    // morning, but 11:59 is the end of the day)
    kind: "time",
    pattern: rx(
      `${START}${ONE_TIME}(${LEADS})(\\d{1,2})(?::(\\d{2}))?${END}${NOT_FROM}`,
    ),
    read: (m, { half }) => {
      // "due by 5" too, but not "cut it by 5 pages".
      const after = m.input.slice(m.index + m[0].length);
      const at =
        /(?:at\s+|@\s*)$/i.test(m[1] ?? "") ||
        (/by\s+$/i.test(m[1] ?? "") && ENDS_BY.test(after));
      const [, , hourText = "", minuteText] = m;
      const hour = Number(hourText);
      const twelve = hour >= 1 && hour <= 12;
      // "17:00" and "05:30" are a 24-hour clock's.
      if (minuteText !== undefined && (!twelve || hourText.startsWith("0")))
        return clock(hourText, minuteText, undefined);
      // A bare number is a count ("ch 4"), unless "at" says it's a time.
      if (!twelve || (!at && minuteText === undefined)) return null;
      // "tonight at 8" is the evening, and "tonight at 12" is midnight.
      if (half === "night" && hour === 12 && Number(minuteText ?? 0) === 0)
        return 23 * 60 + 59;
      const pm =
        half === "night" ||
        (hour < 8 && half !== "morning") ||
        hour === 12 ||
        (hour === 11 && minuteText === "59");
      return clock(hourText, minuteText, pm ? "pm" : "am");
    },
  },
  {
    // "cmsc351", "HIST 200", "for hist200", "cs351": a course the person has,
    // by its department's nickname too (~/core/search/nicknames). The "in" of
    // "turn in cmsc351 essay" stays with its verb.
    kind: "course",
    pattern: rx(
      `${START}(?:(?:for|(?<!(?:turn|hand|check|log|sign|fill)\\s+)in)\\s+)?(\\p{L}{2,7})\\s?(\\d{3}\\p{L}?)${END}`,
    ),
    read: (m, { courses }) =>
      courses.get(
        `${nicknamedDept(m[1] ?? "") ?? m[1]}${m[2] ?? ""}`.toUpperCase(),
      ) ?? null,
  },
];

/**
 * Reads a task as typed: at most one date, time and course, where each is
 * in the text, and the rest as the title. A time with no date is today's if
 * it's still ahead, else tomorrow's, the way "5pm" reads.
 */
export function parseQuickAdd(
  text: string,
  { now, courses, weekStart = "monday", ignore }: QuickAddOptions,
): QuickAddParse {
  const clockNow = newYorkClock(now);
  const ctx: Context = {
    today: clockNow.date,
    weekStart,
    courses: new Map(courses.map((c) => [c.toUpperCase(), c])),
    half: null,
  };
  const taken: Candidate[] = [];
  for (const rule of RULES) {
    if (ignore?.has(rule.kind)) continue;
    if (taken.some((c) => c.kind === rule.kind)) continue;
    rule.pattern.lastIndex = 0;
    for (const match of text.matchAll(rule.pattern)) {
      const start = match.index;
      const end = start + match[0].length;
      if (taken.some((c) => start < c.end && c.start < end)) continue;
      const value = rule.read(match, ctx);
      if (value === null) continue;
      taken.push({ kind: rule.kind, start, end, value });
      if (/(?:night|evening)$/i.test(match[0])) ctx.half = "night";
      if (/morning$/i.test(match[0])) ctx.half = "morning";
      break;
    }
  }
  taken.sort((a, b) => a.start - b.start);

  let title = "";
  let at = 0;
  for (const part of taken) {
    title += `${text.slice(at, part.start)} `;
    at = part.end;
  }
  title += text.slice(at);

  const value = (kind: QuickAddKind) =>
    taken.find((c) => c.kind === kind)?.value ?? null;
  const time = value("time") as number | null;
  let date = value("date") as IsoDate | null;
  if (date === null && time !== null) date = comingTime(time, now);

  return {
    title: tidyTitle(
      title,
      taken.length > 0 && !/[\p{L}\p{N}]/u.test(text.slice(at)),
    ),
    date,
    time,
    course: value("course") as CourseCode | null,
    parts: taken.map(({ kind, start, end }) => ({ kind, start, end })),
  };
}

/**
 * Spaces closed up, no empty "( )", and with a part `cut` from its end, no
 * dangling "for" or comma where it was ("cmsc351 what to look for" keeps its
 * own). "in" stays: it's the title's ("turn in fri").
 */
function tidyTitle(text: string, cut: boolean): string {
  return text
    .replace(/\([\s,;:-]*\)/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim()
    .replace(
      cut ? /(?:[\s,;:-]+|\s+(?:due|by|on|at|for|the))+$/iu : /[\s,;:-]+$/u,
      "",
    )
    .replace(/^[\s,;:-]+/u, "")
    .trim();
}

/** What a task has before any words: the day clicked, the task being edited, or what was picked. */
export type QuickAddBase = Omit<TaskFields, "title">;

/** A new task, started on no day. */
export const NOTHING_SET: QuickAddBase = {
  courseCode: null,
  dueDate: null,
  dueTime: null,
};

/**
 * The task these words make: what was read from them over what was there. A
 * time alone goes on the day there already is, and only without one on the
 * next day it comes round. The title can't be empty (the words typed stand
 * in when everything was recognized: "cmsc351 fri").
 */
export function quickAddFields(
  text: string,
  parse: QuickAddParse,
  base: QuickAddBase = NOTHING_SET,
): TaskFields | null {
  const title = parse.title || text.replace(/\s+/g, " ").trim();
  if (title === "") return null;
  return { title: title.slice(0, 300), ...quickAddDue(parse, base) };
}

/** `quickAddFields` without its title: what the composer's controls say. */
export function quickAddDue(
  parse: QuickAddParse,
  base: QuickAddBase = NOTHING_SET,
): QuickAddBase {
  const named = parse.parts.some((p) => p.kind === "date");
  const dueDate = named ? parse.date : (base.dueDate ?? parse.date);
  return {
    courseCode: parse.course ?? base.courseCode,
    dueDate,
    dueTime: dueDate === null ? null : (parse.time ?? base.dueTime),
  };
}

/** The text without the words read as one of these: something was picked in their place. */
export function withoutWords(
  text: string,
  parse: QuickAddParse,
  kinds: readonly QuickAddKind[],
): string {
  const cut = parse.parts.filter((part) => kinds.includes(part.kind));
  if (cut.length === 0) return text;
  let out = "";
  let at = 0;
  for (const part of cut) {
    out += `${text.slice(at, part.start)} `;
    at = part.end;
  }
  return (out + text.slice(at)).replace(/\s+/g, " ").trim();
}

/** A time picked with no day: today if it's still ahead, else tomorrow, as "5pm" reads. */
export function comingTime(minutes: number, now: number): IsoDate {
  const at = newYorkClock(now);
  return minutes > at.minutes ? at.date : addDays(at.date, 1);
}
