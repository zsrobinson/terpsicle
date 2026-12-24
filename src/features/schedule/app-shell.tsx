import { memo, useEffect, useState } from "react";
import type { TermId } from "~/core/schema";
import { useSeatWatchesSync } from "~/features/alerts/seat-watches";
import { usePlanHandoff } from "~/features/plan-handoff/use-plan-handoff";
import { track } from "~/lib/analytics";
import { bootSidebarOpen } from "~/lib/boot-hints";
import { useSearchKey, useShortcut } from "~/lib/shortcuts";
import { deptOf, useCatalog } from "~/state/catalog-store";
import { useCampus, useCatalogPolling } from "~/state/data-hooks";
import {
  useActiveTerm,
  useCurrentPlan,
  useTermCatalog,
  useTermSettled,
} from "~/state/hooks";
import { saveSharedCopy, useShare } from "~/state/share-store";
import { indexWhileLoading, useTermSearchIndex } from "~/state/term-search";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import { noteToast } from "~/ui/toast";
import { openTab, redo, undo } from "./actions";
import { CalendarRegion } from "./calendar-region";
import { CatalogError, useCatalogFailure } from "./catalog-error";
import { PlanTabs } from "./plan-tabs";
import { PlansMenu } from "./plans-menu";
import { Rail } from "./rail";
import { preloadViews, useScheduleNavigation } from "./schedule-nav";
import { useScheduleView } from "./schedule-view";
import { openSearchFrom } from "./search-return";
import { SharedPill } from "./shared-pill";
import { SidebarContent } from "./sidebar";
import { SidebarStackProvider } from "./sidebar-stack";
import { CALENDAR_MAIN_ID, SkipLinks } from "./skip-links";
import { PlanTabsPlaceholder } from "./term-slot";

/** The desktop sidebar's element, which its resize handle controls. */
const SIDEBAR_ID = "sidebar";

import {
  lazyDrawer,
  Workbench,
  WorkbenchSidebar,
} from "~/components/workbench/layout";
import { useIsMobile } from "~/hooks/use-media-query";
import { savesData } from "~/lib/saves-data";
import { PaperTitle, ScheduleTabTitle } from "./tab-title";
import { TABS } from "./tabs";
import { TermSwitcher } from "./term-switcher";
import { TopBar } from "./top-bar";
import { UndoToasts } from "./undo-toasts";

// The phone drawer (Base UI's Drawer) is its own chunk, fetched at once on phones only.
const MobileDrawer = lazyDrawer(() =>
  import("./mobile-drawer").then((m) => m?.MobileDrawer),
);

// The layout in SPEC §2, on the workbench (~/components/workbench): top bar; rail, one
// sidebar panel and a calendar that fills the rest. On phones, the same
// pieces with the sidebar in a bottom drawer. State lives in src/state;
// this file wires it to the screen.

export interface AppShellProps {
  /** `?plan=` from the URL: a shared plan to show read-only. */
  sharedParam?: string | undefined;
  /** Drops `?plan=` from the URL (Save a copy, ✕, or a bad link). */
  onClearShared?: () => void;
  /** `?from=plan`: the term Plan's "View schedule" hands over (docs/V3.md §2.12). */
  handoff?: { readonly termId: TermId | undefined } | null;
  /** Drops `?from=` once the handoff is done. */
  onHandoffDone?: () => void;
}

export function AppShell(props: AppShellProps) {
  useSeatWatchesSync();
  return (
    <SidebarStackProvider>
      <FollowsTheView />
      <ScheduleTabTitle />
      <Shell {...props} />
    </SidebarStackProvider>
  );
}

/**
 * What follows every move without drawing: the URL's side of navigation. In its
 * own component, so a tool switch renders these and not the bar, the week and
 * every panel (README.md, "Speed").
 */
function FollowsTheView() {
  useScheduleNavigation(useScheduleView());
  // Once the week's own data is in, the code of what a tap can open next: a
  // finger gives no hover to start it on, and a view whose code isn't here
  // shows its skeleton for a third of a second, however fast the rest is.
  const settled = useTermSettled();
  const ahead = settled && !savesData();
  useEffect(() => {
    if (ahead) preloadViews();
  }, [ahead]);
  // And Search's index, in steps, so the first letter finds it built.
  const { termId } = useActiveTerm();
  const catalog = useTermCatalog(termId);
  useTermSearchIndex(ahead ? catalog?.index : null);
  const loading = !settled && !savesData() ? catalog?.manifest : null;
  useEffect(() => {
    if (loading) return indexWhileLoading(loading);
  }, [loading]);
  return null;
}

