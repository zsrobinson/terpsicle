import type { ConnectionVerdict, Minutes } from "../schema";

// How a walk between two classes is written, everywhere one line has to say
// it: Home, the phone's day list, Problems. A walk time is Terpsicle's
// estimate, so it's always "about", in words (CONTEXT.md, "Connection").

export const VERDICT_WORDS = {
  ok: "Plenty of time",
  tight: "Tight",
  insufficient: "Not enough time",
  unknown: "No route data yet",
  "no-route": "No route on UMD's map",
} as const satisfies Record<ConnectionVerdict, string>;

/** "Tight" or "Not enough time"; null for a walk with nothing to warn of. */
export function walkWarning(verdict: ConnectionVerdict): string | null {
  return verdict === "tight" || verdict === "insufficient"
    ? VERDICT_WORDS[verdict]
    : null;
}

/**
 * A walk in words.
 *
 * - The full phrase: "Tight: about 9 min walk, 10 min between", and from a
 *   place, "About 8 min walk from IRB".
 * - The short one, with `gap` null: "Tight: about 9 min walk", for a narrow
 *   line, or where the time between isn't the point (two hours, after lunch).
 *
 * `verdict` is left out where the words beside it have said it (a problem's
 * title).
 */
export function walkPhrase({
  minutes,
  gap,
  verdict,
  from,
}: {
  minutes: Minutes;
  gap: Minutes | null;
  verdict?: ConnectionVerdict;
  from?: string;
}): string {
  const warning = verdict ? walkWarning(verdict) : null;
  const about = warning ? `${warning}: about` : "About";
  const place = from ? ` from ${from}` : "";
  const between = gap === null ? "" : `, ${gap} min between`;
  return `${about} ${minutes} min walk${place}${between}`;
}
