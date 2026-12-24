import {
  type AnyRoute,
  type AnyRouter,
  useRouter,
} from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useState } from "react";
import { pickTerm } from "~/core/catalog";
import { chipParams } from "~/core/generate/url";
import { productAt } from "~/core/routing/product";
import {
  BLOCK_PATH,
  CONNECTION_PATH,
  COURSE_PATH,
  compactSearch,
  RESULT_PATH,
  type ScheduleLocation,
  TAB_PATHS,
  WALK_SETTINGS_PATH,
} from "~/core/routing/schedule-location";
import type { DrillTarget } from "~/core/schema";
import {
  type CourseDetailsTab,
  CourseDetailsTabSchema,
  parseSectionKey,
} from "~/core/schema/primitives";
import {
  GenerateTabSearchSchema,
  type ScheduleHistoryState,
  ScheduleHistoryStateSchema,
  type ScheduleSearch,
  ScheduleSearchSchema,
} from "~/core/schema/schedule-url";
import { filterParams } from "~/core/search/url";
import { useSearchStore } from "~/features/search/search-store";
import { track } from "~/lib/analytics";
import { indexOf } from "~/lib/history-index";
import { useCatalog } from "~/state/catalog-store";
import type { DrillEntry } from "~/state/drill";
import { restorableTarget, sameDrillSubject } from "~/state/drill";
import { useGenerateDrafts } from "~/state/generate-drafts";
import { useGenerateRun } from "~/state/generate-run-store";
import { activePlanId } from "~/state/plan-ops";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import {
  routeAt,
  type ScheduleView,
  useTabSearch,
  useViewInUrl,
  viewAt,
  viewName,
} from "./schedule-view";

// Going places in the scheduler. Each tab and drill-in is a route, so a move is
// a router navigation and Back and Forward are the router's history
// (src/features/schedule/README.md, "URL state"). This file adds what the
// router doesn't know: which params a tab carries back (Search's text,
// Generate's results), the short name Back is labeled with, a base view under a
// link straight to a drill-in, and the term and open plan, which are saved app
// state the URL also carries.

let router: AnyRouter | null = null;

/** Hands the router to the non-React actions below; the scheduler's route calls it. */
export function useScheduleRouter(): AnyRouter {
  const current = useRouter();
  // In an effect, not during render: React may unmount and remount the
  // shell without rendering it again (StrictMode does, in dev), and the
  // remount must hand the router over again.
  useLayoutEffect(() => {
    router = current;
    return () => {
      if (router === current) router = null;
    };
  }, [current]);
  return current;
}

/**
 * The URL's latest location: the history's, parsed. The router's state
 * catches up once the route has loaded, a moment later.
 */
function latest(r: AnyRouter) {
  return r.parseLocation(r.history.location);
}

/** The view on screen now (or about to be), outside React. */
export function currentView(): ScheduleView {
  const location = router ? latest(router) : undefined;
  const view = router && location ? viewAt(router, location) : null;
  return view ?? { tab: useUi.getState().lastTab, drill: null };
}

/** A stale option should never look like the person's original schedule. */
export function showMissingOption(): void {
  useGenerateRun.setState({ view: "form", missingOption: true });
  goTo({ tab: "generate", drill: null }, { replace: true });
}

/** The term on screen, once the term list is in (the shared plan's aside). */
function ownTermId(): string | null {
  const { terms } = useCatalog.getState();
  return terms
    ? (pickTerm(terms, useUi.getState().lastTermId)?.id ?? null)
    : null;
}

/** The params every scheduler URL keeps, as the current one has them. */
function currentShared(): ScheduleSearch {
  // `from` is for the page it lands on (docs/V3.md §2.12), not for later moves.
  const { from: _from, ...shared } = ScheduleSearchSchema.parse(
    router ? latest(router).search : {},
  );
  return shared;
}

function currentState(): ScheduleHistoryState {
  return ScheduleHistoryStateSchema.parse(router?.history.location.state);
}

/** The current entry's place in the history. */
export function historyIndex(): number {
  return indexOf(router?.history.location.state);
}

/** The same place in the sidebar: tab and drill-in, whatever its sub-tab. */
export function isSameView(a: ScheduleView, b: ScheduleView): boolean {
  if (a.tab !== b.tab || !a.drill !== !b.drill) return false;
  return !a.drill || !b.drill || sameDrillSubject(a.drill, b.drill);
}

