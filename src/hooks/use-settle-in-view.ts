import { type RefObject, useLayoutEffect, useState } from "react";
import { reducedMotion } from "~/ui/motion";

// Something further down a page of words that settles in as you reach it
// (docs/PRODUCT-MODEL.md §5, row 12), once: /agents' sample answers. What's
// on screen when the page opens is simply there, and so is everything
// without script or under Reduce Motion, so nothing is ever out of reach.

/**
 * Reached once its top edge is this far up from the window's foot. All that's
 * above the window counts too, so nothing jumped past (End) is left waiting.
 */
const REACHED = "1000000px 0px -15% 0px";

/** True while `ref` waits, unseen, for the reader to scroll to it. */
export function useSettleInView(ref: RefObject<HTMLElement | null>): boolean {
  const [waiting, setWaiting] = useState(false);
  // Before paint: what's going to wait is never seen first.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined" || reducedMotion())
      return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    setWaiting(true);
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        setWaiting(false);
      },
      { rootMargin: REACHED },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return waiting;
}
