import { useSyncExternalStore } from "react";

// Kept here rather than in a component: paper is narrower than most windows,
// so the page can change to its phone layout as it prints, and what mounts
// then has missed `beforeprint`.

let printing = false;
const listeners = new Set<() => void>();

function set(next: boolean): void {
  printing = next;
  for (const listener of listeners) listener();
}

const start = () => set(true);
const end = () => set(false);

function subscribe(listener: () => void): () => void {
  // The same two listeners each time, so adding them again adds nothing.
  window.addEventListener("beforeprint", start);
  window.addEventListener("afterprint", end);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Whether the page is being printed, true before the browser lays it out for
 * paper: a store's change is drawn before the event that made it returns.
 */
export function usePrinting(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => printing,
    () => false,
  );
}
