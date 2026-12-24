import { snapshotOf } from "~/core/catalog";
import { termLabel } from "~/core/catalog/terms";
import { courseMeetings } from "~/core/color";
import { isMainPlan, mainPlansAfterDelete } from "~/core/plans";
import {
  type Block,
  type CourseCode,
  type CourseColor,
  type GenerateDraft,
  type LocalId,
  type PlanCourse,
  type RailTab,
  type SectionCode,
  sectionKey,
  type Term,
  type TermId,
} from "~/core/schema";
import { track } from "~/lib/analytics";
import { type CatalogEvent, useCatalog } from "~/state/catalog-store";
import { useGenerateDrafts } from "~/state/generate-drafts";
import { useGenerateRun } from "~/state/generate-run-store";
import { readActiveTermId } from "~/state/hooks";
import { newLocalId, nowIso } from "~/state/ids";
import { activePlanId } from "~/state/plan-ops";
import { useShare } from "~/state/share-store";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import { currentView, goTo } from "./schedule-nav";

// What people do in the shell, as plain functions: each changes the stores
// and records the analytics event that goes with it, so every entry point
// (menus, shortcuts, the first-visit guide) counts the same way.

/**
 * The last new empty schedule, and the Generate form it cleared: Undo puts
 * the form back, and Redo clears it again.
 */
let startedEmpty: {
  planId: LocalId;
  termId: TermId;
  draft: GenerateDraft | undefined;
} | null = null;

/**
 * A new empty plan. Generate starts over with it: its course list and results
 * were for the plan that was open. Undo brings the list back.
 */
export function createEmptyPlan(termId: TermId): void {
  const planId = newLocalId();
  useWorkspace
    .getState()
    .dispatch(
      { type: "plan/create", id: planId, termId, now: nowIso() },
      "Created an empty schedule",
    );
  startGenerateOver(planId, termId);
  track("plan_created", { source: "empty" });
}

function startGenerateOver(planId: LocalId, termId: TermId): void {
  const { drafts, dropDraft } = useGenerateDrafts.getState();
  startedEmpty = { planId, termId, draft: drafts[termId] };
  dropDraft(termId);
  if (useGenerateRun.getState().termId === termId)
    useGenerateRun.getState().reset();
  // The URL has the form's filters and the results on screen.
  if (currentView().tab === "generate")
    goTo({ tab: "generate", drill: null }, { replace: true });
}

/** Whether the empty schedule Generate last started over with is there. */
function startedEmptyIsHere(): boolean {
  const id = startedEmpty?.planId;
  return useWorkspace.getState().plans.some((p) => p.id === id);
}

/**
 * Undoes or redoes one step, and Generate's form goes with the empty
 * schedule: only when this step took back making it, or made it again.
 * Deleting it, and undoing that, leave the form alone.
 */
function stepWithEmptyPlan(step: "undo" | "redo"): boolean {
  const before = startedEmptyIsHere();
  const done = useWorkspace.getState()[step]();
  if (!done || !startedEmpty || startedEmptyIsHere() === before) return done;
  const { planId, termId, draft } = startedEmpty;
  if (step === "redo" && !before) startGenerateOver(planId, termId);
  if (step === "undo" && before) {
    const { drafts, setDraft } = useGenerateDrafts.getState();
    // A list started since then is the newer one.
    if (draft && !drafts[termId]) setDraft(termId, draft);
  }
  return done;
}

/**
 * A new plan with the given courses, e.g. Generate's "Add as Plan C", in the
 * colors they were shown in. Opens it and returns its id; undoable like any
 * other change.
 */
export function createPlanFrom(
  termId: TermId,
  courses: readonly PlanCourse[],
  {
    source,
    name,
    colors,
  }: {
    source: "generate";
    name?: string;
    colors?: Readonly<Partial<Record<CourseCode, CourseColor>>>;
  },
): LocalId {
  const id = newLocalId();
  useWorkspace
    .getState()
    .dispatch(
      { type: "plan/create", id, termId, name, courses, colors, now: nowIso() },
      name ? `Added ${name}` : "Added a new schedule",
    );
  track("plan_created", { source });
  return id;
}

export function copyPlan(planId: LocalId): void {
  const source = useWorkspace.getState().plans.find((p) => p.id === planId);
  if (!source) return;
  useWorkspace.getState().dispatch(
    {
      type: "plan/duplicate",
      planId,
      id: newLocalId(),
      now: nowIso(),
    },
    `Copied ${source.name}`,
  );
  track("plan_created", { source: "copy" });
}

