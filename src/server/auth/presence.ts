import { SESSION_COOKIE } from "~/core/routing";

// Whether a page's request comes with a session, by its cookie's presence
// alone: no value is used, no one is looked up, and an expired one counts
// until /api/me says otherwise. It decides what a page's first paint looks
// like and how its HTML may be cached, never what anyone may see or do
// (that's ./session.ts and the route table's `auth`). Here because only
// src/server/auth reads the session cookie (docs/AUTH.md).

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

/** Whether a request comes with a session cookie. */
export function carriesSession(request: Request): boolean {
  return hasSessionCookie(request.headers.get("Cookie"));
}
