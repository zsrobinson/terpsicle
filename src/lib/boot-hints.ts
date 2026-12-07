// What this browser last knew, marked on <html> by a head script before the
// first paint (./inline-scripts.ts), so the frame draws in its final shape:
// the tab bar's and the sidebar's Plan where Plan is on, the account's
// "Sign in" or avatar where each will go, and the desktop sidebar open or
// closed as it was left. The page's first render is anonymous (the server
// draws the same HTML for everyone), so these are CSS's to read, not
// React's: `:root[data-boot-plan]`, `:root[data-boot-account="out"]`,
// `:root[data-app-sidebar="collapsed"]`. Once /api/me answers,
// `syncBootHints` keeps them to the account's own answer.
//
// This file is evaluated in Node at build time (scripts/inline-scripts.ts):
// no browser globals at its top level.

import { SIGNED_IN_PARAM } from "~/core/schema";

/** The flags /api/me last gave this browser (~/features/auth/account-store). */
export const FLAGS_KEY = "terpsicle:flags";

/** "1" or "0": whether this browser was last signed in. */
export const SIGNED_IN_KEY = "terpsicle:signed-in";

/** "expanded" or "collapsed": the desktop sidebar as it was left. */
export const APP_SIDEBAR_KEY = "terpsicle:app-sidebar";

/** The marks' names on <html>. */
export const BOOT_ATTRS = {
  plan: "data-boot-plan",
  account: "data-boot-account",
  sidebar: "data-app-sidebar",
} as const;

// Stringified into the document head, so it must be self-contained.
function applyBootHints(
  flagsKey: string,
  signedInKey: string,
  sidebarKey: string,
  signedInParam: string,
  attrs: { plan: string; account: string; sidebar: string },
) {
  const root = document.documentElement;
  try {
    // Back from signing in (V2.md §4.2): signed in now, whatever this
    // browser last saw, so the account's place never offers "Sign in"
    // while /api/me answers.
    if (new URL(window.location.href).searchParams.has(signedInParam))
      window.localStorage.setItem(signedInKey, "1");
    const flags = JSON.parse(window.localStorage.getItem(flagsKey) ?? "null");
    if (flags && flags.plan === true) root.setAttribute(attrs.plan, "");
    const signedIn = window.localStorage.getItem(signedInKey);
    if (signedIn === "1") root.setAttribute(attrs.account, "in");
    else if (signedIn === "0") root.setAttribute(attrs.account, "out");
    const sidebar = window.localStorage.getItem(sidebarKey);
    if (sidebar === "expanded" || sidebar === "collapsed")
      root.setAttribute(attrs.sidebar, sidebar);
  } catch {
    // Storage blocked: the frame waits for /api/me, as it always has.
  }
}

export const bootHintsInitScript = `(${applyBootHints.toString()})(${JSON.stringify(FLAGS_KEY)},${JSON.stringify(SIGNED_IN_KEY)},${JSON.stringify(APP_SIDEBAR_KEY)},${JSON.stringify(SIGNED_IN_PARAM)},${JSON.stringify(BOOT_ATTRS)});`;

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

/** The desktop sidebar opened or closed, now and for the next first paint. */
export function setAppSidebar(state: "expanded" | "collapsed"): void {
  document.documentElement.setAttribute(BOOT_ATTRS.sidebar, state);
  try {
    window.localStorage.setItem(APP_SIDEBAR_KEY, state);
  } catch {
    // Storage blocked: it holds for this visit.
  }
}
