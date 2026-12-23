import { create } from "zustand";
import { createDrawerReturn } from "~/components/workbench/drawer-return";
import { clampSidebarWidth, type DrawerSnap } from "~/core/schema";
import { MOBILE_QUERY } from "~/hooks/use-media-query";
import {
  peekHeight,
  snapHeights,
  tabBarHeight,
  topBarHeight,
} from "~/lib/drawer-heights";
import { writeSidebarWidth } from "~/state/sidebar-width-pref";

import { fourYearDb } from "./data";

// Plan's workbench (src/components/workbench): whether its sidebar shows, where
// the phone drawer rests, and the sidebar's width, which is the scheduler's
// too. Which view is open is the URL's alone. The sidebar and drawer start
// fresh on each visit; only the width is saved.

export type PlanWorkbenchState = {
  sidebarOpen: boolean;
  drawerSnap: DrawerSnap;
  /** The saved width; null until it's read. */
  sidebarWidth: number | null;
  /**
   * The next move to another view keeps the drawer where it is: the move
   * `showBoard` asked for, which would otherwise raise it again.
   */
  keepDrawer: boolean;
  /** Overview's GenEds the plan already meets, unfolded. */
  metGenEdsOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  setDrawerSnap: (snap: DrawerSnap) => void;
  /** Saves a width the person chose. */
  setSidebarWidth: (px: number) => void;
};

export const INITIAL_PLAN_WORKBENCH = {
  sidebarOpen: true,
  drawerSnap: "peek",
  sidebarWidth: null,
  keepDrawer: false,
  metGenEdsOpen: false,
} satisfies Partial<PlanWorkbenchState>;

export const usePlanWorkbench = create<PlanWorkbenchState>()((set) => ({
  ...INITIAL_PLAN_WORKBENCH,
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setDrawerSnap: (drawerSnap) => set({ drawerSnap }),
  setSidebarWidth: (px) => {
    const sidebarWidth = clampSidebarWidth(px);
    set({ sidebarWidth });
    const db = fourYearDb();
    if (db) writeSidebarWidth(db, sidebarWidth).catch(console.error);
  },
}));

/** Where Back puts a phone's drawer: the page raises it, the drawer forgets. */
export const planDrawerReturn = createDrawerReturn();

/** The drawer's snap now, for events between renders. */
export function planDrawerSnap(): DrawerSnap {
  return usePlanWorkbench.getState().drawerSnap;
}

/**
 * The first visit's way in that opens a view: that view is what was asked
 * for, so on a phone it opens with the drawer at half rather than resting at
 * peek as an arrival does. The plan page's first look at the URL keeps it.
 */
export function arriveWithDrawerUp(): void {
  usePlanWorkbench.setState({ drawerSnap: "half", keepDrawer: true });
}

/**
 * A phone's drawer back at peek, over the next move too: what it was raised
 * for is gone from the plan, and the semester it left is what to see.
 */
export function restDrawer(): void {
  if (!window.matchMedia(MOBILE_QUERY).matches) return;
  usePlanWorkbench.setState({ drawerSnap: "peek", keepDrawer: true });
}

/** The board's id: skip links and focus land there. */
export const PLAN_BOARD_ID = "plan-board";

/**
 * Shows the semesters, which are the result of what was just done (a
 * transcript imported): on a phone, the drawer goes down and the board back
 * to its top, or to `term`'s card (the latest semester an import brought
 * in). Call it with the move to Overview that goes with it, which then
 * leaves the drawer down.
 */
export function showBoard(term?: string): void {
  // Focus goes with it: the button that did it is gone.
  focusOnceShown(PLAN_BOARD_ID);
  if (!window.matchMedia(MOBILE_QUERY).matches) return;
  usePlanWorkbench.setState({ drawerSnap: "peek", keepDrawer: true });
  document.getElementById(PLAN_BOARD_ID)?.scrollTo({ top: 0 });
  if (term) scrollToTerm(term);
}

