// The site's paths, and who skips the marketing page at `/` (docs/V2.md §2):
// anyone with a session, or with something of their own saved in this
// browser, goes straight to the scheduler; `/?stay` and the browser's own
// Back and Forward always show the marketing page.

/** The scheduler. Share links, deep links and emails all point here. */
export const SCHEDULE_PATH = "/schedule";

/**
 * Home: where the installed app opens (the manifest's `start_url`), a few
 * facts from each product. The phone's tab bar's first tab, and the family
 * bar's wordmark on a desktop.
 */
export const HOME_PATH = "/home";

/** The session cookie (docs/V2.md §4.3). `/` checks only that it's there. */
export const SESSION_COOKIE = "__Host-session";

/**
 * localStorage key the scheduler sets to "1" once this browser holds
 * something of someone's own (`hasOwnWork`), so `/` can skip the marketing page before first paint.
 */
export const RETURNING_FLAG_KEY = "terpsicle:returning";

/** `/?stay`: the marketing page even for returning visitors ("About Terpsicle"). */
export const STAY_PARAM = "stay";

/** The owner's panel (docs/V2.md §10): `/admin`, `/admin/decisions` and the page kit. */
export const ADMIN_PATH = "/admin";
export const ADMIN_DECISIONS_PATH = "/admin/decisions";
/** The feedback inbox (docs/FEEDBACK.md). */
export const ADMIN_FEEDBACK_PATH = "/admin/feedback";

/** The semesters whose grade data to ask the university for (V2.md §10). */
export const ADMIN_GRADES_PATH = "/admin/grades";

/** Every piece of the page kit, in every state (docs/COHESION.md §3, Phase 2). */
export const ADMIN_KIT_PATH = "/admin/kit";

/** Whether a path is one of the admin pages, which only admins may load. */
export function isAdminPath(pathname: string): boolean {
  return pathname === ADMIN_PATH || pathname.startsWith(`${ADMIN_PATH}/`);
}

/** Whether a query string (`?stay`, `?a=1&stay=1`) asks to stay on `/`. */
export function wantsToStay(search: string): boolean {
  return new URLSearchParams(search).has(STAY_PARAM);
}

/** The saved rows `hasOwnWork` looks at: as stored, so nothing is certain. */
export interface SavedWork {
  plans: readonly { termId?: unknown; courses?: readonly unknown[] }[];
  blocks: readonly unknown[];
  fourYear: readonly {
    entries?: readonly unknown[];
    template?: unknown;
  }[];
}

/**
 * Whether what's saved in this browser holds something a person made: a
 * schedule with a course in it (placed or saved for later), a time block, a
 * second schedule in a term, or a four-year plan with anything in it.
 * Opening Schedule makes an empty "Schedule A", and opening Plan an empty
 * "My plan": those are the app's, and someone who only looked around hasn't
 * read the marketing page yet.
 *
 * Stringified into the head of `/` (features/marketing/returning.ts), so it
 * must be self-contained: no imports, no references outside itself.
 */
export function hasOwnWork({ plans, blocks, fourYear }: SavedWork): boolean {
  const terms = plans.map((plan) => plan.termId);
  return (
    blocks.length > 0 ||
    plans.some((plan) => (plan.courses?.length ?? 0) > 0) ||
    new Set(terms).size < terms.length ||
    fourYear.some((doc) => (doc.entries?.length ?? 0) > 0 || !!doc.template)
  );
}

/**
 * The rule for `/`: any one signal skips the marketing page, unless the
 * browser's Back or Forward led there, which always shows the page it left.
 * `ownWork` is null when it hasn't been read (the flag or the cookie already
 * decided). Self-contained, like `hasOwnWork`.
 */
export function shouldSkipMarketing({
  byHistory,
  hasSessionCookie,
  returningFlag,
  ownWork,
}: {
  byHistory: boolean;
  hasSessionCookie: boolean;
  returningFlag: boolean;
  ownWork: boolean | null;
}): boolean {
  if (byHistory) return false;
  return hasSessionCookie || returningFlag || ownWork === true;
}

/**
 * Where the Worker renders a page someone may not load (an admin page, for
 * anyone else): the app's 404, without the address they asked for, so the
 * page doesn't tell them whether it exists.
 */
export const NOT_FOUND_PATH = "/__not-found";
