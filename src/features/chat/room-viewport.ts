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
    return () => {
      vv.removeEventListener("resize", follow);
      vv.removeEventListener("scroll", follow);
      el.style.removeProperty("--room-top");
      el.style.removeProperty("--room-height");
    };
  }, [root, on]);
}
