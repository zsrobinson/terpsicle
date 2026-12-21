import { useSyncExternalStore } from "react";
import { sameClockAsNewYork } from "~/core/time/zones";

// Every time in the app is New York's: Testudo's, ELMS's, your blocks. A
// viewer whose clock reads differently (home in California over break,
// abroad) gets "ET" once per line, so they don't take 11:59pm as their own.
// The server renders without it, and the first client render adds it where
// it applies. In JSX, `EasternMark` (~/components/eastern-mark) says it.

const noSubscribe = () => () => {};

/** Asked by every line with a time on it, so the answer is kept a minute. */
const FRESH_MS = 60_000;
let asked = { at: Number.NEGATIVE_INFINITY, outside: false };

function outsideEastern(): boolean {
  const now = Date.now();
  if (Math.abs(now - asked.at) < FRESH_MS) return asked.outside;
  let outside = false;
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    outside = !sameClockAsNewYork(zone, now);
  } catch {
    // No zone to compare with: say nothing.
  }
  asked = { at: now, outside };
  return outside;
}

/** True when this device's clock isn't New York's, so times should say "ET". */
export function useEasternLabel(): boolean {
  return useSyncExternalStore(noSubscribe, outsideEastern, () => false);
}
