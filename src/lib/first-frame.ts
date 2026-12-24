import type { JSX } from "react";

// A page's first paint, before its code: what a route's head and the router
// need to know of it. Its own module: heads and the router are in every
// page's bundle, and the loading states load on first navigation
// (~/features/site/route-states).

/** The last element of a page's first frame, as the Worker draws it. */
export const FIRST_FRAME_END = "first-frame-end";

/**
 * In a route's head, the browser paints nothing of the page until that element
 * is parsed (`blocking="render"` on an expected element): the server streams
 * it, and a slow phone would paint the bar with nothing under it, or half a
 * button, for a frame or two (e2e/phone-first-load.spec.ts). Where the browser
 * doesn't know `expect`, it's ignored.
 */
export const FIRST_FRAME_LINK = {
  rel: "expect",
  href: `#${FIRST_FRAME_END}`,
  blocking: "render",
} as JSX.IntrinsicElements["link"];

/**
 * The product whose first visit the Worker draws at an address
 * (~/features/site/first-visit), if it does: Todo's and Chat's signed-out
 * pages, the start of a four-year plan, and an empty schedule.
 */
export function frontDoorAt(
  pathname: string,
): "todo" | "chat" | "plan" | "schedule" | null {
  // Its other views' own panels cover a phone's card, or what they show does.
  if (pathname === "/schedule" || pathname === "/schedule/courses")
    return "schedule";
  if (pathname === "/todo") return "todo";
  if (pathname === "/plan") return "plan";
  return pathname === "/chat" || pathname.startsWith("/chat/") ? "chat" : null;
}
