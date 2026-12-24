import type { LocalId, Plan, SettingsDoc, TermId } from "~/core/schema";
import type { FourYearDoc } from "~/core/schema/four-year";
import {
  isAppMadePlan,
  isUntouchedPlan,
  sameJson,
  withPlan,
  withSettingsDoc,
} from "~/core/sync";
import type { Workspace } from "~/state/plan-ops";
import type { WorkspaceState } from "~/state/workspace-store";

// Changes that come from the account (plan sync, V2 §5.4), not from the
// person: a pulled doc, a conflict's result, the first sign-in's union. They
// aren't undoable, and undo must not bring back what they replaced, so each
// step of history gets the same change: a replaced plan's history is gone,
// and steps that only touched it disappear.

export interface RemoteChange {
  /** Plans the account replaced, added (at the end) or removed (`null`). */
  readonly plans?: readonly (readonly [LocalId, Plan | null])[];
  /**
   * Four-year docs the same way (V3 §2.4). Only Plan's page shows them; the
   * scheduler leaves them to IndexedDB.
   */
  readonly fourYear?: readonly (readonly [LocalId, FourYearDoc | null])[];
  /** The settings doc: blocks, colors, travel, main plans and the prefs. */
  readonly settings?: SettingsDoc;
  /**
   * The account's plans arrived in these terms (a pull, the first sign-in),
   * so an untouched plan the app made there on its own goes (V2 §5.3). Sync
   * storage has already dropped the ones it held, and `known` is every plan
   * it holds: any other plan here is one the app made while the step ran,
   * whose write hadn't landed when the step read IndexedDB.
   */
  readonly arrived?: {
    readonly terms: readonly TermId[];
    readonly known: readonly LocalId[];
  };
}

/** The change applied to one version of the workspace (a history step too). */
export function withRemoteChange<W extends Workspace>(
  w: W,
  change: RemoteChange,
): W {
  let plans = w.plans;
  for (const [id, plan] of change.plans ?? [])
    plans = withPlan(plans, id, plan);
  let { blocks, colors, mainPlans } = w;
  if (change.settings) {
    if (!sameJson(blocks, change.settings.blocks))
      blocks = change.settings.blocks;
    if (!sameJson(colors, change.settings.colors))
      colors = change.settings.colors;
    if (!sameJson(mainPlans, change.settings.mainPlans))
      mainPlans = change.settings.mainPlans;
  }
  if (
    plans === w.plans &&
    blocks === w.blocks &&
    colors === w.colors &&
    mainPlans === w.mainPlans
  )
    return w;
  return { ...w, plans, blocks, colors, mainPlans };
}

/**
 * The plans the app made on its own that sync storage never saw, in the terms
 * the account's plans arrived in (`RemoteChange.arrived`). `plans` are those
 * here before they arrived.
 */
function unseenDefaults(
  plans: readonly Plan[],
  arrived: RemoteChange["arrived"],
): ReadonlySet<LocalId> {
  const terms = new Set(arrived?.terms);
  const known = new Set(arrived?.known);
  return new Set(
    plans
      .filter(
        (p) =>
          terms.has(p.termId) && !known.has(p.id) && isAppMadePlan(p, plans),
      )
      .map((p) => p.id),
  );
}

/**
 * `w` without the `gone` plans, but for one a step of history has something in
 * (a course added, then undone): redo still brings that back.
 */
function withoutDefaults<W extends Workspace>(
  w: W,
  gone: ReadonlySet<LocalId>,
): W {
  const plans = w.plans.filter((p) => !gone.has(p.id) || !isUntouchedPlan(p));
  return plans.length === w.plans.length ? w : { ...w, plans };
}

/**
 * Whether two versions hold the same work. Which tab is open isn't work: undo
 * leaves it alone where nothing else changed (`~/state/workspace-store`).
 */
function sameWorkspace(a: Workspace, b: Workspace): boolean {
  return (
    sameJson(a.plans, b.plans) &&
    sameJson(a.blocks, b.blocks) &&
    sameJson(a.colors, b.colors) &&
    sameJson(a.mainPlans, b.mainPlans)
  );
}

/**
 * A history stack (`past` or `future`, oldest first) with the change applied
 * to every step. `next` is the state that follows the stack's last step (the
 * workspace now, with the change applied). A step that no longer changes
 * anything, because all it did was replaced, is dropped. `gone` are the plans
 * the change's arrival drops, which every step has had since they were made.
 */
export function rebaseHistory<E extends { before: Workspace }>(
  entries: readonly E[],
  change: RemoteChange,
  next: Workspace,
  gone: ReadonlySet<LocalId> = new Set(),
): E[] {
  const mapped = entries.map((e) => ({
    ...e,
    before: withoutDefaults(withRemoteChange(e.before, change), gone),
  }));
  return mapped.filter((e, i) => {
    const after = i + 1 < mapped.length ? mapped[i + 1]?.before : next;
    return after === undefined || !sameWorkspace(e.before, after);
  });
}

/**
 * The workspace store (`useWorkspace`), handed in by the scheduler: this
 * chunk loads lazily and imports none of the scheduler's modules.
 */
export interface WorkspaceStore {
  getState: () => WorkspaceState;
  setState: (partial: Partial<WorkspaceState>) => void;
  subscribe: (
    listener: (next: WorkspaceState, prev: WorkspaceState) => void,
  ) => () => void;
}

/**
 * Shows a change from the account in the workspace store: not undoable, no
 * toast, and undo never brings back what it replaced (`rebaseHistory`).
 */
export function applyRemoteChange(
  store: WorkspaceStore,
  change: RemoteChange,
): void {
  const state = store.getState();
  const current: Workspace = {
    plans: state.plans,
    blocks: state.blocks,
    colors: state.colors,
    activePlanByTerm: state.activePlanByTerm,
    mainPlans: state.mainPlans,
  };
  const changed = withRemoteChange(current, change);
  const gone = unseenDefaults(current.plans, change.arrived);
  const workspace = withoutDefaults(changed, gone);
  const settings = change.settings
    ? withSettingsDoc(
        {
          plans: workspace.plans,
          blocks: workspace.blocks,
          colors: workspace.colors,
          travel: state.travel,
          mainPlans: workspace.mainPlans,
          // The store doesn't hold the prefs: the host shows them (boot.ts).
          prefs: change.settings.prefs,
        },
        change.settings,
      )
    : { travel: state.travel };
  if (workspace === current && settings.travel === state.travel) return;
  const past = rebaseHistory(state.past, change, workspace, gone);
  const future = rebaseHistory(state.future, change, workspace, gone);
  // The latest change's own step went: its toast's button would step through
  // an older one instead.
  const undone = state.notice?.kind === "undo";
  const last = (undone ? state.future : state.past).at(-1);
  const stale =
    last !== undefined &&
    rebaseHistory([last], change, workspace, gone).length === 0;
  store.setState({
    ...workspace,
    travel: settings.travel,
    past,
    future,
    ...(stale ? { notice: null } : {}),
  });
}
