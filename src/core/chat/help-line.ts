import type { ModerationDecision, ModerationReason } from "../schema";

// The help line (the owner, 2026-12-05): when a chat message that touches on
// self-harm goes up, its writer, and nobody else, sees one quiet line under
// it saying where to get help. It isn't a block or a warning: the message is
// posted like any other. It comes from what screening already found (Llama
// Guard's self-harm category, S11), with no model call of its own, and it
// shows once per stretch of conversation, not under every message.

/**
 * Whether a screened chat message gets the help line: it went up, and Llama
 * Guard read it as being about self-harm. The rules have no self-harm list
 * of their own: students say "this exam is killing me", and only a model
 * can tell that from someone who's struggling.
 */
export function offersHelpLine(
  decision: ModerationDecision,
  reasons: readonly ModerationReason[],
): boolean {
  return (
    decision === "publish" &&
    reasons.some((r) => r.source === "guard" && r.code === "self-harm")
  );
}

/**
 * A stretch of conversation ends after this long without another message
 * like it. Within a stretch the line shows once: someone who keeps talking
 * about how they feel hears it the first time, not after every message. A
 * new evening is a new stretch.
 */
export const HELP_LINE_STRETCH_MS = 3 * 60 * 60_000;

/**
 * Whether a message that earns the help line shows it now. `lastAt` is when
 * the last one earned it (shown or not), or null. Each one keeps the stretch
 * going, so the caller records `now` either way. A `lastAt` after `now` (a
 * clock set back) never holds it back.
 */
export function helpLineDue(lastAt: number | null, now: number): boolean {
  return (
    lastAt === null || lastAt > now || now - lastAt >= HELP_LINE_STRETCH_MS
  );
}

/**
 * The line's words (the owner's brief, 2026-12-05), in pieces so the two
 * names can be links. Plain, kind and specific: what to do and who answers,
 * with no question, icon or exclamation, and a promise that it's private.
 */
export const HELP_LINE_WORDS = {
  before:
    "If you're going through something hard, in the US you can call or text 988, the ",
  lifeline: "Suicide & Crisis Lifeline",
  middle: ", any time, or reach out to ",
  counseling: "UMD's Counseling Center",
  after: ". Only you see this.",
} as const;

/** The whole line as one sentence, for screen readers. */
export const HELP_LINE_TEXT = Object.values(HELP_LINE_WORDS).join("");

/** Where the help line points: checked against each site on 2026-12-05. */
export const HELP_LINE_LINKS = {
  /** The 988 Suicide & Crisis Lifeline: call, text or chat, any time. */
  lifeline: "https://988lifeline.org",
  /** UMD's Counseling Center, with its after-hours line. */
  counseling: "https://counseling.umd.edu",
} as const;