/**
 * Import is drawn in the board's place, so the card comes a few frames on,
 * and a phone mounts the board again once its drawer has loaded: each new
 * card is scrolled to, once.
 */
export function scrollToTerm(term: string, last?: Element, frames = 120): void {
  const card =
    document.querySelector(`#${PLAN_BOARD_ID} [data-term="${term}"]`) ?? last;
  if (card !== last) card?.scrollIntoView({ block: "start" });
  if (frames > 0)
    requestAnimationFrame(() => scrollToTerm(term, card, frames - 1));
}

/** The sidebar's panel: skip links and focus land there. */
export const PLAN_SIDEBAR_ID = "plan-sidebar-panel";

/**
 * Moves focus to `id` once it's on the page (the workbench may still be
 * loading), for a control that just went away with what it did: the first
 * visit's buttons. Without it, focus falls to the page and the keyboard
 * starts over at the top.
 */
export function focusOnceShown(id: string, frames = 60): void {
  const target = document.getElementById(id);
  if (target) {
    // Something inside it took focus already (a view's own field): keep it.
    if (!target.contains(document.activeElement))
      target.focus({ preventScroll: true });
    return;
  }
  if (frames > 0) requestAnimationFrame(() => focusOnceShown(id, frames - 1));
}

/** Overview's problems: the bar's count lands there. */
export const PLAN_PROBLEMS_ID = "plan-problems";

/**
 * Brings Overview's problems into view and moves focus to them, once they're
 * on the page: the view may still be opening.
 */
export function showProblems(frames = 60): void {
  const section = document.getElementById(PLAN_PROBLEMS_ID);
  if (section) {
    section.focus({ preventScroll: true });
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    section.scrollIntoView({
      block: "start",
      behavior: still ? "instant" : "smooth",
    });
  } else if (frames > 0) requestAnimationFrame(() => showProblems(frames - 1));
}

/**
 * After an add on a phone, what was added, above the drawer (QA P1: a
 * full drawer hid the semester it went to). A full drawer comes down to
 * half, which keeps Search open for the next add, and the board scrolls
 * the new course clear of it. When the board can't scroll that far (the
 * course is at the end of a long semester), the drawer goes down to peek.
 */
export function showAdded(entryId: string | null): void {
  if (entryId) showClear(`[data-entry-id="${CSS.escape(entryId)}"]`);
}

/** On a phone, what `selector` finds on the board, clear of the drawer (`showAdded`). */
export function showClear(selector: string): void {
  if (!window.matchMedia(MOBILE_QUERY).matches) return;
  const ui = usePlanWorkbench.getState();
  if (ui.drawerSnap === "full") ui.setDrawerSnap("half");
  // After the render that draws the new course.
  requestAnimationFrame(() => {
    const board = document.getElementById(PLAN_BOARD_ID);
    const target = board?.querySelector(selector);
    if (!board || !target) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scroll = (by: number) =>
      board.scrollBy({ top: by, behavior: still ? "auto" : "smooth" });
    // How far its top is under the board's: a tall semester stops there, and
    // one scrolled past comes back down.
    const above =
      target.getBoundingClientRect().top -
      board.getBoundingClientRect().top -
      8;
    if (above < 0) return scroll(above);
    const under = (snap: DrawerSnap) =>
      Math.min(
        above,
        target.getBoundingClientRect().bottom -
          (window.innerHeight -
            snapHeights(window.innerHeight, {
              tabBar: tabBarHeight(),
              topBar: topBarHeight(),
              peek: peekHeight(),
            })[snap]) +
          8,
      );
    let by = under(planDrawerSnap());
    if (by <= 0) return;
    const room = board.scrollHeight - board.clientHeight - board.scrollTop;
    if (room < by) {
      usePlanWorkbench.getState().setDrawerSnap("peek");
      by = Math.min(room, under("peek"));
      if (by <= 0) return;
    }
    scroll(by);
  });
}
