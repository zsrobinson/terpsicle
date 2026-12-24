// A link in the first visit the Worker drew (~/features/site/first-visit),
// pressed as the page's own code takes over, is let go on its twin, and the
// browser drops a mouse's click that starts on one element and ends on another
// (a tap's lands). The twin goes to the same place, so it's clicked instead.

const DRAWN_LINK = "[data-first-visit] a";

/** From before React draws: the press may have begun already. */
export function keepPressAcrossTakeover(): void {
  let pressed = document.querySelector<HTMLAnchorElement>(
    `${DRAWN_LINK}:active`,
  );
  const listening = new AbortController();
  const options = { capture: true, signal: listening.signal };
  addEventListener(
    "pointerdown",
    (e) => {
      pressed =
        e.target instanceof Element
          ? e.target.closest<HTMLAnchorElement>(DRAWN_LINK)
          : null;
      // The page is its own by now.
      if (!document.querySelector("[data-first-visit]")) listening.abort();
    },
    options,
  );
  addEventListener(
    "pointerup",
    (e) => {
      const from = pressed;
      pressed = null;
      if (!from || from.isConnected || e.pointerType !== "mouse") return;
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const twin = e.target instanceof Element ? e.target.closest("a") : null;
      if (twin?.href === from.href) twin.click();
    },
    options,
  );
}
