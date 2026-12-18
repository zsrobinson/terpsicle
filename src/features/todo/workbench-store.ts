import { useEffect } from "react";
import { create } from "zustand";
import type { DrawerSnap } from "~/core/schema";

// Todo's workbench state: whether ELMS's settings are open, the course the
// week is narrowed to, and on a phone, the drawer's snap and the item whose
// details sheet is open. The sidebar's width is the one every workbench
// shares (CONTEXT.md, "sidebar width").

export interface TodoWorkbenchState {
  /** ELMS's settings, open from the bar's sync button. */
  elmsOpen: boolean;
  /**
   * The course the week shows alone, by its row's key; null shows them all.
   * Not in the URL: a course without a code is named by its own words.
   */
  course: string | null;
  /** A phone's details sheet: the item it's open on, by uid. */
  details: { uid: string; editing: boolean } | null;
  /** A phone's drawer: your tasks, and the week by course. */
  drawerSnap: DrawerSnap;
}

const INITIAL: TodoWorkbenchState = {
  elmsOpen: false,
  course: null,
  details: null,
  drawerSnap: "peek",
};

export const useTodoWorkbench = create<TodoWorkbenchState>()(() => INITIAL);

/** Opens ELMS's settings (a popover on the bar, a sheet on a phone). */
export function openElmsSettings(open = true): void {
  useTodoWorkbench.setState({ elmsOpen: open });
}

/** Narrows the week to a course; null shows them all. */
export function showCourse(course: string | null): void {
  useTodoWorkbench.setState({ course });
}

export function todoDrawerSnap(): DrawerSnap {
  return useTodoWorkbench.getState().drawerSnap;
}

export function setTodoDrawerSnap(drawerSnap: DrawerSnap): void {
  useTodoWorkbench.setState({ drawerSnap });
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
  useEffect(() => () => useTodoWorkbench.setState(INITIAL), []);
}
