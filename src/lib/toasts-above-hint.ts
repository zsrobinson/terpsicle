import { useLayoutEffect } from "react";

// The canvas's floating hint (~/components/workbench/canvas-hint) and the
// toasts both rest at the bottom middle of the screen, so a toast landed on
// the hint it had just made ("Added CMSC351 0101" over "Showing every section
// of CMSC351"). While a hint is up, toasts rest above it: this says how high
// (`--toast-over-hint` on <html>, which ~/ui/sonner reads). Measured, since
// the hint itself sits above a bottom strip and a phone's drawer.
//
// A toast that's up as its hint leaves stays where it is until it goes. Hints
// come and go with the pointer (over a search result, over a ghost), and a
// toast that followed would move under the hand reaching for its Undo.

const LIFT = "--toast-over-hint";
/** Between the toast and the hint: as a toast has over a phone's drawer. */
const GAP = 8;

/** Waiting for the last toast to go, to let go of the height it's at. */
let leaving: MutationObserver | null = null;

function stopWaiting() {
  leaving?.disconnect();
  leaving = null;
}

/** Back to the toasts' own place: now, or once none is up. */
function release() {
  const { style } = document.documentElement;
  // Sonner draws its list only while there's a toast in it.
  const up = () => document.querySelector("[data-sonner-toaster]") !== null;
  if (!up() || typeof MutationObserver === "undefined") {
    style.removeProperty(LIFT);
    return;
  }
  stopWaiting();
  leaving = new MutationObserver(() => {
    if (up()) return;
    stopWaiting();
    style.removeProperty(LIFT);
  });
  leaving.observe(document.body, { childList: true, subtree: true });
}

/**
 * Keeps toasts above `hint` while it's there. `raised` is how far off the
 * canvas's foot it sits, so a move that changes no size is measured too.
 */
export function useToastsAboveHint(
  hint: HTMLElement | null,
  raised: number,
): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: `raised` moves what's measured
  useLayoutEffect(() => {
    if (!hint) return;
    stopWaiting();
    const place = () => {
      const above = window.innerHeight - hint.getBoundingClientRect().top;
      document.documentElement.style.setProperty(
        LIFT,
        `${Math.max(0, Math.round(above)) + GAP}px`,
      );
    };
    place();
    const size =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    size?.observe(hint);
    window.addEventListener("resize", place);
    return () => {
      size?.disconnect();
      window.removeEventListener("resize", place);
      release();
    };
  }, [hint, raised]);
}
