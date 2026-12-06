import { useEffect } from "react";
import { create } from "zustand";

// Todo's workbench state: whether ELMS's settings are open, and on a phone,
// the item whose details sheet is open and whether the week's card shows
// each course. The sidebar's width is the one every workbench shares
// (CONTEXT.md, "sidebar width"), read and saved as Chat's list does
// (~/hooks/use-sidebar-width).

export interface TodoWorkbenchState {
  /** ELMS's settings, open from its icon or the first visit's Connect ELMS. */
  elmsOpen: boolean;
  /** A phone's details sheet: the item it's open on, by uid. */
  details: { uid: string; editing: boolean } | null;
  /** A phone's week card: each course's row shows under its bar. */
  coursesOpen: boolean;
}

export const useTodoWorkbench = create<TodoWorkbenchState>()(() => ({
  elmsOpen: false,
  details: null,
  coursesOpen: false,
}));

/** Opens ELMS's settings (a popover in the sidebar, a sheet on a phone). */
export function openElmsSettings(open = true): void {
  useTodoWorkbench.setState({ elmsOpen: open });
}

/** Opens an item's details sheet on a phone, or on its fields (Edit). */
export function openItemDetails(uid: string, editing = false): void {
  useTodoWorkbench.setState({ details: { uid, editing } });
}

export function closeItemDetails(): void {
  useTodoWorkbench.setState({ details: null });
}

/** Forgets what was open as the workbench closes. */
export function useTodoWorkbenchMounted(): void {
  useEffect(
    () => () => useTodoWorkbench.setState({ elmsOpen: false, details: null }),
    [],
  );
}
