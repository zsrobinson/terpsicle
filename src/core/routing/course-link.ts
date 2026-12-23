import type { CourseLinkView } from "~/core/schema/course-link-url";
import type { PlanTab } from "~/core/schema/plan-url";
import type { CourseCode, RailTab, TermId } from "~/core/schema/primitives";
import type { ScheduleSearch } from "~/core/schema/schedule-url";
import { PLAN_VIEW_PATHS } from "./plan-location";
import { TAB_PATHS } from "./schedule-location";

// Where a course code goes (docs/PRODUCT-MODEL.md §2.6): a course opens in
// the panel of the workbench that can act on it. Inside Plan that's Plan's
// own drill-in, over the view you're on; anywhere else it's Schedule's, in
// the course's term, over Courses: their own list, so Back stays in Schedule
// and never opens a search they didn't make.

/** Schedule's drill-in for a course, as router navigate options. */
export function scheduleCourseLocation(
  code: CourseCode,
  termId: TermId | null,
  view?: CourseLinkView,
) {
  return {
    to: "/schedule/course/$code" as const,
    params: { code },
    search: {
      tab: "courses" as const,
      ...(termId ? { term: termId } : {}),
    },
    // Sections are the panel's top: no jump. The rest is where to land
    // (`withJump`, features/schedule/schedule-nav.ts).
    ...(view && view !== "sections" ? { hash: view } : {}),
  };
}

/** Plan's drill-in for a course, over the view `tab` (Overview when absent). */
export function planCourseLocation(code: CourseCode, tab: PlanTab | null) {
  return {
    to: "/plan/course/$code" as const,
    params: { code },
    search: tab && tab !== "overview" ? { tab } : {},
  };
}

/** Whether a path is Plan's (where a course opens in Plan's drill-in). */
export function inPlan(pathname: string): boolean {
  return pathname === "/plan" || pathname.startsWith("/plan/");
}

/** The Plan view a path shows; null for a drill-in or a path outside Plan. */
export function planTabAt(pathname: string): PlanTab | null {
  const path = pathname.replace(/\/$/, "") || "/";
  const found = Object.entries(PLAN_VIEW_PATHS).find(([, p]) => p === path);
  return found ? (found[0] as PlanTab) : null;
}

/** The Schedule tab a path shows; null for a drill-in or a path outside it. */
export function scheduleTabAt(pathname: string): RailTab | null {
  const path = pathname.replace(/\/$/, "") || "/";
  const found = Object.entries(TAB_PATHS).find(([, p]) => p === path);
  return found ? (found[0] as RailTab) : null;
}

/** The params a Schedule view keeps when a course opens over it. */
const SCHEDULE_KEEPS = ["plan", "demo", "term", "planId"] as const;

/**
 * Schedule's drill-in over the tab on screen, keeping the plan and term
 * the URL already names: a course code inside Schedule opens as the
 * scheduler's own rows do.
 */
export function scheduleCourseOverTab(code: CourseCode, tab: RailTab) {
  return {
    to: "/schedule/course/$code" as const,
    params: { code },
    search: (prev: Partial<Record<string, unknown>>) => {
      const kept: Partial<ScheduleSearch> = {};
      for (const key of SCHEDULE_KEEPS)
        if (prev[key] !== undefined) Object.assign(kept, { [key]: prev[key] });
      return { ...kept, tab };
    },
  };
}

/**
 * Where a course code opens from a page at `pathname` (§2.6): Plan's
 * drill-in inside Plan, over the view on screen; Schedule's over the tab
 * on screen inside Schedule; anywhere else Schedule's, in `termId` (the
 * course's term where the page has one), over Courses.
 */
export function courseLocation(
  code: CourseCode,
  pathname: string,
  termId: TermId | null,
) {
  if (inPlan(pathname)) return planCourseLocation(code, planTabAt(pathname));
  const tab = scheduleTabAt(pathname);
  return tab
    ? scheduleCourseOverTab(code, tab)
    : scheduleCourseLocation(code, termId);
}
