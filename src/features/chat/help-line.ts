import { helpLineDue } from "~/core/chat";

// When the help line last had a reason to show, for this tab (~/core/chat
// help-line): one per stretch of conversation, across every course's rooms.
// sessionStorage, so a reload mid-stretch doesn't show it again, and it's
// gone when the tab closes: nothing about it outlasts the visit, or reaches
// the server.

const KEY = "terpsicle:chat-help-line";

let lastAt: number | null = null;

function stored(): number | null {
  try {
    const value = Number(window.sessionStorage.getItem(KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

/**
 * A message of yours earned the help line at `now`: whether to show it.
 * Every one keeps the stretch going, shown or not.
 */
export function claimHelpLine(now: number): boolean {
  const due = helpLineDue(lastAt ?? stored(), now);
  lastAt = now;
  try {
    window.sessionStorage.setItem(KEY, String(now));
  } catch {
    // Private mode or blocked storage: this tab's memory still counts.
  }
  return due;
}

/** For tests: a fresh tab. */
export function forgetHelpLine(): void {
  lastAt = null;
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing stored.
  }
}