/** Search's text and chips as last left in a term, for its tab's URL. */
function searchParams(termId: string | null) {
  const typed = termId ? useSearchStore.getState().byTerm[termId] : undefined;
  return typed
    ? {
        q: typed.query,
        ...filterParams(typed.filters),
        sort: typed.sort === "relevance" ? undefined : typed.sort,
      }
    : {};
}

/**
 * Generate's filters and preference as last left in a term, and its
 * results when they're this term's and last shown (or on their way).
 */
function generateParams(termId: string | null) {
  const run = useGenerateRun.getState();
  const draft = termId ? useGenerateDrafts.getState().drafts[termId] : null;
  return {
    ...(draft ? chipParams(draft) : {}),
    ...(run.view === "results" &&
    run.termId === termId &&
    (run.status.kind === "done" ||
      run.status.kind === "loading" ||
      run.status.kind === "running")
      ? { view: "results" as const }
      : {}),
  };
}

/** Where a view is, with the params its tab carries back. */
export function locationOf(
  view: ScheduleView,
  shared: ScheduleSearch = currentShared(),
): ScheduleLocation {
  const search = compactSearch(shared);
  const { drill, tab } = view;
  if (!drill) {
    const termId = search.term ?? ownTermId();
    return {
      to: TAB_PATHS[tab],
      search: compactSearch({
        ...search,
        ...(tab === "search" ? searchParams(termId) : {}),
        ...(tab === "generate" ? generateParams(termId) : {}),
      }),
    };
  }
  switch (drill.kind) {
    case "course":
      return {
        to: COURSE_PATH,
        params: { code: drill.courseCode },
        search: { ...search, tab },
      };
    case "connection":
      return {
        to: CONNECTION_PATH,
        params: { connectionId: drill.connectionId },
        search: { ...search, tab },
      };
    case "block":
      return {
        to: BLOCK_PATH,
        params: { blockId: drill.blockId ?? "new" },
        search: { ...search, tab },
      };
    case "walk-settings":
      return { to: WALK_SETTINGS_PATH, search: { ...search, tab } };
    case "generated-plan":
      return {
        to: RESULT_PATH,
        params: { resultId: drill.resultId },
        search: { ...search, tab },
      };
  }
}

export interface GoOptions {
  /** Replace the current entry: the app correcting itself, not a move. */
  replace?: boolean;
  /** Params to change on the way (a term, a plan). */
  shared?: Partial<ScheduleSearch>;
  /** Part of the page arriving, not a move: the drawer stays at rest. */
  arrival?: boolean;
}

/**
 * Shows a view. A push labels the new entry's Back with the view it came
 * from ("‹ Search"); the same URL is never pushed twice.
 */
export function goTo(view: ScheduleView, options: GoOptions = {}): void {
  if (!router) return;
  // Left for another product, whose code is still loading: a correction from
  // here (a connection that's gone) would take that move's place.
  if (options.replace && productAt(latest(router).pathname) !== "schedule")
    return;
  const location = locationOf(view, {
    ...currentShared(),
    ...options.shared,
  });
  const detailsTab: CourseDetailsTab | undefined =
    view.drill?.kind === "course" ? view.drill.tab : undefined;
  const same =
    router.buildLocation(location as never).href ===
    router.history.location.href;
  const here = currentState();
  if (same && here.detailsTab === detailsTab) return;
  const from = viewName(currentView());
  // Plain `/schedule` names no view, so there's nothing for Back to return
  // to: the first move from it (a tab tapped before saved state loaded)
  // takes its place.
  const replace = options.replace || same || onIndex(router);
  const arrival = options.arrival ? true : undefined;
  const state: ScheduleHistoryState = replace
    ? { ...here, inApp: true, detailsTab, arrival }
    : {
        inApp: true,
        backLabel: from.label,
        backMono: from.mono,
        detailsTab,
        arrival,
        panel: undefined,
      };
  void router.navigate({
    ...(location as object),
    replace,
    state: (prev: object) => ({ ...prev, ...state }),
    resetScroll: false,
  } as never);
}

/**
 * Shows a drill-in view first put over its tab's own view: a link from
 * outside, or the view a plain `/schedule` reopens, so Back stays in the app.
 * Where Back already does (the entry before is another of the app's pages:
 * Chat, the landing story, a product's tab), the view takes this entry's
 * place alone, so Back returns to where it was opened from.
 */
