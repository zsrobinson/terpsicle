// The site's paths, and who skips the marketing page at `/` (docs/V2.md §2):
// anyone with a session, or with plans saved in this browser, goes straight
// to the scheduler; `/?stay` always shows the marketing page.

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
 * localStorage key the scheduler sets to "1" once this browser holds a plan,
 * so `/` can skip the marketing page before first paint.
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

/** Whether a `Cookie` header carries a non-empty session cookie. */
export function hasSessionCookie(cookieHeader: string | null): boolean {
  if (!cookieHeader) return false;
  return cookieHeader.split(";").some((pair) => {
    const eq = pair.indexOf("=");
    if (eq < 0) return false;
    return (
      pair.slice(0, eq).trim() === SESSION_COOKIE &&
      pair.slice(eq + 1).trim() !== ""
    );
  });
}

/** Whether a query string (`?stay`, `?a=1&stay=1`) asks to stay on `/`. */
export function wantsToStay(search: string): boolean {
  return new URLSearchParams(search).has(STAY_PARAM);
}

/**
 * The rule for `/`: any one signal skips the marketing page. `planCount` is
 * null when it hasn't been read (the flag or the cookie already decided).
 */
export function shouldSkipMarketing({
  hasSessionCookie,
  returningFlag,
  planCount,
}: {
  hasSessionCookie: boolean;
  returningFlag: boolean;
  planCount: number | null;
}): boolean {
  return hasSessionCookie || returningFlag || (planCount ?? 0) > 0;
}

/**
 * Where the Worker renders a page someone may not load (an admin page, for
 * anyone else): the app's 404, without the address they asked for, so the
 * page doesn't tell them whether it exists.
 */
export const NOT_FOUND_PATH = "/__not-found";
