import { useSyncExternalStore } from "react";
import { sameClockAsNewYork } from "~/core/todo";

// Todo's times are New York's, like ELMS's. A viewer whose clock reads
// differently (home in California over break, abroad) gets "ET" after each
// time so they don't take 11:59pm as their own. The server renders without
// it, and the first client render adds it where it applies.

const noSubscribe = () => () => {};

function outsideEastern(): boolean {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return !sameClockAsNewYork(zone, Date.now());
  } catch {
    return false;
  }
}

/** True when this device's clock isn't New York's, so times should say "ET". */
export function useEasternLabel(): boolean {
  return useSyncExternalStore(noSubscribe, outsideEastern, () => false);
}
