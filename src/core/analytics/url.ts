// Keep the share codec out of the analytics chunk.
import { SIGNIN_ERROR_PARAM } from "../schema/auth";
import { isUnderRoute } from "./routes";

// A share link carries a whole plan, block labels included (DATA.md §8), and
// a chat room's path names a course and a section (V2.md §11), and so do the
// scheduler's drill-ins (`/schedule/course/CMSC351`), so URLs keep
// only their route and a few search params that describe the page.

/**
 * Search params that describe the page, not the person: a tab, a view, a
 * term, a step, where a link came from, a sign-in error code. Everything else
 * is dropped, and `plan` (a share link) becomes `plan=shared`.
 */
export const QUERY_ALLOWLIST: readonly string[] = [
  "tab",
  "view",
  "term",
  "semester",
  "step",
  "from",
  SIGNIN_ERROR_PARAM,
];

/** `SHARE_PARAM` in ~/core/share (a test keeps them equal). */
export const SHARE_LINK_PARAM = "plan";

/** What a share link's `plan` becomes: that it was one, not what it held. */
export const SHARED_PLAN_VALUE = "shared";

/**
 * Paths whose segments name a course, a section or a room, kept only as
 * their route pattern.
 */
const PATH_PATTERNS: readonly { route: string; params: readonly string[] }[] = [
  // A room: `/chat/CMSC351/0101`, or a professor's, which names them.
  { route: "/chat", params: [":course", ":room"] },
  // Plan and Schedule drill-ins: a course, and a connection between two of
  // the person's own sections. (`/schedule/result/…` is a run's own id.)
  { route: "/plan/course", params: [":code"] },
  { route: "/schedule/course", params: [":code"] },
  { route: "/schedule/connection", params: [":connectionId"] },
  { route: "/schedule/block", params: [":blockId"] },
  { route: "/schedule/result", params: [":resultId"] },
  // The calendar feed's link is a secret (V2.md §6.7): Settings' "Add to
  // Apple Calendar" is a link to it, and a click on it carries its href.
  { route: "/cal", params: [":token"] },
];

/** Allowlisted values are short words or ids, never free text. */
const SAFE_VALUE = /^[\w.-]{1,32}$/;

/** `/chat/<course>/<room>` → `/chat/:course/:room`. */
export function scrubPath(pathname: string): string {
  for (const { route, params } of PATH_PATTERNS) {
    if (!isUnderRoute(pathname, route)) continue;
    const rest = pathname.slice(route.length).split("/").filter(Boolean);
    return [route, ...rest.map((_, i) => params[i] ?? ":param")].join("/");
  }
  return pathname;
}

/** `?plan=…&tab=generate&q=x` → `?plan=shared&tab=generate`. */
export function scrubSearch(search: string): string {
  const out = new URLSearchParams();
  for (const [key, value] of new URLSearchParams(search)) {
    if (key === SHARE_LINK_PARAM) out.set(key, SHARED_PLAN_VALUE);
    else if (QUERY_ALLOWLIST.includes(key) && SAFE_VALUE.test(value))
      out.append(key, value);
  }
  const text = out.toString();
  return text ? `?${text}` : "";
}

/**
 * A URL with its path scrubbed, its search params allowlisted, and no hash
 * or credentials. Relative URLs stay relative; values that aren't URLs
 * (PostHog's `$direct`) pass through.
 */
export function scrubUrl(url: string): string {
  const absolute = /^[a-z][a-z0-9+.-]*:\/\//i.test(url);
  if (!absolute && !url.startsWith("/")) return url;
  let parsed: URL;
  try {
    parsed = new URL(url, "https://relative.invalid");
  } catch {
    return "";
  }
  const origin = absolute ? parsed.origin : "";
  return `${origin}${scrubPath(parsed.pathname)}${scrubSearch(parsed.search)}`;
}
