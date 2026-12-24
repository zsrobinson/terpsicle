import type { AcademicCalendar, IsoDate, Term, TermId } from "../schema";
import { chatReadOnlyDay, seasonSpan, termSpan } from "./terms";

// Term tags (docs/V2.md §5.5): "Now" on the term in session and "Next" on
// the fall or spring you're planning, everywhere a term is named, so
// Schedule (usually Next) and Chat or Todo (Now) never leave you guessing
// which semester you're looking at. Worked out from the academic calendar
// the way Plan's term status is (`termSpan`: first day of classes through
// grades), so every product agrees.

export type TermTag = "now" | "next";

export type TermTags = {
  /** The term in session, if any: between two terms, none is. */
  readonly now: TermId | null;
  /** The first fall or spring still to start: the one you register for. */
  readonly next: TermId | null;
};

/** The terms that can be Now or Next on `today`: their calendars are worth having. */
export function termTagCandidates(today: IsoDate): TermId[] {
  const year = Number(today.slice(0, 4));
  return [
    `${year - 1}08`,
    `${year - 1}12`,
    `${year}01`,
    `${year}05`,
    `${year}08`,
    `${year + 1}01`,
  ];
}

/**
 * Now and Next on `today`. A term without a published calendar uses its
 * season's usual months. When two terms' spans overlap (one's grades
 * window and the next one's first days), the one that started last is Now.
 * Winter and summer are only ever Now, never Next.
 */
export function termTags(
  today: IsoDate,
  calendars: readonly AcademicCalendar[],
): TermTags {
  let now: { termId: TermId; start: IsoDate } | null = null;
  for (const termId of termTagCandidates(today)) {
    const { start, end } = termSpan(termId, calendars);
    if (today >= start && today <= end && (!now || start > now.start))
      now = { termId, start };
  }
  const next =
    termTagCandidates(today).find(
      (termId) =>
        isFallOrSpring(termId) &&
        termId !== now?.termId &&
        termSpan(termId, calendars).start > today,
    ) ?? null;
  return { now: now?.termId ?? null, next };
}

/**
 * Whether classes meet on `today` in a term: its published first to last
 * day of classes, without the exams and grades after them that `termTags`
 * counts as Now, else its season's usual months.
 */
export function classesUnderWay(
  termId: TermId,
  today: IsoDate,
  calendar: AcademicCalendar | null,
): boolean {
  const { start, end } =
    calendar?.status === "published"
      ? { start: calendar.classesStart, end: calendar.classesEnd }
      : seasonSpan(termId);
  return today >= start && today <= end;
}

/** The break or holiday a term's published calendar has on `date` ("Thanksgiving Recess"), or null. */
export function breakOn(
  date: IsoDate,
  calendar: AcademicCalendar | null,
): string | null {
  if (calendar?.status !== "published") return null;
  return (
    calendar.noClasses.find((b) => date >= b.start && date <= b.end)?.name ??
    null
  );
}

/** A term's tag, if it has one. */
export function termTagOf(termId: TermId, tags: TermTags): TermTag | null {
  if (termId === tags.now) return "now";
  if (termId === tags.next) return "next";
  return null;
}

/**
 * Whether a term's chat rooms still take messages on `today`, College
 * Park's date: before `chatReadOnlyDay`, the day the course's object turns
 * them read-only (`chatRetention`), so the two agree to the instant. A term
 * Testudo has archived with no published calendar is read-only already, as
 * it is in the object; one with neither, not yet.
 */
export function chatWritableOn(
  today: IsoDate,
  calendar: AcademicCalendar | null,
  term: Pick<Term, "status"> | null,
): boolean {
  const day = chatReadOnlyDay(calendar);
  if (day !== null) return today < day;
  return term?.status !== "archived";
}

/**
 * Whether a term's seats are past acting on: Testudo has dropped it, or its
 * last day of classes is behind us. Through finals Testudo still lists it, and
 * nobody's adding a class.
 */
export function seatsSettled(
  today: IsoDate,
  calendar: AcademicCalendar | null,
  term: Pick<Term, "status"> | null,
): boolean {
  return (
    term?.status === "archived" ||
    (calendar?.status === "published" && today > calendar.classesEnd)
  );
}

