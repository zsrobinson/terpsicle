import { useRouter } from "@tanstack/react-router";
import { useCallback, useLayoutEffect, useRef } from "react";
import { shownPath, withoutSlash } from "~/lib/shown-path";

/**
 * Asks, as a page fixes its own address (a param it's done with, the room it
 * opens), whether the address is still that page's. A tab tapped while the
 * page loaded has already changed it, though the page stays on screen until
 * the next one's code is here, and a fix made then takes the tap's place. The
 * router has no word for this: its `navigate` goes from anywhere.
 */
export function useStillHere(): () => boolean {
  const router = useRouter();
  const mounted = useRef(true);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return useCallback(
    () =>
      mounted.current &&
      shownPath(router.state) === withoutSlash(router.latestLocation.pathname),
    [router],
  );
}
