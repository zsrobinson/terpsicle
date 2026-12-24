import { termLabel } from "../catalog/terms";
import { weekdayOf } from "../ics/dates";
import type { AcademicCalendar, IsoDate, TermId } from "../schema";
import { DAY_LONG_NAMES } from "../time/format";
import { termWeek } from "./week";

// Home's header (docs/PRODUCT-MODEL.md §3, "/home"): the day is the page's
// title, and where the term is its status line. Pure: the page passes the
// date.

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
 * they do, "Fall 2026 classes are over" through finals, the term's name
 * without a calendar or on days only your own classes meet (`meeting`: a
 * section with dates outside the term's), and "Between semesters" with no term to name.
 */
export function homeStatusLine(
  today: IsoDate,
  termId: TermId | null,
  calendars: readonly AcademicCalendar[],
  meeting: boolean,
): string {
  if (termId === null) return "Between semesters";
  const week = termWeek(today, termId, calendars);
  if (week !== null) return `Week ${week} of ${termLabel(termId)}`;
  const calendar = calendars.find((c) => c.termId === termId);
  if (meeting || calendar?.status !== "published") return termLabel(termId);
  return today < calendar.classesStart
    ? `${termLabel(termId)} starts ${homeTitle(calendar.classesStart)}`
    : `${termLabel(termId)} classes are over`;
}