/** Whether a term is a fall or a spring: the terms everyone is in. */
export function isFallOrSpring(termId: TermId): boolean {
  return termId.endsWith("01") || termId.endsWith("08");
}

/**
 * Chat's term (docs/decisions.md, "Chat is for this term only"): of the terms
 * Testudo lists whose rooms still take messages (`chatWritableOn`), the one in
 * session, the one that started last when two overlap as in `termTags`; between
 * terms, the next one to start. So Chat moves on the day a term's rooms turn
 * read-only, not when its grades are in.
 *
 * A winter or summer counts only for someone with a class in it (`taking`, from
 * their synced plans: `takingClassesIn`): a student with only a Spring schedule
 * is on Spring from the day Fall's rooms close. As in `todayTerm`, a term
 * planned comes before the fall or spring after it.
 *
 * Only listed terms, since rooms come from a term's catalog. A list with
 * nothing in session or to come (a catalog that stopped moving, like the
 * mock's) gives its newest term, read-only or not. Null only for an empty list.
 */
export function chatTerm(
  today: IsoDate,
  listed: readonly Pick<Term, "id" | "status">[],
  calendars: readonly AcademicCalendar[],
  taking: (termId: TermId) => boolean,
): TermId | null {
  let inSession: { termId: TermId; start: IsoDate } | null = null;
  let upcoming: { termId: TermId; start: IsoDate } | null = null;
  for (const term of listed) {
    const termId = term.id;
    if (!isFallOrSpring(termId) && !taking(termId)) continue;
    const calendar = calendars.find((c) => c.termId === termId) ?? null;
    if (!chatWritableOn(today, calendar, term)) continue;
    const { start, end } = termSpan(termId, calendars);
    if (today >= start && today <= end) {
      if (!inSession || start > inSession.start) inSession = { termId, start };
    } else if (start > today && (!upcoming || start < upcoming.start))
      upcoming = { termId, start };
  }
  const newest =
    listed.map((t) => t.id).sort((a, b) => b.localeCompare(a))[0] ?? null;
  return inSession?.termId ?? upcoming?.termId ?? newest;
}

/** The terms still to start on `today`, the first to start first. */
export function upcomingTerms(
  today: IsoDate,
  calendars: readonly AcademicCalendar[],
): TermId[] {
  const startOf = (termId: TermId) => termSpan(termId, calendars).start;
  // This year's winter too: Now and Next never need it, being neither.
  return [...termTagCandidates(today), `${today.slice(0, 4)}12`]
    .filter((termId) => startOf(termId) > today)
    .sort((a, b) => startOf(a).localeCompare(startOf(b)));
}

/**
 * The term Home's Today is about: the one its words name and its link opens,
 * from this one rule so the two can't part. The term in session (`tags.now`)
 * while its classes or finals can still be on, before the day its chat rooms
 * turn read-only (`chatReadOnlyDay`, which covers the exams), and while Testudo
 * lists it, since Schedule opens only a listed term. After that, the next term
 * to start, as Chat's is: the first, any season, with a plan on this device
 * (`planned`), else the next fall or spring. A section's own dates can fall
 * outside its term's (`meeting`: the term's plan has classes on): the term in
 * session stays while it has any, and once its classes are over, one still to
 * start whose plan has begun takes its place. `listed` is null until Testudo's
 * list is read.
 */
export function todayTerm(
  today: IsoDate,
  tags: TermTags,
  calendars: readonly AcademicCalendar[],
  listed: readonly TermId[] | null,
  planned: (termId: TermId) => boolean,
  meeting: (termId: TermId) => boolean,
): TermId | null {
  const opens = (termId: TermId) => listed === null || listed.includes(termId);
  const upcoming = upcomingTerms(today, calendars).filter(opens);
  const begun = upcoming.find(meeting);
  if (tags.now !== null && opens(tags.now)) {
    const calendar = calendars.find((c) => c.termId === tags.now) ?? null;
    if (meeting(tags.now)) return tags.now;
    const over =
      calendar?.status === "published" && today > calendar.classesEnd;
    const readOnly = chatReadOnlyDay(calendar);
    if (!(over && begun) && (readOnly === null || today < readOnly))
      return tags.now;
  }
  return (
    begun ??
    upcoming.find(planned) ??
    upcoming.find(isFallOrSpring) ??
    upcoming[0] ??
    null
  );
}
