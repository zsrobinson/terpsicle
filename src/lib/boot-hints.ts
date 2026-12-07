// What this browser last knew, marked on <html> by a head script before the
// first paint (./inline-scripts.ts), so the frame draws in its final shape:
// the tab bar's Plan where Plan is on, and the account's "Sign in" or avatar
// where each will go. The page's first render is anonymous (the server
// draws the same HTML for everyone), so these are CSS's to read, not
// React's: `:root[data-boot-plan]`, `:root[data-boot-account="out"]`.
// Once /api/me answers,
// `syncBootHints` keeps them to the account's own answer.
//
// This file is evaluated in Node at build time (scripts/inline-scripts.ts):
// no browser globals at its top level.

import { SIGNED_IN_PARAM } from "~/core/schema";

/** The flags /api/me last gave this browser (~/features/auth/account-store). */
export const FLAGS_KEY = "terpsicle:flags";

/** "1" or "0": whether this browser was last signed in. */
export const SIGNED_IN_KEY = "terpsicle:signed-in";

/** The marks' names on <html>. */
export const BOOT_ATTRS = {
  plan: "data-boot-plan",
  account: "data-boot-account",
} as const;

// Stringified into the document head, so it must be self-contained.
function applyBootHints(
  flagsKey: string,
  signedInKey: string,
  signedInParam: string,
  attrs: { plan: string; account: string },
) {
  const root = document.documentElement;
  try {
    // Back from signing in (V2.md §4.2): signed in now, whatever this
    // browser last saw, so the account's place never offers "Sign in"
    // while /api/me answers.
    if (new URL(window.location.href).searchParams.has(signedInParam))
      window.localStorage.setItem(signedInKey, "1");
    // A first visit, with nothing kept yet, draws what most first visits
    // get: Plan on (as PLAN_ENABLED is in production) and signed out, so
    // the tab bar and the account's place don't move as /api/me answers
    // (docs/QUALITY-GATE.md, "frame shift").
    const flags = JSON.parse(window.localStorage.getItem(flagsKey) ?? "null");
    if (flags === null || flags.plan === true)
      root.setAttribute(attrs.plan, "");
    const signedIn = window.localStorage.getItem(signedInKey);
    root.setAttribute(attrs.account, signedIn === "1" ? "in" : "out");
  } catch {
    // Storage blocked: the frame waits for /api/me, as it always has.
  }
}

export const bootHintsInitScript = `(${applyBootHints.toString()})(${JSON.stringify(FLAGS_KEY)},${JSON.stringify(SIGNED_IN_KEY)},${JSON.stringify(SIGNED_IN_PARAM)},${JSON.stringify(BOOT_ATTRS)});`;

/**
 * The account's answer, on <html> for the frame's CSS: Plan on or off, and
 * signed in or out. The head script set them from the last visit; this
 * corrects them once /api/me answers, and so does the next visit's.
 */
export function syncBootHints(answer: {
  plan: boolean;
  signedIn: boolean;
}): void {
  const root = document.documentElement;
  root.toggleAttribute(BOOT_ATTRS.plan, answer.plan);
  root.setAttribute(BOOT_ATTRS.account, answer.signedIn ? "in" : "out");
}
