import { type RefObject, useLayoutEffect, useState } from "react";
import { reducedMotion } from "~/ui/motion";

// Something further down a page of words that settles in as you reach it
// (docs/PRODUCT-MODEL.md §5, row 12), once: /agents' sample answers. What's
// on screen when the page opens is simply there, and so is everything
// without script or under Reduce Motion, so nothing is ever out of reach.

/**
 * The window, and all that's above it: nothing jumped past (End) is left
 * waiting. Its foot is the window's own, so a place on screen is never blank.
 */
const REACHED = "1000000px 0px 0px 0px";

/**
 * True while `ref` waits, unseen, for the reader to scroll to it. Whether it
 * waits at all is the observer's first word, a frame after the page is drawn,
 * not a measure taken here: on Back the router puts the scroll back after
 * this runs, so everything would measure as below the fold, then animate in
 * on screen.
 */
export function useSettleInView(ref: RefObject<HTMLElement | null>): boolean {
  const [waiting, setWaiting] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined" || reducedMotion())
      return;
    const observer = new IntersectionObserver(
      (entries) => {
        // The latest: a fast scroll can report both in one call.
        const reached = entries.at(-1)?.isIntersecting ?? true;
        setWaiting(!reached);
        if (reached) observer.disconnect();
      },
      { rootMargin: REACHED },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return waiting;
}
