import { useRouterState } from "@tanstack/react-router";
import { useLayoutEffect } from "react";
import { create } from "zustand";
import { NOT_FOUND_PATH } from "~/core/routing";

// Which page the phone's tab bar goes by. The missing page keeps the tab
// bar, so a phone never loses its way back (the phone audit), with no tab
// current: it's drawn for `NOT_FOUND_PATH`, whatever the address. Every 404
// draws the same, the router's (a dead address, `/schedule/nowhere`, a
// refused page) and the admin gate's alike, so none tells whether a page is
// there. A product's own "not found" (a Reviews course) is its page.

/** 404s a page draws itself (the admin gate's), on screen now. */
const drawn = create<{ count: number }>(() => ({ count: 0 }));

/** Says a 404 is on screen while the calling page is. */
export function useMissingShown(): void {
  useLayoutEffect(() => {
    drawn.setState((s) => ({ count: s.count + 1 }));
    return () => drawn.setState((s) => ({ count: s.count - 1 }));
  }, []);
}

/** The path the tab bar is drawn for: the address, or a 404's. */
export function useTabBarPath(): string {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // The missing page's route, or the root's own 404: in the server's render
  // too, before any effect has run.
  const routed = useRouterState({
    select: (s) =>
      s.matches.some(
        (m) =>
          m.routeId === "/$" ||
          // Set on the root's match at run time; its types don't say so.
          ("globalNotFound" in m && m.globalNotFound === true),
      ),
  });
  const shown = drawn((s) => s.count > 0);
  return routed || shown ? NOT_FOUND_PATH : pathname;
}
