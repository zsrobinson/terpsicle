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
// Safari still scrolls the window for the composer, by what it measured
// when the field was focused (under the keyboard to come), a frame after
// the room has already shrunk to put the composer above it. Its visual
// viewport reports that scroll a third of a second later, and in between
// the room sat 310px above the screen's top (the lab's iPhone). Nothing in
// a pinned room needs the window to move, so it's put back in its own
// scroll event, before that frame is drawn.
//
// With the keyboard up, iOS can still pan its visual viewport over the page:
// a drag that nothing in the room scrolls (an empty room's messages) went on
// to the window, and the room slid under the finger and caught up a few
// frames later. So an up-and-down drag is the room's own unless something
// inside it scrolls that way when it starts (`roomHolds`).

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
    const stay = () => {
      if (window.scrollY !== 0 || window.scrollX !== 0) window.scrollTo(0, 0);
    };
    window.addEventListener("scroll", stay);
    let from = { x: 0, y: 0 };
    let holds: boolean | null = null;
    const start = (e: TouchEvent) => {
      const touch = e.touches[0];
      from = { x: touch?.clientX ?? 0, y: touch?.clientY ?? 0 };
      holds = null;
    };
    const move = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (holds === null && touch)
        holds = roomHolds(
          e.target,
          el,
          touch.clientX - from.x,
          touch.clientY - from.y,
        );
      if (holds && e.cancelable) e.preventDefault();
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    return () => {
      vv.removeEventListener("resize", follow);
      vv.removeEventListener("scroll", follow);
      window.removeEventListener("scroll", stay);
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.style.removeProperty("--room-top");
      el.style.removeProperty("--room-height");
    };
  }, [root, on]);
}

/**
 * How far a finger goes before the room judges its drag: past a wobble, and
 * short of a phone's own scroll slop (about 10px), so nothing has moved yet
 * and the judgement can still keep it from moving.
 */
const JUDGE_AT = 4;

/**
 * Whether the room keeps a drag that has gone `dx`, `dy` px (down and right
 * are positive) from where it started on `target` from going anywhere, or
 * null while it's too short to say. It keeps an up-and-down drag that
 * nothing inside can scroll, which would go on to pan the window. One more
 * sideways than up and down is left to whatever takes it: Safari's edge
 * swipe back, a row that swipes, selecting text.
 */
export function roomHolds(
  target: EventTarget | null,
  root: Element,
  dx: number,
  dy: number,
): boolean | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < JUDGE_AT) return null;
  if (Math.abs(dx) > Math.abs(dy)) return false;
  return !scrollsInside(target, root, dy);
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
