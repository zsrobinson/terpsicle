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
 * The line under the title: "Week 15 of Fall 2026" while the term's
 * classes meet (from its published calendar), the term's name around them
 * (finals, or before the calendar loads), and "Between semesters" when no
 * term is in session.
 */
export function homeStatusLine(
  today: IsoDate,
  tags: TermTags,
  calendars: readonly AcademicCalendar[],
): string {
  if (tags.now === null) return "Between semesters";
  const week = termWeek(today, tags.now, calendars);
  return week === null
    ? termLabel(tags.now)
    : `Week ${week} of ${termLabel(tags.now)}`;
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
