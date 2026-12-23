import type { PlanTab } from "~/core/schema";
import { CLOSE_DRILL, isDrilled, type PlanNav } from "./model";
import { focusSearch } from "./search-focus";
import { showProblems, usePlanWorkbench } from "./workbench-store";

// Moving between Plan's views, as the scheduler's rail and drawer do
// (src/features/schedule/actions.ts `clickRailTab`, drawer-strip.tsx `chooseTool`). A view
// is a route, so each move is a navigation; the sidebar and drawer follow.

/**
 * Goes to a view, closing any course open over it; Search takes focus. Search
 * from here isn't scoped to a semester: a semester card's "Add a course" is
 * what scopes it.
 */
function go(nav: PlanNav, tab: PlanTab, replace = false): void {
  if (tab !== nav.search.tab || isDrilled(nav.search))
    nav.go({
      tab,
      ...CLOSE_DRILL,
      ...(tab === "search" && tab !== nav.search.tab
        ? { semester: undefined }
        : {}),
    });
  if (tab === "search") focusSearch("search", replace);
}

/**
 * A shortcut: the view, where it can be seen. The
 * search shortcut also selects what's in the box (`replace`).
 */
export function openView(nav: PlanNav, tab: PlanTab, replace = false): void {
  usePlanWorkbench.getState().setSidebarOpen(true);
  raiseInPlace(nav, tab);
  go(nav, tab, replace);
}

/** The bar's problem count: Overview, at its problems. */
export function openProblems(nav: PlanNav): void {
  openView(nav, "overview");
  showProblems();
}

/**
 * The view that's open already has nowhere to go, so a phone's resting drawer
 * is raised here; a move raises it as it lands (plan-page.tsx), which Back
 * then undoes.
 */
function raiseInPlace(nav: PlanNav, tab: PlanTab): void {
  const ui = usePlanWorkbench.getState();
  if (tab === nav.search.tab && !isDrilled(nav.search))
    if (ui.drawerSnap === "peek") ui.setDrawerSnap("half");
}

/**
 * A click on the rail: another view opens it; the open view collapses the
 * sidebar, or first closes the course open over it; a collapsed sidebar
 * reopens.
 */
export function clickRailView(nav: PlanNav, tab: PlanTab): void {
  const ui = usePlanWorkbench.getState();
  if (tab !== nav.search.tab || !ui.sidebarOpen) {
    ui.setSidebarOpen(true);
    go(nav, tab);
  } else if (isDrilled(nav.search)) nav.go(CLOSE_DRILL);
  else ui.setSidebarOpen(false);
}

/**
 * A view from a phone's tool strip (docs/PRODUCT-MODEL.md §2.3): the view,
 * in the drawer where it is. Moving between views is a tab, not a push, so
 * nothing else moves.
 */
export function chooseView(nav: PlanNav, tab: PlanTab): void {
  raiseInPlace(nav, tab);
  go(nav, tab);
}
