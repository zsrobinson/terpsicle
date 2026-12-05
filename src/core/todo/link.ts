// The ELMS calendar feed link is a secret (docs/V3.md §3.2, §5.1): only its
// exact shape is accepted, on the browser and again on the server, and the
// answer to a bad one never echoes it.

/** The only hosts a feed, a redirect or an item link may be on. */
export const ELMS_HOSTS: readonly string[] = [
  "elms.umd.edu",
  "umd.instructure.com",
];

/**
 * The host that serves feeds. `elms.umd.edu` is UMD's landing page, not
 * Canvas: it answers 404 for every feed path, so a feed link pasted with it
 * is fetched from here instead.
 */
export const ELMS_FEED_HOST = "umd.instructure.com";

/** A feed link's path: `/feeds/calendars/user_<token>.ics`. */
const FEED_PATH = /^\/feeds\/calendars\/user_[A-Za-z0-9]{20,80}\.ics$/;

/**
 * The feed link in its one accepted form,
 * `https://umd.instructure.com/feeds/calendars/user_<token>.ics`, or null.
 * The same path on `elms.umd.edu` is accepted and moved to
 * `umd.instructure.com`, and `webcal://` (which some browsers copy) becomes
 * `https://`. Scheme and host are case-insensitive, like any URL's; nothing
 * else varies: no other host, port, credentials, path, query or fragment
 * passes.
 */
export function parseFeedLink(input: string): string | null {
  const match = /^(?:https|webcal):\/\/([^/]*)(\/.*)$/i.exec(input.trim());
  const host = match?.[1]?.toLowerCase() ?? "";
  if (!ELMS_HOSTS.includes(host)) return null;
  const path = FEED_PATH.exec(match?.[2] ?? "");
  return path ? `https://${ELMS_FEED_HOST}${path[0]}` : null;
}

/**
 * Why a pasted link isn't the feed link, so the form can say what to do
 * instead (never echoing the link): `not-a-link`; `course-feed`, one
 * course's calendar instead of the person's; `elms-page`, a page in ELMS;
 * `cut-off`, the feed link with part of it missing; `other-site`. Null when
 * `parseFeedLink` takes it.
 */
export type FeedLinkProblem =
  | "not-a-link"
  | "course-feed"
  | "elms-page"
  | "cut-off"
  | "other-site"
  /** A feed link with something else about it (a query, a port, http). */
  | "altered";

export function feedLinkProblem(input: string): FeedLinkProblem | null {
  if (parseFeedLink(input) !== null) return null;
  // Read loosely, only to say what it is: a scheme or not, any host.
  const link = /^(?:[a-z]+:\/\/)?([^/\s]+)(\/\S*)?$/i.exec(input.trim());
  const host = link?.[1]?.toLowerCase() ?? "";
  const rest = link?.[2] ?? "";
  if (!link || !/^[a-z0-9.-]+\.[a-z]{2,}(:\d+)?$/.test(host))
    return "not-a-link";
  if (!ELMS_HOSTS.includes(host.replace(/:\d+$/, ""))) return "other-site";
  if (/^\/feeds\/calendars\/(course|group|section)_/i.test(rest))
    return "course-feed";
  const user = /^\/feeds\/calendars\/user_([A-Za-z0-9]*)(\.ics)?$/i.exec(rest);
  if (user && (user[2] === undefined || (user[1] ?? "").length < 20))
    return "cut-off";
  if (/^\/feeds\//i.test(rest)) return "altered";
  return "elms-page";
}

/** Whether a URL is plain https on an ELMS host (no port or credentials): a redirect we'll follow, or an item link we'll show. */
export function isElmsUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return false;
  }
  return (
    parsed.protocol === "https:" &&
    ELMS_HOSTS.includes(parsed.hostname) &&
    parsed.port === "" &&
    parsed.username === "" &&
    parsed.password === ""
  );
}
