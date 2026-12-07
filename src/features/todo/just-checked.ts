import { create } from "zustand";

// Undo where it was (owner's pick 10C, 2026-12-07): a to-do checked off (or
// back on) keeps its row, struck through or not, with Undo at the row's end,
// in place of a toast. It stays until you move on: the next check, or leaving
// the page. A check made where no row of it is on screen still gets a toast.

export interface JustChecked {
  uid: string;
  /** Marked done (true) or not done (false). */
  done: boolean;
  undo: () => void;
}

interface JustCheckedState {
  current: JustChecked | null;
}

export const useJustChecked = create<JustCheckedState>()(() => ({
  current: null,
}));

/** Rows of each item on screen now, so a check knows it has a place. */
const rowsOnScreen = new Map<string, number>();

/** A to-do row mounted (returns its cleanup). */
export function trackRow(uid: string): () => void {
  rowsOnScreen.set(uid, (rowsOnScreen.get(uid) ?? 0) + 1);
  return () => {
    const n = (rowsOnScreen.get(uid) ?? 1) - 1;
    if (n > 0) rowsOnScreen.set(uid, n);
    else rowsOnScreen.delete(uid);
  };
}

/**
 * Shows Undo on the item's row when it has one on screen; false when it
 * doesn't, so the caller shows its toast instead.
 */
export function showUndoInRow(check: JustChecked): boolean {
  if (!rowsOnScreen.has(check.uid)) {
    useJustChecked.setState({ current: null });
    return false;
  }
  useJustChecked.setState({ current: check });
  return true;
}

/** Undoes the latest check shown in its row, as ⌘Z does. False with none. */
export function undoJustChecked(): boolean {
  const { current } = useJustChecked.getState();
  if (!current) return false;
  useJustChecked.setState({ current: null });
  current.undo();
  return true;
}

/** Moving on: the row's Undo goes. */
export function clearJustChecked(): void {
  if (useJustChecked.getState().current)
    useJustChecked.setState({ current: null });
}
