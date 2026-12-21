import { useEasternLabel } from "~/hooks/use-eastern-label";

/**
 * " ET", after a line's last time, for a reader whose clock isn't New
 * York's; nothing for everyone else (docs/RULES.md §7). Once per line, and
 * not on the week, whose axis says it for every class (`WeekFrame`).
 */
export function EasternMark() {
  // Kept to its time: never alone at the start of a line.
  return useEasternLabel() ? "\u00a0ET" : null;
}
