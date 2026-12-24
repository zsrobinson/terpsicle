import {
  type AcademicCalendar,
  type DateSpan,
  type IsoDate,
  SEASON_BY_MONTH_CODE,
  type Term,
  type TermId,
} from "../schema";

/** A term id as Testudo names it ("Spring 2027"); winter `YYYY12` is named for the next year. */
export function termLabel(termId: string): string {
  const year = Number(termId.slice(0, 4));
  const code = termId.slice(4);
  const season =
    SEASON_BY_MONTH_CODE[code as keyof typeof SEASON_BY_MONTH_CODE];
  if (!season || !Number.isFinite(year)) return termId;
  const name = season.charAt(0).toUpperCase() + season.slice(1);
  return `${name} ${season === "winter" ? year + 1 : year}`;
}

/** "Spring 2027" → "Spring ’27": a term's name where a bar is short of room. */
export function shortTermName(name: string): string {
  return name.replace(/ \d{2}(\d{2})$/, " ’$1");
}

/**
 * The months each season usually runs, first day of classes through grades,
 * as [month-day, month-day] of the term's calendar year; winter runs in the
 * January after its id's year. They cover the whole year. For when the
 * provost's calendar isn't there (not published yet, or a page that doesn't
 * load them).
 */
const SEASON_SPAN = {
  "01": ["01-25", "05-31"],
  "05": ["06-01", "08-20"],
  "08": ["08-21", "12-31"],
  "12": ["01-01", "01-24"],
} as const;

/** A term's usual span by its season. */
export function seasonSpan(termId: TermId): { start: IsoDate; end: IsoDate } {
  const code = termId.slice(4) as keyof typeof SEASON_SPAN;
  const year = Number(termId.slice(0, 4)) + (code === "12" ? 1 : 0);
  const [start, end] = SEASON_SPAN[code];
  return { start: `${year}-${start}`, end: `${year}-${end}` };
}

/**
 * Whether a term's usual months are behind us: what Schedule reopens on
 * doesn't wait for a calendar to load to know.
 */
export function isTermPast(termId: TermId, today: IsoDate): boolean {
  return today > seasonSpan(termId).end;
}

/** Grades post and finals end within two weeks of the last day of classes. */
export const GRADES_GRACE_DAYS = 14;

/** A date `days` later, on UTC midnights so daylight saving never shifts it. */
function datePlusDays(date: IsoDate, days: number): IsoDate {
  const [y, m, d] = date.split("-").map(Number);
  const ms = Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + days);
  return new Date(ms).toISOString().slice(0, 10);
}

/** Days after the last day of classes that a course's chat rooms stay writable (V2.md §8.4). */
export const CHAT_WRITABLE_DAYS_AFTER_CLASSES = 10;

/**
 * The day a term's chat rooms turn read-only, from midnight starting it in
 * College Park: the 11th after the last day of classes, from the published
 * calendar; null without one. Chat's term (`chatTerm`) and the course's
 * object (`chatRetention`) both read it. Here, with the term's other
 * dates, so Schedule's first load can ask which term is Chat's without
 * loading Chat.
 */
export function chatReadOnlyDay(
  calendar: AcademicCalendar | null | undefined,
): IsoDate | null {
  return calendar?.status === "published"
    ? datePlusDays(calendar.classesEnd, CHAT_WRITABLE_DAYS_AFTER_CLASSES + 1)
    : null;
}

/**
 * A term's span: first day of classes through the end of the grace period,
 * from its published calendar, else its season's usual months. Plan's term
 * status and the term tags both read it, so they always agree. Here rather
 * than beside them so the scheduler's first load doesn't pull in the .ics
 * date code for it.
 */
export function termSpan(
  termId: TermId,
  calendars: readonly AcademicCalendar[],
): { start: IsoDate; end: IsoDate } {
  const calendar = calendars.find((c) => c.termId === termId);
  if (calendar?.status === "published")
    return {
      start: calendar.classesStart,
      end: datePlusDays(calendar.classesEnd, GRADES_GRACE_DAYS),
    };
  return seasonSpan(termId);
}

/**
 * The days a section can meet: its own dates where Testudo lists them, which
 * can start before the term's classes or run past them (a business course from
 * August 24, a Winter one from November), else the term's: its published
 * days of classes, or its season's usual months without them.
 */
export function meetingSpan(
  own: DateSpan | null | undefined,
  termId: TermId,
  calendar: AcademicCalendar | null,
): DateSpan {
  if (own) return own;
  return calendar?.status === "published"
    ? { start: calendar.classesStart, end: calendar.classesEnd }
    : seasonSpan(termId);
}

/**
 * The term whose usual months hold a date: Fall 2026 for 2026-10-01, Winter
 * 2027 (the `12` term of 2026) for 2027-01-10.
 */
export function seasonTermOf(date: IsoDate): TermId {
  const year = Number(date.slice(0, 4));
  const candidates: TermId[] = [
    `${year - 1}12`,
    `${year}01`,
    `${year}05`,
    `${year}08`,
  ];
  for (const termId of candidates) {
    const { start, end } = seasonSpan(termId);
    if (date >= start && date <= end) return termId;
  }
  // Unreachable while the spans cover the year; fall is the widest guess.
  return `${year}08`;
}

const MONTH_CODE_BY_SEASON = {
  spring: "01",
  summer: "05",
  fall: "08",
  winter: "12",
} as const;

/**
 * `termLabel` backwards: "Fall 2025" → its term id, "Winter 2027" → the
 * `YYYY12` of the year before. Any letter case; null for anything else.
 */
export function termIdFromLabel(label: string): TermId | null {
  const match = /^(spring|summer|fall|winter)\s+(\d{4})$/i.exec(label.trim());
  if (!match) return null;
  const season = (
    match[1] ?? ""
  ).toLowerCase() as keyof typeof MONTH_CODE_BY_SEASON;
  const year = Number(match[2]) - (season === "winter" ? 1 : 0);
  if (year < 1000) return null;
  return `${year}${MONTH_CODE_BY_SEASON[season]}`;
}

/**
 * The term to open (SPEC §3.0): the last one the person picked, if it still
 * exists; else the newest active fall or spring (the one people register
 * for); else the newest active term; else the newest term at all.
 */
export function pickTerm(
  terms: readonly Term[],
  lastTermId: TermId | null,
): Term | undefined {
  const remembered = lastTermId
    ? terms.find((t) => t.id === lastTermId)
    : undefined;
  if (remembered) return remembered;
  const newestFirst = [...terms].sort((a, b) => b.id.localeCompare(a.id));
  return (
    newestFirst.find(
      (t) =>
        t.status === "active" && (t.season === "fall" || t.season === "spring"),
    ) ??
    newestFirst.find((t) => t.status === "active") ??
    newestFirst[0]
  );
}
