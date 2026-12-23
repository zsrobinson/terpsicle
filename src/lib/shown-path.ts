import type { AnyRouter } from "@tanstack/react-router";

/** An index route's own path ends in a slash; its address doesn't. */
export function withoutSlash(pathname: string): string {
  return pathname.replace(/(?<=.)\/$/, "");
}

/**
 * The path of the page on screen: while the next page loads, still this
 * one's (`location` is the next one's from the click).
 */
export function shownPath({
  matches,
  location,
}: Pick<AnyRouter["state"], "matches" | "location">): string {
  // The deepest route on screen.
  return withoutSlash(matches.at(-1)?.pathname ?? location.pathname);
}