function goToWithBase(view: ScheduleView): void {
  if (!router) return;
  // The router numbers a tab's entries from 0, the page's first.
  if (indexOf(router.history.location.state) > 0) {
    if (onIndex(router)) goTo(view, { replace: true, arrival: true });
    else markInApp({ arrival: view.drill ? true : undefined });
    return;
  }
  goTo({ tab: view.tab, drill: null }, { replace: true, arrival: true });
  if (!view.drill) return;
  // The history batches writes in one tick into one; the base must land.
  router.history.flush();
  goTo(view, { arrival: true });
}

/**
 * Marks the entry as the app's, exactly as it is (Search hasn't read its
 * text yet), and as its page's arrival where `arrival` says so.
 */
function markInApp({ arrival }: { arrival?: true }): void {
  if (!router) return;
  void router.navigate({
    to: router.history.location.pathname,
    search: (prev: object) => prev,
    replace: true,
    state: (prev: object) => ({ ...prev, inApp: true, arrival }),
    resetScroll: false,
  } as never);
}

/** The history entry was written as its page arrived (`GoOptions.arrival`). */
export function isArrival(state: unknown): boolean {
  return ScheduleHistoryStateSchema.parse(state).arrival === true;
}

/** The entry being moved to now is an arrival's. */
export function arrivingNow(): boolean {
  return router ? isArrival(router.history.location.state) : false;
}

/**
 * A link's `#grades`, `#about` or `#instructors` on a course drill-in
 * (`/courses/$code?view=` lands with one): where to land, kept in the
 * entry's history state like an in-app jump, so the hash itself goes.
 */
