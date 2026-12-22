import { type RefObject, useLayoutEffect } from "react";

// A phone's room is pinned to what's visible (the lab's real phones): its
// bar at the top, the composer on the keyboard, the messages the only thing
// that scrolls. Left in the page's flow, focusing the composer had iOS
// scroll the page 310px, the room's bar (and Back) off the top, and Android
// pan 312px and leave the composer 12px off once the keyboard went. So the
// chat page, while a room is open on a phone, is fixed to the visual
// viewport: its top where the browser panned it, its height what the
// keyboard leaves (`--room-top`, `--room-height`, read by ./chat-page). One
// of a kind for now; the tab bar has its own "keyboard is up".
//
// With the keyboard up, iOS can still pan its visual viewport over the page:
// a drag that nothing in the room scrolls (an empty room's messages) went on
// to the window, and the room slid under the finger and caught up a few
// frames later. So a drag is the room's own unless something inside it
// scrolls that way when it starts.

/** Keeps `--room-top` and `--room-height` on `root` as the visual viewport. */
export function useRoomViewport(
  root: RefObject<HTMLElement | null>,
  on: boolean,
): void {
  useLayoutEffect(() => {
    const el = root.current;
    const vv = typeof window === "undefined" ? null : window.visualViewport;
    if (!on || !el || !vv) return;
    const follow = () => {
      el.style.setProperty("--room-top", `${vv.offsetTop}px`);
      el.style.setProperty("--room-height", `${vv.height}px`);
    };
    follow();
    vv.addEventListener("resize", follow);
    vv.addEventListener("scroll", follow);
    let startY = 0;
    let passes: boolean | null = null;
    const start = (e: TouchEvent) => {
      startY = e.touches[0]?.clientY ?? 0;
      passes = null;
    };
    const move = (e: TouchEvent) => {
      if (passes === null) {
        const dy = (e.touches[0]?.clientY ?? startY) - startY;
        if (dy === 0) return;
        passes = scrollsInside(e.target, el, dy);
      }
      if (!passes && e.cancelable) e.preventDefault();
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    return () => {
      vv.removeEventListener("resize", follow);
      vv.removeEventListener("scroll", follow);
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.style.removeProperty("--room-top");
      el.style.removeProperty("--room-height");
    };
  }, [root, on]);
}

/**
 * Whether a finger moving `dy` px (down is positive) from `target` scrolls
 * something from there up to `root`: a box that scrolls and has room to go
 * that way. A finger moving down scrolls toward the top.
 */
export function scrollsInside(
  target: EventTarget | null,
  root: Element,
  dy: number,
): boolean {
  for (
    let el = target instanceof Element ? target : null;
    el && root.contains(el);
    el = el.parentElement
  ) {
    const { overflowY } = getComputedStyle(el);
    if (overflowY !== "auto" && overflowY !== "scroll") continue;
    if (
      dy > 0
        ? el.scrollTop > 0
        : el.scrollTop + el.clientHeight < el.scrollHeight - 1
    )
      return true;
  }
  return false;
}
