import { rootRouteId, useRouterState } from "@tanstack/react-router";
import { useLayoutEffect } from "react";
import { create } from "zustand";
import { NOT_FOUND_PATH } from "~/core/routing";

// Which page the phone's tab bar and the top bar go by. The missing page
// keeps the tab bar, so a phone never loses its way back (the phone audit), with no tab
// current: it's drawn for `NOT_FOUND_PATH`, whatever the address. Every 404
// draws the same, the router's (a dead address, `/schedule/nowhere`, a
// refused page) and the admin gate's alike, so none tells whether a page is
// there. A product's own "not found" (a Reviews course) is its page.

/** The layout route every page but `/` is under (src/routes/_app.tsx). */
export const FRAME_ROUTE = "/_app";

/** 404s a page draws itself (the admin gate's), on screen now. */
const drawn = create<{ count: number }>(() => ({ count: 0 }));

/** Says a 404 is on screen while the calling page is. */
export function useMissingShown(): void {
  useLayoutEffect(() => {
    drawn.setState((s) => ({ count: s.count + 1 }));
    return () => drawn.setState((s) => ({ count: s.count - 1 }));
  }, []);
}

/** Whether the page on screen is the missing page. */
function useMissing(): boolean {
  // The missing page's route, or a 404 no page of its own took (the frame's
  // or the root's): in the server's render too, before any effect has run.
  const routed = useRouterState({
    select: (s) =>
      s.matches.some(
        (m) =>
          m.fullPath === "/$" ||
          (m.status === "notFound" &&
            (m.routeId === rootRouteId || m.routeId === FRAME_ROUTE)),
      ),
  });
  const shown = drawn((s) => s.count > 0);
  return routed || shown;
}

/** The path the tab bar is drawn for: the address, or a 404's. */
export function useTabBarPath(): string {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return useMissing() ? NOT_FOUND_PATH : pathname;
}

/**
 * The path of the page on screen, for the top bar: while the next page
 * loads, still this one's (the address is the next one's from the click).
 */
export function useShownPath(): string {
  const pathname = useRouterState({
    // The deepest route on screen; an index route's own ends in a slash.
    select: (s) =>
      (s.matches.at(-1)?.pathname ?? s.location.pathname).replace(
        /(?<=.)\/$/,
        "",
      ),
  });
  return useMissing() ? NOT_FOUND_PATH : pathname;
}
