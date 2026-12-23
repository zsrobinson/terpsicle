import type {
  ConnectionVerdict,
  CourseCode,
  MessagePart,
  Minutes,
} from "../schema";
import { formatDuration } from "../time";

// How a walk between two classes is written, everywhere one line has to say
// it: Home, the phone's day list, Problems and its Walks. A walk time is Terpsicle's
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
export function walkPhrase(walk: WalkSaid): string {
  return walkParts(walk)
    .map((part) =>
      part.kind === "duration" ? formatDuration(part.minutes) : part.text,
    )
    .join("");
}

type WalkSaid = {
  minutes: Minutes;
  gap: Minutes | null;
  verdict?: ConnectionVerdict;
  from?: string;
};

/** `walkPhrase` as a message's parts, for a problem's own line. */
export function walkParts({
  minutes,
  gap,
  verdict,
  from,
}: WalkSaid): Extract<MessagePart, { kind: "text" | "duration" }>[] {
  const warning = verdict ? walkWarning(verdict) : null;
  const text = (words: string) => ({ kind: "text" as const, text: words });
  const duration = (n: Minutes) => ({ kind: "duration" as const, minutes: n });
  return [
    text(warning ? `${warning}: about ` : "About "),
    duration(minutes),
    text(` walk${from ? ` from ${from}` : ""}`),
    ...(gap === null ? [] : [text(", "), duration(gap), text(" between")]),
  ];
}

/**
 * A class there isn't time to walk to or from, from one class's side: "Not
 * enough time after CMSC330", "Not enough time before CMSC351". `[words,
 * code]`, so a row can set the code in its own face.
 */
export function shortOnTime(
  direction: "before" | "after",
  courseCode: CourseCode,
): [words: string, courseCode: CourseCode] {
  return [`${VERDICT_WORDS.insufficient} ${direction} `, courseCode];
}