export function renamePlan(
  planId: LocalId,
  name: string,
  via: "menu" | "double-click",
): void {
  const before = useWorkspace.getState().plans.find((p) => p.id === planId);
  if (!before) return;
  useWorkspace
    .getState()
    .dispatch(
      { type: "plan/rename", planId, name, now: nowIso() },
      `Renamed ${before.name}`,
      { toast: false },
    );
  const after = useWorkspace.getState().plans.find((p) => p.id === planId);
  if (after && after.name !== before.name) track("plan_renamed", { via });
}

export function deletePlan(planId: LocalId): void {
  const { plans, mainPlans } = useWorkspace.getState();
  const plan = plans.find((p) => p.id === planId);
  if (!plan) return;
  // Deleting the main plan passes main to the next tab, and the toast says which.
  const heirId = mainPlansAfterDelete(mainPlans, plans, planId)[plan.termId];
  const heir = isMainPlan(plan, plans, mainPlans)
    ? plans.find((p) => p.id === heirId)
    : undefined;
  useWorkspace.getState().dispatch(
    {
      type: "plan/delete",
      planId,
      replacementId: newLocalId(),
      now: nowIso(),
    },
    `Deleted ${plan.name}`,
    heir
      ? {
          description: `${heir.name} is your main schedule for ${termLabel(plan.termId)} now.`,
        }
      : undefined,
  );
  track("plan_deleted", {});
}

/**
 * Makes a plan its term's main plan (V2 §5.5): the one Chat, Plan, Todo and
 * the calendar feed read. Undoable, with a toast that says what it affects.
 */
export function makeMainPlan(planId: LocalId, via: "menu" | "panel"): void {
  const { plans, mainPlans } = useWorkspace.getState();
  const plan = plans.find((p) => p.id === planId);
  if (!plan || isMainPlan(plan, plans, mainPlans)) return;
  useWorkspace
    .getState()
    .dispatch(
      { type: "plan/make-main", planId },
      `${plan.name} is your main schedule for ${termLabel(plan.termId)}`,
      { description: "Chat, Plan, Todo and your calendar use it now." },
    );
  track("plan_made_main", { via });
}

/** A plan tab: a place of its own in history, so Back returns to the last one. */
export function openPlan(termId: TermId, planId: LocalId): void {
  const view = currentView();
  goTo(view, { shared: { planId } });
  useWorkspace.getState().activatePlan(termId, planId);
}

/** `+` → Generate plans…: generating makes new plans, so it has its own tab (SPEC §3.9). */
export function openGenerate(): void {
  startGenerate();
}

/**
 * Every way into Generate (the tab's `+` entry, the first-visit guide's
 * "Generate plans"): opens the tab with its course field focused.
 */
export function startGenerate(): void {
  openTab("generate", "click");
  useUi.getState().requestFocus("generate");
}

export function openTab(tab: RailTab, via: "click" | "shortcut"): void {
  const ui = useUi.getState();
  const view = currentView();
  if (view.tab === tab && !view.drill && ui.sidebarOpen) {
    // Nowhere to go, so nothing else raises a phone's resting drawer
    // (mobile-drawer.tsx does as the view changes).
    if (ui.drawerSnap === "peek") ui.setDrawerSnap("half");
    return;
  }
  ui.setSidebarOpen(true);
  goTo({ tab, drill: null });
  track("tab_opened", { tab, via });
}

export { goBack } from "./schedule-nav";

/**
 * A click on a rail tab (SPEC §2): another tab opens it; the open tab collapses
 * the sidebar, or first goes back to the tab's own view if drilled in; a
 * collapsed sidebar reopens. Search comes up with its field focused, except
 * under a finger (`touch`), where that would pop the keyboard over the panel.
 */
export function clickRailTab(tab: RailTab, touch = false): void {
  const ui = useUi.getState();
  const view = currentView();
  if (tab !== view.tab || !ui.sidebarOpen) {
    ui.setSidebarOpen(true);
    goTo({ tab, drill: null });
    track("tab_opened", { tab, via: "click" });
  } else if (view.drill) goTo({ tab, drill: null });
  else {
    ui.setSidebarOpen(false);
    track("sidebar_collapsed", {});
    return;
  }
  if (tab === "search" && !touch) ui.requestFocus("search");
}

