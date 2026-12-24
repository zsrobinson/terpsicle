import { useRouter } from "@tanstack/react-router";
import { cn } from "cn";
import {
  type ReactNode,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { PageBar } from "~/components/page-bar";
import { movesDrawer } from "~/components/workbench/drawer-return";
import {
  lazyDrawer,
  Workbench,
  WorkbenchSidebar,
} from "~/components/workbench/layout";
import { PendingSheet } from "~/components/workbench/pending-sheet";
import {
  RailButton,
  railHint,
  WorkbenchRail,
} from "~/components/workbench/rail";
import {
  PLAN_COLUMN,
  PlanPending,
} from "~/components/workbench/semesters-skeleton";
import { SkipLinks } from "~/components/workbench/skip-links";
import { termTags } from "~/core/catalog/term-tag";
import { semesterCounts } from "~/core/four-year/loading-shape";
import { statusResolver } from "~/core/four-year/status";
import { defaultFirstTerm } from "~/core/four-year/terms";
import { PLAN_VIEW_PATHS } from "~/core/routing/plan-location";
import { type IsoDate, type PlanTab, SIDEBAR_WIDTH } from "~/core/schema";
import { changedFourYearKeys, type DocKey } from "~/core/sync";
import { newYorkClock } from "~/core/todo/list";
import { useAccount } from "~/features/auth/account-store";
import { UnreadAccount } from "~/features/auth/unread-account";
import {
  claimAccountSync,
  useAccountPrefsSettled,
} from "~/features/prefs/synced-prefs";
import { InstallAppButton } from "~/features/pwa/install-entry";
import { useUnreadAccount } from "~/features/sync/status";
import { MOBILE_QUERY, useIsMobile } from "~/hooks/use-media-query";
import { bootFourYear, bootSignedIn, rememberFourYear } from "~/lib/boot-hints";
import { indexOf } from "~/lib/history-index";
import { lazyComponent } from "~/lib/lazy-component";
import { useSearchKey, useShortcut } from "~/lib/shortcuts";
import { holdTransitions } from "~/lib/view-transition";
import { readSidebarWidth } from "~/state/sidebar-width-pref";
import { InlineError } from "~/ui/inline-error";
import { PageHeader } from "~/ui/page-header";
import { ProductPage } from "~/ui/product-page";
import { PageSkeleton } from "~/ui/skeleton";
import { StartPageSkeleton } from "~/ui/start-page";
import { createDocForImport, openDemoPlan } from "./actions";
import { Board } from "./board";
import {
  fourYearDb,
  startFourYear,
  useFourYearFacts,
  useReloadWhenIndexStale,
} from "./data";
import { resetTranscriptImport } from "./import-state";
import {
  CLOSE_DRILL,
  isDrilled,
  type PlanModel,
  PlanModelProvider,
  type PlanNav,
  PlanNavProvider,
  usePlanModel,
} from "./model";
import { PlanBar } from "./plan-bar";
import { PLAN_SIDEBAR_FRAME_ID, PlanSidebarContent } from "./plan-sidebar";
import { ScheduleGapsProvider, useScheduleGaps } from "./schedule-line";
import { useActiveFourYear, useFourYear } from "./store";
import { PlanTabTitle } from "./tab-title";
import { PlanToasts } from "./toasts";
import { clickRailView, openProblems, openView } from "./view-nav";
import { PLAN_VIEWS } from "./views";
import {
  INITIAL_PLAN_WORKBENCH,
  PLAN_BOARD_ID,
  PLAN_SIDEBAR_ID,
  planDrawerReturn,
  planDrawerSnap,
  scrollToTerm,
  usePlanWorkbench,
} from "./workbench-store";

// `/plan` (docs/V3.md §2.13): the four-year plan, local first, on the
// scheduler's workbench (src/components/workbench; docs/COHESION.md §4): the family
// bar with the plan's name, a rail of Plan's two tools (Overview, Search),
// the open view in the sidebar and the four-year grid as the canvas
// (./board.tsx). A phone stacks the grid's
// cards, with the sidebar in the same drawer as the scheduler's. The first
// visit, with no plan yet, is a page of its own, and so is Import, a reading
// page (docs/PRODUCT-MODEL.md §3).

// The phone drawer (Base UI's Drawer) is its own chunk, fetched at once on phones only.
const PlanDrawer = lazyDrawer(() =>
  import("./plan-drawer").then((m) => m?.PlanDrawer),
);

// The first visit is its own chunk too, with Radix's select: someone who
// already has a plan never loads it. It's a moment, not a place (it shows
// until a plan exists, at any of Plan's URLs), so it isn't a route. A chunk
// that doesn't arrive says so in its place: the route's error state would take
// Plan's Undo with it, right after the last plan is deleted.
const PlanFirstVisit = lazyComponent(
  () => import("./first-visit").then((m) => m.PlanFirstVisit),
  FirstVisitMissing,
  {
    Loading: () => <StartPageSkeleton label="Loading your four-year plans" />,
  },
);

function FirstVisitMissing() {
  return (
    <ProductPage width="note">
      <PageHeader title="Start your four-year plan" />
      <InlineError
        message="This page didn't load. Check your connection and try again."
        onRetry={() => void PlanFirstVisit.preload()}
      />
    </ProductPage>
  );
}

let ahead: { start: Promise<void>; done: boolean } | null = null;

/**
 * Reads this browser's plans and, where it has none, gets the first visit's
 * code while the route loads, so the page's first render is the one that
 * stays: the Worker's first visit gives way to the page's own, with no loading
 * state between. A page left before it draws (`signal`) starts over.
 */
export async function readyPlan(signal: AbortSignal): Promise<void> {
  if (signal.aborted) return;
  const mine = { start: startFourYear(), done: false };
  ahead = mine;
  signal.addEventListener("abort", () => {
    if (ahead === mine) ahead = null;
  });
  const started = mine.start
    // The page says what went wrong.
    .catch(() => {})
    .then(() => {
      mine.done = true;
    });
  await Promise.all([
    Promise.race([
      started,
      new Promise((resolve) => setTimeout(resolve, READ_MS)),
    ]),
    // Settles, here or failed.
    bootFourYear() ? null : PlanFirstVisit.preload(),
  ]);
}

/** The longest the page waits for the plans; then it draws its loading state. */
const READ_MS = 3000;

/** New York's date, for term status. */
export function useToday(): IsoDate {
  const date = newYorkClock(Date.now()).date;
  return useMemo(() => date, [date]);
}

/**
 * Syncs the four-year docs while someone is signed in (V3 §2.4), once they're
 * loaded (or read again, on coming back): a sync that started first could be
 * overwritten by that read. The engine loads with the first sign-in, so
 * signed-out visitors download none of it.
 */
function usePlanSync(ready: boolean) {
  const signedIn = useAccount((s) => s.status === "signed-in");
  const userId = useAccount((s) => s.user?.id ?? null);
  // Changes made before the engine loads (while /api/me answers and its
  // chunk arrives) are handed to it, or a synced doc's edit would never be
  // marked unsaved. Once it runs, it follows the store itself.
  const earlier = useRef(new Set<DocKey>());
  const running = useRef(false);
  // This page's plan sync carries the synced prefs: none of its own for them.
  useEffect(() => claimAccountSync(), []);
  useEffect(
    () =>
      useFourYear.subscribe((next, prev) => {
        const before = prev.history.present.docs;
        const after = next.history.present.docs;
        if (running.current || before === after) return;
        if (next.changedBy !== "person") return;
        for (const key of changedFourYearKeys(before, after))
          earlier.current.add(key);
      }),
    [],
  );
  useEffect(() => {
    if (!ready || !signedIn || !userId) return;
    let cancelled = false;
    let stop: (() => void) | undefined;
    void import("./sync").then((module) => {
      if (cancelled) return;
      running.current = true;
      const keys = [...earlier.current];
      earlier.current.clear();
      stop = module.startPlanSync(
        userId,
        () => void useAccount.getState().load(),
        keys,
      );
    });
    return () => {
      cancelled = true;
      running.current = false;
      stop?.();
    };
  }, [ready, signedIn, userId]);
}

/** ⌘Z and ⇧⌘Z, wherever Plan is, the first visit too: your last plan may just have gone. */
function UndoKeys() {
  const undo = useFourYear((s) => s.undo);
  const redo = useFourYear((s) => s.redo);
  useShortcut({ key: "z", mod: true, shift: false }, () => {
    undo();
    return true;
  });
  useShortcut({ key: "z", mod: true, shift: true }, () => {
    redo();
    return true;
  });
  return null;
}

/** `/` and ⌘K Search, `1` and `2` the tools, Esc closes a course. */
function Shortcuts({ nav }: { nav: PlanNav }) {
  const search = () => {
    openView(nav, "search", true);
    return true;
  };
  useShortcut({ key: "/" }, search);
  useSearchKey(search);
  useShortcut(
    PLAN_VIEWS.map((v) => ({ key: v.shortcut })),
    (event) => {
      const view = PLAN_VIEWS.find((v) => v.shortcut === event.key);
      if (!view) return false;
      // Search's key selects what's in the box, as `/` does.
      openView(nav, view.tab, true);
      return true;
    },
  );
  useShortcut({ key: "Escape" }, () => {
    if (isDrilled(nav.search)) nav.back(CLOSE_DRILL);
    else return false;
    return true;
  });
  return null;
}

/**
 * A place the URL names is one you can see, as in the scheduler: moving to
 * another view or a course opens a collapsed sidebar and raises a resting
 * drawer to half. Arriving isn't a move: on a phone the drawer rests at
 * peek, whatever the address, so the semesters are what you see and nothing
 * moves as the page loads (docs/PRODUCT-MODEL.md §2.3). Back returns each
 * view at the height it had, even after a drag (drawer-return.ts).
 */
function useWorkbenchFollowsUrl(nav: PlanNav) {
  const router = useRouter();
  const { tab, course, credit, semester } = nav.search;
  // Where a link lands (Schedule's "View four-year plan"), read as it arrives.
  const arrival = useRef(semester);
  arrival.current = semester;
  const place = `${tab} ${course ?? ""} ${credit ?? ""}`;
  const last = useRef<string | null>(null);
  const drill = course !== undefined || credit !== undefined;
  const wasDrill = useRef(false);
  const at = useRef(0);
  const snap = usePlanWorkbench((s) => s.drawerSnap);
  useEffect(() => {
    // Import is a page of its own: coming back from it is an arrival too.
    const first = last.current === null || last.current.startsWith("import ");
    const moved = last.current !== place;
    last.current = place;
    const from = at.current;
    const index = indexOf(router.history.location.state);
    at.current = index;
    // The details' own Back, where it closes them in place.
    const closed = index === from && wasDrill.current && !drill;
    wasDrill.current = drill;
    if (first) {
      planDrawerReturn.reset();
      // Each visit starts with the sidebar open, and the drawer at peek
      // unless the first visit's way in asked for its view
      // (`arriveWithDrawerUp`).
      const { keepDrawer } = usePlanWorkbench.getState();
      usePlanWorkbench.setState({
        sidebarOpen: true,
        keepDrawer: false,
        ...(keepDrawer
          ? {}
          : { drawerSnap: INITIAL_PLAN_WORKBENCH.drawerSnap }),
      });
      if (arrival.current && window.matchMedia(MOBILE_QUERY).matches)
        scrollToTerm(arrival.current);
      return;
    }
    if (!moved) return;
    const ui = usePlanWorkbench.getState();
    if (!ui.sidebarOpen) ui.setSidebarOpen(true);
    if (ui.keepDrawer) {
      planDrawerReturn.reset();
      usePlanWorkbench.setState({ keepDrawer: false });
    } else if (index < from || closed) {
      const to = planDrawerReturn.back(closed ? index - 1 : index);
      if (to) ui.setDrawerSnap(to);
    } else {
      // The layer left keeps its height for Back, moved or not.
      if (index > from) planDrawerReturn.leaving(from, snap);
      // Let the drawer's focus handler keep full if Search already raised
      // it in this commit.
      if (snap === "peek" && ui.drawerSnap === "peek") ui.setDrawerSnap("half");
    }
  }, [place, drill, snap, router]);
  // On a phone, where this moves the drawer, that's the one thing that moves.
  useEffect(
    () =>
      holdTransitions(
        (move) =>
          usePlanWorkbench.getState().keepDrawer ||
          movesDrawer(move, planDrawerSnap(), planDrawerReturn),
      ),
    [],
  );
}

/**
 * The model the semesters draw. What a plan's courses are arrives a file at
 * a time (a department's courses, its history, a term's calendar), a dozen
 * models in half a second, and each drew every semester again. They follow
 * in a render that the next file replaces and a tap interrupts. Whatever the
 * person does to the plan is there at once.
 */
function useCanvasModel(model: PlanModel): PlanModel {
  const settled = useDeferredValue(model);
  return settled.doc === model.doc && settled.target === model.target
    ? settled
    : model;
}

function Workspace({ nav, view }: { nav: PlanNav; view: ReactNode }) {
  // biome-ignore lint/style/noNonNullAssertion: rendered only with an open doc
  const doc = useActiveFourYear()!;
  const today = useToday();
  const model = usePlanModel(doc, today, nav.search.semester);
  const canvasModel = useCanvasModel(model);
  const mobile = useIsMobile();
  const sidebarOpen = usePlanWorkbench((s) => s.sidebarOpen);
  const sidebarWidth = usePlanWorkbench((s) => s.sidebarWidth);
  const setSidebarWidth = usePlanWorkbench((s) => s.setSidebarWidth);
  useReloadWhenIndexStale();
  useSidebarWidth();
  useWorkbenchFollowsUrl(nav);
  const preload = usePreloadView();
  const { tab } = nav.search;
  const importing = tab === "import";
  // Leaving Import, or Plan, forgets the paste.
  useEffect(() => {
    if (!importing) resetTranscriptImport();
  }, [importing]);
  useEffect(() => resetTranscriptImport, []);
  if (importing)
    return (
      <PlanNavProvider value={nav}>
        <PlanModelProvider value={model}>
          <Shortcuts nav={nav} />
          {/* A reading page (docs/PRODUCT-MODEL.md §3): its steps, one
              column, and no canvas until they're done. */}
          <ProductPage width="text">{view}</ProductPage>
        </PlanModelProvider>
      </PlanNavProvider>
    );
  return (
    <PlanNavProvider value={nav}>
      <PlanModelProvider value={model}>
        <Shortcuts nav={nav} />
        <PlanTabTitle />
        <Workbench
          mobile={mobile}
          before={
            <SkipLinks
              canvasId={PLAN_BOARD_ID}
              canvasName="semesters"
              sidebarId={PLAN_SIDEBAR_ID}
              onSidebar={toSidebar}
            />
          }
          bar={
            <PlanBar
              compact={mobile}
              onOpenProblems={() => openProblems(nav)}
            />
          }
          rail={
            <WorkbenchRail
              label="Plan views"
              footer={<InstallAppButton side="right" />}
            >
              {PLAN_VIEWS.map((v) => (
                <RailButton
                  key={v.tab}
                  icon={v.icon}
                  label={v.label}
                  hint={railHint(v.label, {
                    current: v.tab === tab,
                    open: sidebarOpen,
                    drilled: isDrilled(nav.search),
                  })}
                  shortcut={v.shortcut}
                  current={v.tab === tab}
                  open={sidebarOpen}
                  controls={PLAN_SIDEBAR_ID}
                  onClick={() => clickRailView(nav, v.tab)}
                  onPreload={() => preload(v.tab)}
                />
              ))}
            </WorkbenchRail>
          }
          sidebar={
            <WorkbenchSidebar
              id={PLAN_SIDEBAR_FRAME_ID}
              open={sidebarOpen}
              width={sidebarWidth}
              onWidth={setSidebarWidth}
            >
              <PlanSidebarContent view={view} />
            </WorkbenchSidebar>
          }
          drawer={<PlanDrawer view={view} onPreload={preload} />}
          canvas={
            <div className={cn(PLAN_COLUMN, "pt-3 pb-8 md:pt-2")}>
              <PlanModelProvider value={canvasModel}>
                <Board />
              </PlanModelProvider>
            </div>
          }
          canvasId={PLAN_BOARD_ID}
          paperTitle={doc.name}
          canvasClassName="scroll-thin scroll-pt-4 overflow-y-auto overscroll-y-contain"
        />
      </PlanModelProvider>
    </PlanNavProvider>
  );
}

/** Loads a view's route on intent (hover, focus, a touch), as the scheduler's rail does. */
function usePreloadView(): (tab: PlanTab) => void {
  const router = useRouter();
  return useCallback(
    (tab: PlanTab) => {
      router.preloadRoute({ to: PLAN_VIEW_PATHS[tab] }).catch(() => {});
    },
    [router],
  );
}

/** The skip link to the sidebar: opens it, or raises the drawer, then focuses it. */
function toSidebar() {
  const ui = usePlanWorkbench.getState();
  if (!ui.sidebarOpen) ui.setSidebarOpen(true);
  if (ui.drawerSnap === "peek") ui.setDrawerSnap("half");
  requestAnimationFrame(() =>
    document.getElementById(PLAN_SIDEBAR_ID)?.focus(),
  );
}

/**
 * The sidebar's saved width (the scheduler's too), read as the workbench
 * opens, and forgotten when it closes: the scheduler may change it before
 * the next visit, and a stale width here would flash before it's read.
 */
function useSidebarWidth() {
  useEffect(() => {
    const db = fourYearDb();
    let cancelled = false;
    (db ? readSidebarWidth(db) : Promise.resolve(SIDEBAR_WIDTH.default))
      .catch(() => SIDEBAR_WIDTH.default)
      .then((sidebarWidth) => {
        if (!cancelled) usePlanWorkbench.setState({ sidebarWidth });
      });
    return () => {
      cancelled = true;
      usePlanWorkbench.setState({ sidebarWidth: null });
    };
  }, []);
}

/**
 * A link straight to Import (`/plan/import`) with no plan yet: the view
 * opens on a new plan, as its first-visit button would, rather than the
 * first visit hiding it; `?demo=1` with no plan opens the Computer Science
 * plan. Only as the page loads: deleting your last plan later still leaves
 * the first visit.
 */
function useArrivalWithoutPlan(
  ready: boolean,
  hasPlan: boolean,
  nav: PlanNav,
  today: IsoDate,
) {
  const router = useRouter();
  const checked = useRef(false);
  const tab = nav.search.tab;
  const demo = nav.search.demo === "1";
  useEffect(() => {
    if (!ready || checked.current) return;
    checked.current = true;
    if (demo) {
      // The param goes either way, so a reload is the plan, not the demo.
      // From the address as it is now, not this view's (`nav`): a view tapped
      // while the plans were read may still be loading, and carries it along.
      void router.navigate({
        to: ".",
        search: (prev: Record<string, unknown>) => ({
          ...prev,
          demo: undefined,
        }),
        state: (prev: Record<string, unknown>) => prev,
        replace: true,
      } as never);
      if (!hasPlan) void openDemoPlan(defaultFirstTerm(today));
      return;
    }
    if (hasPlan) return;
    if (tab === "import") createDocForImport(defaultFirstTerm(today));
  }, [ready, hasPlan, tab, today, demo, router]);
}

/**
 * Before the plans are read: the route's loading frame still (`PlanPending`),
 * so what comes next starts where it did. Import, a page of its own, holds a
 * page's skeleton on a phone.
 */
function PlansLoading({ importing }: { importing: boolean }) {
  return (
    <>
      <p role="status" className="sr-only">
        Loading your four-year plans
      </p>
      {importing ? (
        <>
          <PendingSheet />
          <div aria-hidden="true" className="flex flex-1 flex-col md:hidden">
            <ProductPage width="app">
              <PageSkeleton />
            </ProductPage>
          </div>
        </>
      ) : (
        <PlanPending
          start={
            <div className="flex flex-1 flex-col md:hidden">
              <StartPageSkeleton label="Loading your four-year plans" />
            </div>
          }
        />
      )}
    </>
  );
}

/**
 * Signed in, with no plan on this device and the account not heard from: a
 * new device's plan is still on its way, so Plan is loading, not a place to
 * start one. Once sync's first step is done (or has taken too long), what's
 * here is what there is.
 */
function useAccountPlanComing(hasPlan: boolean): boolean {
  const status = useAccount((s) => s.status);
  const settled = useAccountPrefsSettled();
  const signedIn =
    status === "signed-in" || (status === "loading" && bootSignedIn());
  return !hasPlan && signedIn && !settled;
}

export function PlanPage({ nav, view }: { nav: PlanNav; view: ReactNode }) {
  const phase = useFourYear((s) => s.phase);
  const doc = useActiveFourYear();
  const today = useToday();
  const [loaded, setLoaded] = useState(() => ahead?.done ?? false);
  useEffect(() => {
    let cancelled = false;
    const start = ahead?.start ?? startFourYear();
    ahead = null;
    // The course index failing doesn't stop the docs, or their sync.
    void start
      .catch((error: unknown) => console.error(error))
      .then(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const calendars = useFourYearFacts((s) => s.calendars);
  const hasPlan = doc !== null;
  const settling = useAccountPlanComing(hasPlan);
  const unread = useUnreadAccount();
  const coming = settling || (!hasPlan && unread === "reading");
  // Not the first visit's page, which says there's no plan.
  const missing = !hasPlan && unread === "failed";
  const read = loaded && phase === "ready";
  const known = read && !coming && !missing;
  const statusOf = useMemo(
    () => statusResolver(today, calendars),
    [today, calendars],
  );
  const tags = useMemo(() => termTags(today, calendars), [today, calendars]);
  const gaps = useScheduleGaps(doc, {
    statusOf,
    tags,
    ready: phase !== "loading",
  });
  useEffect(() => {
    if (!known) return;
    if (!doc) rememberFourYear(null);
    else if (gaps) rememberFourYear(semesterCounts(doc, statusOf, gaps));
  }, [known, doc, statusOf, gaps]);
  usePlanSync(read);
  useArrivalWithoutPlan(known, hasPlan, nav, today);
  // The semesters wait for the schedules they're compared with; a first visit
  // has none to compare.
  const comparing = doc !== null && !gaps;
  const loading = phase === "loading" || coming || comparing;
  // The toasts stay put as the page changes under them (Delete, then Undo).
  return (
    <>
      <PlanToasts />
      {loading ? null : <UndoKeys />}
      {doc && gaps && !loading ? (
        <ScheduleGapsProvider value={gaps}>
          <Workspace nav={nav} view={view} />
        </ScheduleGapsProvider>
      ) : (
        // The first visit is the page every product starts from
        // (`StartPage`). The moment before the plans are read is the
        // route's loading frame still, past the rail where there's a plan.
        <>
          {/* The first visit's bar has no part of its own: its title is
              the page's, and it has nothing yet to share or fix. */}
          <PageBar heading={loading ? "Plan" : undefined} loading={loading} />
          {loading ? (
            <PlansLoading importing={nav.search.tab === "import"} />
          ) : missing ? (
            <ProductPage width="note">
              <PageHeader title="Your plan didn't load" />
              <UnreadAccount />
            </ProductPage>
          ) : (
            <PlanFirstVisit today={today} go={nav.go} />
          )}
        </>
      )}
    </>
  );
}
