import { helpLineDue } from "~/core/chat";

// The help line's memory (~/core/chat help-line), in this page only: when
// each account's last message earned it, for one line per stretch of
// conversation across all its rooms, and which lines a screen reader has
// already heard. Never stored: nothing about it outlasts the page, reaches
// the server, or carries over to whoever signs in next on this computer.

const lastAt = new Map<string, number>();
const announced = new Set<string>();

/**
 * A message of `you`'s earned the help line at `now`: whether to show it.
 * Every one keeps the stretch going, shown or not.
 */
export function claimHelpLine(you: string, now: number): boolean {
  const due = helpLineDue(lastAt.get(you) ?? null, now);
  lastAt.set(you, now);
  return due;
}

/** Whether the line under this message is still to be announced; true once. */
export function announceHelpLineOnce(messageId: string): boolean {
  if (announced.has(messageId)) return false;
  announced.add(messageId);
  return true;
}

/** For tests: a fresh page. */
export function forgetHelpLine(): void {
  lastAt.clear();
  announced.clear();
}
