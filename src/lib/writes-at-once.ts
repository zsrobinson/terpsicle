import type { RouterHistory } from "@tanstack/react-router";

/**
 * A move the page makes is in the address as soon as it's made. While
 * anything takes Back (src/components/ui/use-back-closes.ts, the only
 * blocker, which lets every such move through), the history asks it first
 * and writes a moment later; the scheduler reads the address right after it
 * moves, and would write the old one back over the new.
 */
export function writesAtOnce(history: RouterHistory): void {
  const { push, replace } = history;
  history.push = (path, state, options) =>
    push(path, state, { ...options, ignoreBlocker: true });
  history.replace = (path, state, options) =>
    replace(path, state, { ...options, ignoreBlocker: true });
}