function Shell({
  sharedParam,
  onClearShared,
  handoff = null,
  onHandoffDone = noop,
}: AppShellProps) {
  const mobile = useIsMobile();

  useShellShortcuts();
  const handingOff = usePlanHandoff(handoff, onHandoffDone);
  useDefaultPlan(Boolean(sharedParam) || handingOff);
  useTermData();
  const shared = useSharedLink(sharedParam, onClearShared, mobile);
  const failure = useCatalogFailure();
  const calendar = failure ? (
    <CatalogError message={failure} />
  ) : (
    <CalendarRegion />
  );

  // A phone's bar has one control for the term and the plan (./plans-menu),
  // or a shared plan's pill alone: the term beside it pushed its ✕ under
  // the problem count. The drawer's header names the term then.
  const topBar = (
    <TopBar
      compact={mobile}
      term={mobile ? null : <TermSwitcher />}
      plans={shared.plans}
    />
  );

  return (
    <Workbench
      mobile={mobile}
      before={<SkipLinks />}
      bar={topBar}
      rail={<Rail />}
      sidebar={<SchedulerSidebar />}
      drawer={<MobileDrawer />}
      canvas={calendar}
      canvasId={CALENDAR_MAIN_ID}
      after={<UndoToasts />}
      paperTitle={<PaperTitle />}
    />
  );
}

/**
 * The desktop sidebar. Its width is subscribed to here, not in the shell, so a
 * drag doesn't redraw the calendar. The handle waits for the saved prefs: the
 * head script has already drawn the saved width, and the store's default would
 * flash first.
 */
const SchedulerSidebar = memo(function SchedulerSidebar() {
  // Until the saved prefs are read, closed if the last visit left it so
  // (the frame snapshot's head-script mark), so it never closes after the
  // first paint and pulls the calendar left.
  const open = useUi((s) => s.sidebarOpen && (s.restored || bootSidebarOpen()));
  const width = useUi((s) => (s.restored ? s.sidebarWidth : null));
  const setWidth = useUi((s) => s.setSidebarWidth);
  return (
    <WorkbenchSidebar
      id={SIDEBAR_ID}
      open={open}
      width={width}
      onWidth={setWidth}
    >
      <SidebarContent />
    </WorkbenchSidebar>
  );
});

/** Search opened with its box focused: `/`, or ⌘K from anywhere in Schedule. */
function searchFromKey() {
  openSearchFrom(() => {
    openTab("search", "shortcut");
    useUi.getState().requestFocus("search", true);
  });
  return true;
}

/** Undo and redo are for your own schedules, which a shared one covers. */
const ownOnScreen = () => useShare.getState().shared === null;

/**
 * `/` and ⌘K search, `1`–`5` tabs, ⌘Z undo, ⇧⌘Z redo. Esc lives with the
 * sidebar.
 */
function useShellShortcuts() {
  useShortcut({ key: "/" }, searchFromKey);
  useSearchKey(searchFromKey);
  useShortcut(
    TABS.map((t) => ({ key: t.shortcut })),
    (event) => {
      const tab = TABS.find((t) => t.shortcut === event.key);
      if (!tab) return false;
      // Search's key opens it as `/` does, its field focused.
      if (tab.id === "search") return searchFromKey();
      openTab(tab.id, "shortcut");
      return true;
    },
  );
  useShortcut(
    { key: "z", mod: true, shift: false },
    () => ownOnScreen() && undo("shortcut"),
  );
  useShortcut(
    [
      { key: "z", mod: true, shift: true },
      { key: "y", mod: true, shift: false },
    ],
    () => ownOnScreen() && redo(),
  );
}

function noop() {}

/**
 * First visit (or a new term): make sure there's a plan to show. `hold`
 * waits: for a shared link, or for Plan's handoff to make the plan itself.
 */