function withJump(
  view: ScheduleView | null,
  hash: string,
): ScheduleView | null {
  if (view?.drill?.kind !== "course" || view.drill.tab) return view;
  const tab = CourseDetailsTabSchema.safeParse(hash.replace(/^#/, ""));
  return tab.success
    ? { ...view, drill: { ...view.drill, tab: tab.data } }
    : view;
}

/** Starts loading a view's route (its chunk), on intent: hover, focus, a touch. */
export function preloadView(view: ScheduleView): void {
  if (!router) return;
  router.preloadRoute(locationOf(view) as never).catch(() => {});
}

const DRILL_PATHS: Record<DrillEntry["kind"], string> = {
  course: COURSE_PATH,
  connection: CONNECTION_PATH,
  block: BLOCK_PATH,
  "walk-settings": WALK_SETTINGS_PATH,
  "generated-plan": RESULT_PATH,
};

/** Starts loading a route's chunk, unless it's here (the router keeps it). */
function loadChunk(path: string): void {
  const route = (
    router?.routesByPath as Record<string, AnyRoute> | undefined
  )?.[path];
  if (route) router?.loadRouteChunk(route)?.catch(() => {});
}

/**
 * Starts loading a kind of drill-in's route chunk, on intent, before there's
 * a particular one to open (hovering a travel pill).
 */
export function preloadDrill(kind: DrillEntry["kind"]): void {
  loadChunk(DRILL_PATHS[kind]);
}

/** Starts loading every tool's chunk, and a course's details'. */
export function preloadViews(): void {
  for (const path of Object.values(TAB_PATHS)) loadChunk(path);
  preloadDrill("course");
}

/** The drill-in views the sidebar has mounted, innermost last (sidebar-stack.tsx). */
let mounted: readonly DrillEntry[] = [];
export function setMountedDrills(stack: readonly DrillEntry[]): void {
  mounted = stack;
}

/**
 * Drills into a view over the current tab, opening the sidebar. Opening
 * what's already on top does nothing, beyond a new details sub-tab.
 */
export function openDrill(entry: DrillEntry): void {
  useUi.getState().setSidebarOpen(true);
  const view = currentView();
  if (view.drill && sameDrillSubject(view.drill, entry)) {
    const tab = entry.kind === "course" ? entry.tab : undefined;
    if (tab) goTo({ tab: view.tab, drill: entry }, { replace: true });
    return;
  }
  // One course's details for another (or one connection for another) takes its
  // place, keeping its Back to the tab: looking through five courses doesn't
  // leave five entries to walk back through. Something deeper (a course's
  // connection) still pushes.
  goTo(
    { tab: view.tab, drill: entry },
    { replace: view.drill?.kind === entry.kind },
  );
}

/**
 * Closes the top view, showing the one under it: a new place, so it pushes
 * (Add as Plan C, a travel fix). False when already at the tab's root.
 */
export function closeDrill(): boolean {
  const view = currentView();
  if (!view.drill) return false;
  const top = mounted.at(-1);
  const under =
    top && sameDrillSubject(top, view.drill) ? (mounted.at(-2) ?? null) : null;
  goTo({ tab: view.tab, drill: under });
  return true;
}

/** Closes every view over the tab (the open course's block clicked again). */
export function closeToTab(): void {
  const view = currentView();
  if (view.drill) goTo({ tab: view.tab, drill: null });
}

/** A Back that hasn't landed after this long isn't going to. */
export const BACK_LANDS_WITHIN_MS = 1000;

/** Until then, a Back already sent to the browser hasn't landed yet. */
let backLandsBy = 0;

/**
 * Back from a drill-in (its Back button, `Esc`): the browser's own Back when
 * the entry before is one of ours, so the two are one thing and Forward
 * returns; otherwise (the app's first entry) the view closes. False when
 * there's nothing to go back from.
 */
export function goBack(): boolean {
  if (!currentView().drill) return false;
  return browserBack() !== "none" || closeDrill();
}

/**
 * The browser's Back, when the entry before is the app's: `sent`, or
 * `landing` when one already sent hasn't landed, so this one sends nothing.
 */
function browserBack(): "sent" | "landing" | "none" {
  if (!router || !currentState().backLabel || !router.history.canGoBack())
    return "none";
  // A second Esc before the first lands would go back twice, maybe out of
  // the app.
  if (performance.now() < backLandsBy) return "landing";
  backLandsBy = performance.now() + BACK_LANDS_WITHIN_MS;
  router.history.back();
  return "sent";
}

/**
 * Takes back an entry this page just pushed that turned out to say nothing
 * new (a filter menu's visit that ended where it began): the browser's Back,
 * when the entry before is the app's. False when it sent nothing.
 */
export function dropLastEntry(): boolean {
  return browserBack() === "sent";
}

/**
 * Leaves a view for the one it was opened from: the browser's Back where
 * opening it `pushed` an entry, so Forward returns to it. False when that
 * started nothing: another Back is still landing.
 */
export function returnTo(view: ScheduleView, pushed: boolean): boolean {
  const back = pushed ? browserBack() : "none";
  if (back === "none") goTo(view, { replace: !pushed });
  return back !== "landing";
}

/** Whether the current URL names a view, rather than being plain `/schedule`. */
function onIndex(r: AnyRouter): boolean {
  return routeAt(r, r.history.location.pathname).path === "/schedule/";
}

/**
 * The scheduler route's side of navigation: marks the page's first entry as
 * the app's (putting a tab under a link straight to a drill-in), opens the
 * saved view on a plain `/schedule`, drops a generated plan that's gone,
 * remembers the view for next time, and keeps the term and open plan in step
 * with the URL.
 */
export function useScheduleNavigation(view: ScheduleView): void {
  const r = useScheduleRouter();
  const restored = useUi((s) => s.restored);
  const termsKnown = useCatalog(
    (s) => s.terms !== null || s.termsState === "error",
  );
  const [deepLink, setDeepLink] = useState<string | null>(null);

  // The page's first entry.
  useEffect(() => {
    const here = ScheduleHistoryStateSchema.parse(r.history.location.state);
    const history = r.history.subscribe(() => {
      backLandsBy = 0;
    });
    if (here.inApp) return history;
    const location = latest(r);
    const shared = ScheduleSearchSchema.parse(location.search);
    if (shared.term) setDeepLink(shared.term);
    const opened = withJump(viewAt(r, location), location.hash);
    // Generate restores an option in place or replaces it with its form.
    if (opened?.drill && opened.drill.kind !== "generated-plan")
      goToWithBase(opened);
    else if (opened) markInApp({});
    return history;
  }, [r]);

  useEffect(() => {
    if (!deepLink || !termsKnown) return;
    const { terms } = useCatalog.getState();
    track("deep_link_opened", {
      outcome: terms?.some((t) => t.id === deepLink) ? "ok" : "unknown-term",
    });
    setDeepLink(null);
  }, [deepLink, termsKnown]);

  // A plain `/schedule` opens what was saved (SPEC §3.13), once it's loaded.
  useEffect(() => {
    if (!restored || !onIndex(r)) return;
    const { lastTab, lastDrill } = useUi.getState();
    goToWithBase({ tab: lastTab, drill: lastDrill });
  }, [restored, r]);

  const drill = view.drill;
  const run = useGenerateRun((s) => s.status);
  const termsFailed = useCatalog((s) => s.termsState === "error");
  useEffect(() => {
    if (drill?.kind !== "generated-plan") return;
    if (run.kind === "loading" || run.kind === "running") return;
    // Generate mounts under its details. On a fresh page let it read the
    // saved draft and rerun it before deciding whether the option is gone.
    if (
      run.kind === "idle" &&
      view.tab === "generate" &&
      drill.resultId.split(",").every(parseSectionKey) &&
      !termsFailed
    )
      return;
    const here =
      run.kind === "done" &&
      run.result.results.some((x) => x.id === drill.resultId);
    if (!here) showMissingOption();
  }, [drill, run, view.tab, termsFailed]);

  // Generate's results after a reload or from a copied link: not here, so the
  // form shows. Only `view` goes: a link's filters aren't in the form yet, and
  // `goTo` would write the form's own over them.
  const generate = useTabSearch("generate");
  const results = generate
    ? GenerateTabSearchSchema.parse(generate).view === "results"
    : false;
  const runTermId = useGenerateRun((s) => s.termId);
  const termId = ScheduleSearchSchema.parse(r.state.location.search).term;
  useEffect(() => {
    if (!results || run.kind === "loading" || run.kind === "running") return;
    if (run.kind === "done" && (!termId || runTermId === termId)) return;
    const { pathname, search } = latest(r);
    if (pathname !== TAB_PATHS.generate) return;
    void r.navigate({
      to: TAB_PATHS.generate,
      search: { ...search, view: undefined },
      replace: true,
      state: (prev: object) => ({ ...prev, ...currentState(), inApp: true }),
      resetScroll: false,
    } as never);
  }, [r, results, run, runTermId, termId]);

  // Saved for the next visit, once saved state can't overwrite it.
  const inUrl = useViewInUrl();
  const tab = view.tab;
  // By value: a new location with the same view isn't a change.
  const target = JSON.stringify(restorableTarget(drill));
  useEffect(() => {
    if (!restored || !inUrl) return;
    useUi.setState({
      lastTab: tab,
      lastDrill: JSON.parse(target) as DrillTarget | null,
    });
  }, [restored, inUrl, tab, target]);

  useTermAndPlanInUrl(r, restored && termsKnown);
}

/**
 * The term on screen and the open plan are saved app state (the open plan
 * per term is part of the workspace, with undo), and the URL carries them
 * too so Back returns to the last plan tab. A move through history, or a
 * link, puts the stores where the URL says; an edit that moves them (a new
 * plan, undo, a plan that's gone) replaces the URL to match.
 */
function useTermAndPlanInUrl(r: AnyRouter, ready: boolean): void {
  useEffect(() => {
    if (!ready) return;
    const urlSearch = () =>
      ScheduleSearchSchema.parse(
        r.options.parseSearch(r.history.location.search),
      );
    const onScheduler = () =>
      routeAt(r, r.history.location.pathname).path?.startsWith("/schedule") ??
      false;

    const follow = () => {
      if (!onScheduler()) return;
      const { term, planId } = urlSearch();
      const { terms } = useCatalog.getState();
      if (term && terms?.some((t) => t.id === term) && ownTermId() !== term)
        useUi.getState().setLastTermId(term);
      if (planId) {
        const w = useWorkspace.getState();
        const plan = w.plans.find((p) => p.id === planId);
        if (plan && activePlanId(w, plan.termId) !== plan.id)
          w.activatePlan(plan.termId, plan.id);
      }
    };
    const write = () => {
      if (!onScheduler()) return;
      const term = ownTermId();
      if (!term) return;
      const planId = activePlanId(useWorkspace.getState(), term);
      const now = urlSearch();
      if (now.term === term && now.planId === planId) return;
      void r.navigate({
        to: r.history.location.pathname,
        // The params every view keeps come first, as `locationOf` writes them.
        search: ({
          plan,
          demo,
          term: _term,
          planId: _planId,
          ...rest
        }: Record<string, unknown>) =>
          compactSearch({ plan, demo, term, planId, ...rest }),
        replace: true,
        state: (prev: object) => prev,
        resetScroll: false,
      } as never);
    };

    follow();
    write();
    const stops = [
      r.history.subscribe(({ action }: { action: { type: string } }) => {
        if (action.type === "PUSH" || action.type === "REPLACE") return;
        follow();
        write();
      }),
      useWorkspace.subscribe(write),
      useUi.subscribe((s, prev) => {
        if (s.lastTermId !== prev.lastTermId) write();
      }),
      useCatalog.subscribe((s, prev) => {
        if (s.terms !== prev.terms) write();
      }),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  }, [r, ready]);
}