export function switchTerm(term: Term): void {
  const ui = useUi.getState();
  if (ui.lastTermId === term.id) return;
  // Another term is going somewhere: its views over the old one don't apply.
  goTo(
    { tab: currentView().tab, drill: null },
    {
      shared: {
        term: term.id,
        planId: activePlanId(useWorkspace.getState(), term.id),
      },
    },
  );
  ui.setLastTermId(term.id);
  track("term_switched", { status: term.status });
}

/** The catalog store reports its loads here (it can't import analytics). */
export function trackCatalogEvent(event: CatalogEvent): void {
  if (event.type === "catalog_loaded") {
    const { termId, fromCache, deptsFetched, ms } = event;
    track("catalog_loaded", { termId, fromCache, deptsFetched, ms });
  } else {
    track("catalog_load_failed", {
      termId: event.termId,
      reason: event.reason,
    });
  }
}

export function undo(via: "shortcut" | "toast" | "menu" | "place"): boolean {
  const done = stepWithEmptyPlan("undo");
  if (done) track("undo_used", { via });
  return done;
}

export function redo(): boolean {
  return stepWithEmptyPlan("redo");
}

/** The person's open plan, when there is one they can edit (not a shared view). */
function editablePlan() {
  if (useShare.getState().shared) return null;
  const termId = readActiveTermId();
  if (!termId) return null;
  const w = useWorkspace.getState();
  const id = activePlanId(w, termId);
  const plan = w.plans.find((p) => p.id === id);
  return plan ? { plan, termId } : null;
}

/**
 * Puts a course in a section: switches a placed course, places a saved one,
 * or adds a new one (SPEC §3.3–3.4). Returns false when nothing changed.
 */
export function switchSection(
  courseCode: CourseCode,
  sectionCode: SectionCode,
  via: "ghost" | "list" | "keyboard",
): boolean {
  const target = editablePlan();
  if (!target) return false;
  const { plan, termId } = target;
  const ref = useCatalog
    .getState()
    .byTerm[termId]?.index.sections.get(sectionKey(courseCode, sectionCode));
  if (!ref) return false;
  const existing = plan.courses.find((c) => c.courseCode === courseCode);
  if (existing?.sectionCode === sectionCode) return false;
  const section = { code: sectionCode, snapshot: snapshotOf(ref.section) };
  const now = nowIso();
  const w = useWorkspace.getState();
  if (existing)
    w.dispatch(
      { type: "course/switch", planId: plan.id, courseCode, section, now },
      existing.sectionCode
        ? `Switched ${courseCode} to ${sectionCode}`
        : `Placed ${courseCode} ${sectionCode} in ${plan.name}`,
    );
  else {
    w.dispatch(
      {
        type: "course/add",
        planId: plan.id,
        courseCode,
        section,
        now,
        // Its color keeps clear of these, as its dot and ghosts showed it.
        meetings: courseMeetings(ref.course),
      },
      `Added ${courseCode} ${sectionCode} to ${plan.name}`,
    );
    track("course_added", { via: via === "list" ? "details" : "ghost" });
  }
  track("section_switched", { via });
  return true;
}

/**
 * Course colors are global: the same in every plan and term (SPEC §3.2), except
 * where the open plan holds its own hue for the course: then that hue changes,
 * and no other plan's.
 */
export function setCourseColor(
  courseCode: CourseCode,
  color: CourseColor,
): void {
  const before = useWorkspace.getState();
  const planId = editablePlan()?.plan.id;
  useWorkspace
    .getState()
    .dispatch(
      { type: "color/set", courseCode, color, ...(planId ? { planId } : {}) },
      `Changed ${courseCode}'s color`,
    );
  const after = useWorkspace.getState();
  if (after.colors !== before.colors || after.plans !== before.plans)
    track("course_color_changed", {});
}

/** A labeled block of busy time in the term on screen (SPEC §3.8). */
export function addBlock(
  block: Pick<Block, "label" | "days" | "start" | "end">,
  via: "drag" | "form",
): LocalId | null {
  if (useShare.getState().shared) return null;
  const termId = readActiveTermId();
  if (!termId) return null;
  const id = newLocalId();
  useWorkspace
    .getState()
    .dispatch(
      { type: "block/add", block: { ...block, id, termId } },
      `Added "${block.label}"`,
    );
  track("block_created", { via });
  return id;
}