function useDefaultPlan(hold: boolean) {
  const { termId } = useActiveTerm();
  const hydrated = useWorkspace((s) => s.hydrated);
  const sharing = useShare((s) => s.shared !== null) || hold;
  const ensurePlan = useWorkspace((s) => s.ensurePlan);
  // Watched, not only checked on arrival: undo can go back to before the term
  // had a schedule (its empty one isn't in history, nor is a saved copy's).
  const none = useWorkspace((s) => s.plans.every((p) => p.termId !== termId));
  useEffect(() => {
    // A shared link changes nothing until "Save a copy" (SPEC §3.11).
    if (none && hydrated && termId && !sharing) ensurePlan(termId);
  }, [none, hydrated, termId, sharing, ensurePlan]);
}

/**
 * Loads the catalog of the term on screen (search, fit and problems need all
 * of it; the plan's departments come first), polls it for seats, and loads
 * the campus map once the plan has somewhere to walk between.
 */
function useTermData() {
  const termId = useActiveTerm().termId;
  const client = useCatalog((s) => s.client);
  const ensureTerm = useCatalog((s) => s.ensureTerm);
  const current = useCurrentPlan();
  const placed = current?.plan.courses.some((c) => c.sectionCode !== null);
  const planDepts = current
    ? [...new Set(current.plan.courses.map((c) => deptOf(c.courseCode)))]
        .sort()
        .join(",")
    : "";
  useEffect(() => {
    // A shared link can name its term before the data source is ready.
    if (termId && client)
      void ensureTerm(termId, planDepts ? planDepts.split(",") : []);
  }, [termId, client, ensureTerm, planDepts]);
  useCatalogPolling(termId);
  useCampus(Boolean(placed));
}

/** Opens `?plan=` read-only in place of the plan tabs, and handles the pill. */
function useSharedLink(
  param: string | undefined,
  onClear: (() => void) | undefined,
  mobile: boolean,
) {
  const shared = useShare((s) => s.shared);
  const open = useShare((s) => s.open);
  const close = useShare((s) => s.close);
  const { termId } = useActiveTerm();
  const [saving, setSaving] = useState(false);
  // Saving takes fresh snapshots from the catalog, so it waits for it.
  const catalogReady = useCatalog((s) => s.termsState === "ready");
  // The catalog didn't load (the canvas says so, with Try again): the plans'
  // place stays empty rather than shimmer as if they were coming.
  const catalogFailed = useCatalog((s) => s.termsState === "error");
  // Until the saved plans are in, the phone's menu would say "No plan yet"
  // and then move for "Plan A": it holds its place until it knows.
  const hydrated = useWorkspace((s) => s.hydrated);

  useEffect(() => {
    if (!param) {
      close();
      return;
    }
    const result = open(param);
    track("shared_link_opened", {
      outcome: result.ok
        ? "ok"
        : result.error.kind === "malformed"
          ? "invalid"
          : "newer-version",
    });
    if (!result.ok) {
      // A link from a newer version opens once this tab is that version:
      // Reload goes back to the link, which clearing takes out of the URL.
      noteToast(result.error.message, {
        id: "shared-link",
        reload: result.error.kind === "newer-version" && {
          href: window.location.href,
        },
      });
      onClear?.();
    }
  }, [param, open, close, onClear]);

  const save = async () => {
    if (!shared || saving || !catalogReady) return;
    setSaving(true);
    try {
      const copy = await saveSharedCopy(shared.payload);
      if (!copy) {
        noteToast(
          "Couldn't load this schedule's courses, so it wasn't copied. Try again in a moment.",
          { id: "shared-copy" },
        );
        return;
      }
      track("plan_created", { source: "shared" });
      track("shared_plan_saved", { droppedSections: copy.dropped.length });
      if (copy.dropped.length > 0) {
        const list = copy.dropped.map((k) => k.replace("-", " ")).join(", ");
        // "CMSC320 0301 isn't offered anymore, so it wasn't copied."
        noteToast(
          `${list} ${copy.dropped.length === 1 ? "isn't" : "aren't"} offered anymore, so ${copy.dropped.length === 1 ? "it wasn't" : "they weren't"} copied.`,
        );
      }
      onClear?.();
    } finally {
      setSaving(false);
    }
  };

  const plans = shared ? (
    <SharedPill
      saving={saving || !catalogReady}
      onSave={() => void save()}
      onClose={() => {
        close();
        onClear?.();
      }}
    />
  ) : termId && (hydrated || !mobile) ? (
    mobile ? (
      <PlansMenu termId={termId} />
    ) : (
      <PlanTabs termId={termId} />
    )
  ) : catalogFailed ? null : (
    <PlanTabsPlaceholder />
  );
  return { plans, pill: shared !== null };
}
