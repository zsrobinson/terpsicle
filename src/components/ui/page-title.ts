import { useSyncExternalStore } from "react";

// Whether the page's title has scrolled out from under a bar that stays
// (docs/RULES.md §2, "The page says its name"). `PageHeader`'s reading title
// registers itself, so a page has nothing to pass and a title drawn late (a
// loading page's, the next page's) is watched when it arrives.

/** The bar's height: a title under it is out of sight. */
const BAR_PX = 48;

let gone = false;
const listeners = new Set<() => void>();

function setGone(next: boolean): void {
  if (gone === next) return;
  gone = next;
  for (const listener of listeners) listener();
}

/** A page title's `ref`. */
export function watchPageTitle(title: HTMLElement | null) {
  if (!title || typeof IntersectionObserver === "undefined") return;
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry) return;
      // Below the window isn't gone: only past the top is.
      setGone(!entry.isIntersecting && entry.boundingClientRect.top < BAR_PX);
    },
    { rootMargin: `-${BAR_PX}px 0px 0px 0px` },
  );
  observer.observe(title);
  return () => {
    observer.disconnect();
    setGone(false);
  };
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** True once the page's title has scrolled under the bar; false on the server. */
export function usePageTitleGone(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => gone,
    () => false,
  );
}
