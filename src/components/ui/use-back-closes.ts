import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

/**
 * While `open`, Back (a phone's gesture, the browser's button) only closes
 * what's open: the page stays where it is, with what was picked in it. The
 * router's own blocker, so the address never changes. Moves the page makes
 * itself go through: a filter writes the URL while its sheet is open.
 */
export function useBackCloses(open: boolean, close: () => void): void {
  // The kit is drawn outside a router too (tests, the page kit's own).
  const router = useRouter({ warn: false }) as
    | ReturnType<typeof useRouter>
    | undefined;
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useEffect(() => {
    if (!open || !router) return;
    return router.history.block({
      enableBeforeUnload: false,
      blockerFn: async ({ action }: { action: string }) => {
        if (action === "PUSH" || action === "REPLACE") return false;
        latest.current();
        return true;
      },
    });
  }, [open, router]);
}
