import type { TermTags } from "../catalog/term-tag";
import { termLabel } from "../catalog/terms";
import { weekdayOf } from "../ics/dates";
import type { AcademicCalendar, IsoDate, Plan, TermId } from "../schema";
import { DAY_LONG_NAMES } from "../time/format";
import { termWeek } from "./week";

// Home's header and its one empty state (docs/PRODUCT-MODEL.md §3,
// "/home"): the day is the page's title, the week of the term its status
// line, and with no plan anywhere, the one thing to do is build the
// schedule for the term students are registering for. Pure: the page
// passes the campus's date.

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** "Monday, December 7": the campus's day, Home's `<h1>`. */
export function homeTitle(today: IsoDate): string {
  const [, month, day] = today.split("-").map(Number);
  return `${DAY_LONG_NAMES[weekdayOf(today)]}, ${MONTH_NAMES[(month ?? 1) - 1] ?? ""} ${day ?? ""}`;
}

/**
 * The line under the title, about Today's term (`todayTerm`), so the page
 * names one term: "Week 15 of Fall 2026" while its classes meet (from its
 * published calendar), "Spring 2027 starts Wednesday, January 27" before
 * they do (Today's card doesn't repeat the day), the term's name around
 * them (finals, or without a calendar), and "Between semesters" with no
 * term to name.
 */
export function homeStatusLine(
  today: IsoDate,
  termId: TermId | null,
  calendars: readonly AcademicCalendar[],
): string {
  if (termId === null) return "Between semesters";
  const week = termWeek(today, termId, calendars);
  if (week !== null) return `Week ${week} of ${termLabel(termId)}`;
  const calendar = calendars.find((c) => c.termId === termId);
  return calendar?.status === "published" && today < calendar.classesStart
    ? `${termLabel(termId)} starts ${homeTitle(calendar.classesStart)}`
    : termLabel(termId);
}

/**
 * The term students are registering for: the next fall or spring to start,
 * or the one in session when none is ahead (never, in practice).
 */
export function registeringTerm(tags: TermTags): TermId | null {
  return tags.next ?? tags.now;
}

/**
 * Home's empty state: no plan anywhere on this device, neither a schedule
 * plan with a course in it, in any term, nor a four-year plan.
 */
export function isHomeEmpty(local: {
  plans: readonly Pick<Plan, "courses">[];
  fourYear: unknown;
}): boolean {
  return (
    local.fourYear === null && local.plans.every((p) => p.courses.length === 0)
  );
}
