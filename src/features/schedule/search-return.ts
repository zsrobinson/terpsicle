import { useEffect, useRef } from "react";
import { useUi } from "~/state/ui-store";
import { quietTooltips } from "~/ui/tooltip";
import {
  BACK_LANDS_WITHIN_MS,
  currentView,
  historyIndex,
  isSameView,
  returnTo,
} from "./schedule-nav";
import type { ScheduleView } from "./schedule-view";

// Esc out of Search. A search key (`/`, ⌘K, `1`) can be pressed from
// anywhere in Schedule, so Esc in the empty field hands the keyboard back:
// the view it was pressed in, and what had focus there. With nowhere to go
// back to, or something typed, Search stays, and focus goes to its rail tab,
// never to the page's body, where the next Tab would start anywhere.

interface Origin {
  focused: HTMLElement;
  view: ScheduleView;
  sidebarOpen: boolean;
  /** Search's own history entry, and whether opening it made one. */
  at: number;
  pushed: boolean;
}

/** Where the search key was last pressed. */
let origin: Origin | null = null;
/**
 * On its way back there: focused once its view shows (`useSearchReturn`).
 * `by` then, or it isn't coming, and Esc tries again.
 */
let returning: { to: Origin; by: number } | null = null;

/** Search's own field, in the panel. */
export function isSearchField(el: Element | null): el is HTMLInputElement {
  const { tab, drill } = currentView();
  return (
    tab === "search" &&
    drill === null &&
    el instanceof HTMLInputElement &&
    el.closest("[data-workbench-panel]") !== null
  );
}

/** Runs `open` (Search, from its key), noting where Esc goes back to. */
export function openSearchFrom(open: () => void): void {
  const focused = document.activeElement;
  // Pressed again in the field: where you came from hasn't changed.
  if (isSearchField(focused)) {
    open();
    return;
  }
  const view = currentView();
  const { sidebarOpen } = useUi.getState();
  const before = historyIndex();
  open();
  const at = historyIndex();
  returning = null;
  origin =
    focused instanceof HTMLElement && focused !== document.body
      ? { focused, view, sidebarOpen, at, pushed: at > before }
      : null;
}

/** Takes focus there, unless it's gone or not on screen. */
function focusOn(el: HTMLElement | null | undefined): boolean {
  if (!el?.isConnected || el.closest("[inert]")) return false;
  quietTooltips();
  el.focus();
  return document.activeElement === el;
}

/** The open tool's button on the rail; a phone has no rail. */
const railTab = () =>
  document.querySelector<HTMLElement>("[data-rail] [data-current]");

/** Closes the sidebar again, if the search key opened it. */
function restoreSidebar({ sidebarOpen }: Origin): void {
  if (!sidebarOpen) useUi.getState().setSidebarOpen(false);
}

/** Esc in Search's field. */
export function leaveSearchField(field: HTMLInputElement): void {
  // A second Esc before the way back lands.
  if (returning && performance.now() < returning.by) return;
  returning = null;
  const from = origin;
  if (field.value === "" && from && from.at === historyIndex()) {
    if (!isSameView(from.view, currentView())) {
      // `origin` stays until it lands (`useSearchReturn`).
      if (returnTo(from.view, from.pushed))
        returning = { to: from, by: performance.now() + BACK_LANDS_WITHIN_MS };
      return;
    }
    origin = null;
    restoreSidebar(from);
    if (focusOn(from.focused)) return;
  }
  origin = null;
  if (!focusOn(railTab())) field.blur();
}

/** Finishes the way back once the view it goes to is on screen. */
export function useSearchReturn(view: ScheduleView): void {
  const shown = useRef(view);
  useEffect(() => {
    if (shown.current === view) return;
    shown.current = view;
    const to = returning?.to;
    returning = null;
    if (!to || !isSameView(to.view, view)) return;
    origin = null;
    restoreSidebar(to);
    if (focusOn(to.focused)) return;
    // What had focus is gone: its view, as going back to a drill-in does.
    focusOn(
      document.querySelector<HTMLElement>(
        "[data-workbench-panel] [data-layer][data-active]",
      ) ?? railTab(),
    );
  }, [view]);
}
