import {
  BLOCK_PATH,
  CONNECTION_PATH,
  RESULT_PATH,
  TAB_PATHS,
} from "../routing/schedule-location";
import { OG_IMAGE, SITE_NAME } from "./origin";
import { type PageHead, pageHead } from "./page-head";

const suffix = ` · ${SITE_NAME}`;

// Schedule, Plan and Todo render only in the browser (`ssr: false`), but the
// router still renders the head of a layout route on the server, so these
// reach crawlers in the HTML. A view inside one (a rail tab, a drill-in, a
// filter in the URL) isn't a page of its own: every one canonicalizes to
// the product. The child routes have no head of their own, since only the
// layout's reaches the server.

export const SCHEDULE_PAGE_PATH = "/schedule";
export const PLAN_PAGE_PATH = "/plan";
export const TODO_PAGE_PATH = "/todo";

/**
 * Scheduler routes that show someone's own plan or what was made from it:
 * a generated schedule, a walk between two of their classes, a block of
 * theirs, their export and their registration list.
 */
export const PERSONAL_SCHEDULE_ROUTES: readonly string[] = [
  RESULT_PATH,
  CONNECTION_PATH,
  BLOCK_PATH,
  "/schedule/export",
  TAB_PATHS.register,
];

/** Where in the scheduler a request is, as the router matched it. */
export interface ScheduleAt {
  /** The deepest matched route's id: "/schedule/result/$resultId". */
  routeId: string | undefined;
  /** `?plan=`: a shared schedule is in the URL. */
  shared: boolean;
}

/**
 * The same title on every scheduler URL: the scheduler names the tab itself
 * once it loads (document-title.ts), and a title that changed on navigation
 * would make the router write over it.
 */
const SCHEDULE_TITLE = `UMD class scheduler with walking times and seat watches${suffix}`;

export function scheduleHead(at: ScheduleAt): PageHead {
  // A link carrying someone's schedule: a preview for the chat it's pasted
  // in, and nothing for search results.
  if (at.shared)
    return pageHead({
      title: SCHEDULE_TITLE,
      description:
        "A class schedule someone made with Terpsicle. Open it to see the week, or save a copy and make it yours.",
      path: SCHEDULE_PAGE_PATH,
      image: OG_IMAGE,
      noindex: true,
    });
  const personal =
    at.routeId !== undefined && PERSONAL_SCHEDULE_ROUTES.includes(at.routeId);
  return pageHead({
    title: SCHEDULE_TITLE,
    description:
      "Build your UMD class schedule from every section on Testudo. See overlaps and walking times, generate schedules that fit and watch for open seats. Free.",
    path: SCHEDULE_PAGE_PATH,
    image: OG_IMAGE,
    noindex: personal,
  });
}

/** Plan, every view: it works signed out, in this browser. */
export function planHead(): PageHead {
  return pageHead({
    title: `UMD four-year plan: credits, GenEds and prerequisites${suffix}`,
    description:
      "Plan your four years at UMD semester by semester. Track credits and GenEds, check prerequisites and see which terms a course is usually offered. Free.",
    path: PLAN_PAGE_PATH,
    image: OG_IMAGE,
  });
}

/**
 * Todo's week. Signed out it shows what Todo is (its front door); signed in
 * it's the reader's own week, which only their browser draws.
 */
export function todoHead(): PageHead {
  return pageHead({
    title: `ELMS due dates and your own tasks, a week at a time${suffix}`,
    description:
      "Todo puts what's due on ELMS for your UMD classes next to your own tasks, one week at a time. Sign in and connect ELMS to fill it. Free.",
    path: TODO_PAGE_PATH,
    image: OG_IMAGE,
  });
}
