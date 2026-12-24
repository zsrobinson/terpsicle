import { replaceEqualDeep } from "@tanstack/react-query";
import { liveQuery } from "dexie";
import { isTermPast } from "~/core/catalog/terms";
import { freezeCourseColors, freezeOrder } from "~/core/color";
import {
  BlockSchema,
  type CourseCode,
  type CourseColor,
  CourseColorPrefSchema,
  DEFAULT_TRAVEL_SETTINGS,
  DEFAULT_UI_PREFS,
  type LocalId,
  MainPlansSchema,
  type Plan,
  PlanSchema,
  type SettingsDoc,
  type SettingsRow,
  SettingsRowSchema,
  type TermId,
  TravelSettingsSchema,
  type UiPrefs,
  validRows,
} from "~/core/schema";
import type { DocKey } from "~/core/sync/docs";
import { sameJson } from "~/core/sync/equal";
import { userClock } from "~/core/time/clock";
import { diffById, type TerpsicleDb } from "./db";
import { useGenerateDrafts } from "./generate-drafts";
import type { Workspace } from "./plan-ops";
import { uiPrefsOf, useUi } from "./ui-store";
import { markUnsynced } from "./unsynced";
import { useWorkspace, type WorkspaceState } from "./workspace-store";

// Loads the stores from IndexedDB, then writes every change back. Writes are
// queued so they land in order; each store change writes only the rows that
// changed. The undo stack, hover state and search text aren't persisted
// (DATA.md §5).

/**
 * Reads everything into the stores. Invalid rows are skipped, never fatal.
 * `hold` leaves the workspace's `hydrated` false, for a caller that has
 * something to do first (save what changes next, `?demo=1`) and sets it then.
 * `cancelled`: the page that asked has gone, so what was read is dropped rather
 * than land over the next page's stores.
 */
export async function hydrate(
  db: TerpsicleDb,
  {
    hold = false,
    cancelled = () => false,
  }: { hold?: boolean; cancelled?: () => boolean } = {},
): Promise<void> {
  const [plans, blocks, colors, settings] = await db.transaction(
    "r",
    [db.plans, db.blocks, db.courseColors, db.settings],
    () =>
      Promise.all([
        db.plans.toArray(),
        db.blocks.toArray(),
        db.courseColors.toArray(),
        db.settings.toArray(),
      ]),
  );
  if (cancelled()) return;
  const rows = validRows("settings", SettingsRowSchema, settings);
  const ui =
    rows.find((r) => r.key === "ui")?.value ??
    (DEFAULT_UI_PREFS satisfies UiPrefs);
  const travel =
    rows.find((r) => r.key === "travel")?.value ?? DEFAULT_TRAVEL_SETTINGS;
  const drafts = rows.find((r) => r.key === "generate")?.value ?? {};
  const mainPlans = rows.find((r) => r.key === "mainPlans")?.value ?? {};
  const savedPlans = validRows("plans", PlanSchema, plans);
  const savedColors = await frozenColors(
    db,
    freezeOrder(
      savedPlans,
      new Set(Object.values(ui.activePlanByTerm)),
      new Set(Object.values(mainPlans)),
    ),
    Object.fromEntries(
      validRows("courseColors", CourseColorPrefSchema, colors).map((c) => [
        c.courseCode,
        c.color,
      ]),
    ),
    rows.some((r) => r.key === "colorsFrozen"),
  );

  if (cancelled()) return;

  // Back from another product, what's saved is nearly always what's here
  // already. The same rows keep their objects, so nothing worked out from
  // them (the week, its problems) is worked out and drawn again.
  const here = useWorkspace.getState();
  useWorkspace.setState({
    plans: sameRows(here.plans, savedPlans),
    blocks: sameRows(here.blocks, validRows("blocks", BlockSchema, blocks)),
    colors: replaceEqualDeep(here.colors, savedColors),
    activePlanByTerm: replaceEqualDeep(
      here.activePlanByTerm,
      ui.activePlanByTerm,
    ),
    mainPlans: replaceEqualDeep(here.mainPlans, mainPlans),
    travel: replaceEqualDeep(here.travel, travel),
    hydrated: !hold,
    past: [],
    future: [],
    // Loading isn't a change: a notice left from an earlier visit to the
    // scheduler in this page (Plan → Schedule → Plan → Schedule) mustn't
    // toast again.
    notice: null,
  });
  useGenerateDrafts.setState({ drafts });
  const lastTermId = termToReopen(ui.lastTermId);
  useUi.setState({
    lastTab: ui.tab,
    // What was open over a term left behind goes with it (`switchTerm`).
    lastDrill: lastTermId === ui.lastTermId ? ui.drill : null,
    sidebarOpen: ui.sidebarOpen,
    theme: ui.theme,
    lastTermId,
    collapsedGroups: ui.collapsedGroups,
    sidebarWidth: ui.sidebarWidth,
    calendarView: ui.calendarView,
  });
}

/**
 * The saved term, unless it's behind us: Fall's week on Spring's first day
 * looks like today's classes and isn't, so Schedule starts from its default
 * again (SPEC §3.0). A link to an old term still opens it, and one picked in
 * this page stays.
 */
function termToReopen(saved: TermId | null): TermId | null {
  return saved !== null &&
    saved !== useUi.getState().lastTermId &&
    isTermPast(saved, userClock(Date.now()).date)
    ? null
    : saved;
}

/** `next`, with each row that says the same as before kept as it was. */
function sameRows<T extends { id: string }>(
  before: readonly T[],
  next: readonly T[],
): readonly T[] {
  const known = new Map(before.map((row) => [row.id, row]));
  return replaceEqualDeep(
    before,
    next.map((row) => replaceEqualDeep(known.get(row.id), row) as T),
  );
}

/**
 * Once per device: every saved course's color as it was painted, stored
 * (`freezeCourseColors`), so no schedule changes color. Marked done only once
 * there's a course to keep, so a device whose plans arrive by sync after this
 * load still freezes them on its next. `plans` come in `freezeOrder`: a course
 * two plans painted differently keeps the color of the one open in its term.
 */
async function frozenColors(
  db: TerpsicleDb,
  plans: readonly Plan[],
  colors: Readonly<Record<CourseCode, CourseColor>>,
  done: boolean,
): Promise<Readonly<Record<CourseCode, CourseColor>>> {
  if (done || !plans.some((p) => p.courses.length > 0)) return colors;
  const frozen = freezeCourseColors(plans, colors);
  const put = Object.entries(frozen).flatMap(([courseCode, color]) =>
    colors[courseCode] === color ? [] : [{ courseCode, color }],
  );
  // Not stored, it runs again next load; this one still paints them so.
  await db
    .transaction("rw", [db.courseColors, db.settings], async () => {
      if (put.length) await db.courseColors.bulkPut(put);
      await db.settings.put({ key: "colorsFrozen", value: true });
    })
    .catch(console.error);
  return frozen;
}

/** Marks the stores loaded without storage (IndexedDB blocked or broken). */
export function hydrateEmpty(): void {
  useWorkspace.setState({ hydrated: true });
}

function uiRow(): SettingsRow {
  const ui = useUi.getState();
  return {
    key: "ui",
    value: {
      ...uiPrefsOf(ui),
      activePlanByTerm: Object.fromEntries(
        Object.entries(useWorkspace.getState().activePlanByTerm).filter(
          (entry): entry is [string, string] => entry[1] !== undefined,
        ),
      ),
    },
  };
}

export interface Persistence {
  stop: () => void;
  /** Resolves when every write queued so far has landed. */
  flushed: () => Promise<void>;
  /**
   * Queues a write after every store change written so far. Plan sync marks
   * a doc dirty this way, so the flag never lands before the doc it marks.
   */
  enqueue: (write: () => Promise<unknown>) => void;
  /**
   * Runs `show`, which puts what IndexedDB already holds into the store
   * (sync's, another tab's). It isn't the person's change: it's neither
   * marked unsaved nor written back, which could land over a newer write.
   */
  showSaved: (show: () => void) => void;
  /** Whether the store change being heard now is a `showSaved`. */
  showingSaved: () => boolean;
  /** Whether a write has failed: then the page holds more than storage does. */
  failed: () => boolean;
}

/**
 * Writes store changes to IndexedDB until stopped. `onError` hears about
 * failed writes (storage full or blocked).
 */
export function startPersisting(
  db: TerpsicleDb,
  onError: (error: unknown) => void = console.error,
): Persistence {
  let queue: Promise<unknown> = Promise.resolve();
  let showingSaved = false;
  let failed = false;
  const enqueue = (write: () => Promise<unknown>) => {
    queue = queue.then(write).catch((error: unknown) => {
      failed = true;
      onError(error);
    });
  };

  // Empty, so the row is written once now: the UI store was filled before
  // this call, and what React did with it in between (a deep link opening a
  // course) would otherwise never reach storage.
  let lastUi = "";
  const writeUiIfChanged = () => {
    const row = uiRow();
    const text = JSON.stringify(row);
    if (text === lastUi) return;
    lastUi = text;
    enqueue(() => db.settings.put(row));
  };
  writeUiIfChanged();

  const stopWorkspace = useWorkspace.subscribe((next, prev) => {
    const w: Workspace = next;
    const p: Workspace = prev;
    if (showingSaved) {
      // Written already, but for a plan the app made on its own that gives
      // way to the account's: storage may hold it by now. Any other plan gone
      // here is gone there, and another tab's Undo may be putting it back.
      const kept = new Set(w.plans.map((x) => x.id));
      const remove = p.plans
        .filter((x) => !kept.has(x.id) && x.courses.length === 0)
        .map((x) => x.id);
      if (remove.length) enqueue(() => db.plans.bulkDelete(remove));
      if (w.activePlanByTerm !== p.activePlanByTerm) writeUiIfChanged();
      return;
    }
    if (w.plans !== p.plans) {
      const { put, remove } = diffById(p.plans, w.plans, (x) => x.id);
      enqueue(() =>
        db.transaction("rw", db.plans, async () => {
          if (put.length) await db.plans.bulkPut(put);
          if (remove.length) await db.plans.bulkDelete(remove);
        }),
      );
    }
    if (w.blocks !== p.blocks) {
      const { put, remove } = diffById(p.blocks, w.blocks, (x) => x.id);
      enqueue(() =>
        db.transaction("rw", db.blocks, async () => {
          if (put.length) await db.blocks.bulkPut(put);
          if (remove.length) await db.blocks.bulkDelete(remove);
        }),
      );
    }
    if (w.colors !== p.colors) {
      const rows = (colors: Workspace["colors"]) =>
        Object.entries(colors).flatMap(([courseCode, color]) =>
          color ? [{ courseCode, color }] : [],
        );
      const before = rows(p.colors);
      const after = rows(w.colors);
      const put = after.filter((row) => p.colors[row.courseCode] !== row.color);
      const remove = before
        .filter((row) => w.colors[row.courseCode] === undefined)
        .map((row) => row.courseCode);
      enqueue(() =>
        db.transaction("rw", db.courseColors, async () => {
          if (put.length) await db.courseColors.bulkPut(put);
          if (remove.length) await db.courseColors.bulkDelete(remove);
        }),
      );
    }
    if (next.travel !== prev.travel) {
      const travel = next.travel;
      enqueue(() => db.settings.put({ key: "travel", value: travel }));
    }
    if (w.mainPlans !== p.mainPlans) {
      const mainPlans = { ...w.mainPlans };
      enqueue(() => db.settings.put({ key: "mainPlans", value: mainPlans }));
    }
    if (w.activePlanByTerm !== p.activePlanByTerm) writeUiIfChanged();
    if (prev.hydrated) {
      const keys = editedKeys(next, prev);
      if (keys.length) enqueue(() => markUnsynced(db, keys));
    }
  });
  const stopUi = useUi.subscribe(writeUiIfChanged);
  const stopDrafts = useGenerateDrafts.subscribe((next, prev) => {
    if (next.drafts === prev.drafts) return;
    const drafts = next.drafts;
    enqueue(() => db.settings.put({ key: "generate", value: drafts }));
  });

  return {
    stop: () => {
      stopWorkspace();
      stopUi();
      stopDrafts();
    },
    flushed: () => queue.then(() => undefined),
    enqueue,
    showSaved: (show) => {
      showingSaved = true;
      try {
        show();
      } finally {
        showingSaved = false;
      }
    },
    showingSaved: () => showingSaved,
    failed: () => failed,
  };
}

/**
 * The sync docs a change touched (`DocKey`), so it's known to be unsaved even
 * when plan sync isn't running to hear of it: offline, before `/api/me`
 * answers, after the session ran out. The empty schedule the app makes for a
 * term with none waits until it's touched, as in sync (`editedDocKeys`).
 */
function editedKeys(next: WorkspaceState, prev: WorkspaceState): DocKey[] {
  const { put, remove } = diffById(prev.plans, next.plans, (p) => p.id);
  const before = new Set(prev.plans.map((p) => p.id));
  const alone = (plan: Plan) =>
    next.plans.every((p) => p.id === plan.id || p.termId !== plan.termId);
  const keys: DocKey[] = [
    ...put
      .filter((p) => before.has(p.id) || p.courses.length > 0 || !alone(p))
      .map((p): DocKey => `plan:${p.id}`),
    ...remove.map((id): DocKey => `plan:${id}`),
  ];
  if (
    next.blocks !== prev.blocks ||
    next.colors !== prev.colors ||
    next.travel !== prev.travel ||
    next.mainPlans !== prev.mainPlans
  )
    keys.push("settings");
  return keys;
}

/** What another tab changed in IndexedDB, to show here (`RemoteChange`). */
export interface SavedChange {
  plans: [LocalId, Plan | null][];
  settings?: SettingsDoc;
}

/**
 * Shows what another tab saves (Schedule open twice, a file added on
 * Settings): a schedule is saved whole, so a tab still showing an older copy
 * would put that back over the other tab's change with its next edit. Plan's
 * store does the same (~/features/four-year/store). `load` brings what shows
 * the change, the first time there is one. Returns a stop.
 */
export function followSaved(
  db: TerpsicleDb,
  persistence: Persistence,
  load: () => Promise<(change: SavedChange) => void>,
): () => void {
  let stopped = false;
  let refreshing = Promise.resolve();
  const same = (a: WorkspaceState, b: WorkspaceState) =>
    a.hydrated === b.hydrated &&
    a.plans === b.plans &&
    a.blocks === b.blocks &&
    a.colors === b.colors &&
    a.travel === b.travel &&
    a.mainPlans === b.mainPlans;

  const refresh = async () => {
    // Before the wait: storage then holds all of it, so what differs is
    // another tab's. A change made here since is caught below.
    const here = useWorkspace.getState();
    await persistence.flushed();
    // What storage wouldn't take is only here: nothing may replace it.
    if (persistence.failed()) return;
    const [plans, blocks, colors, travelRow, mainRow] = await db.transaction(
      "r",
      [db.plans, db.blocks, db.courseColors, db.settings],
      () =>
        Promise.all([
          db.plans.toArray(),
          db.blocks.toArray(),
          db.courseColors.toArray(),
          db.settings.get("travel"),
          db.settings.get("mainPlans"),
        ]),
    );
    const saved = {
      plans: validRows("plans", PlanSchema, plans),
      blocks: validRows("blocks", BlockSchema, blocks),
      colors: Object.fromEntries(
        validRows("courseColors", CourseColorPrefSchema, colors).map((c) => [
          c.courseCode,
          c.color,
        ]),
      ),
      travel: TravelSettingsSchema.safeParse(travelRow?.value),
      mainPlans: MainPlansSchema.safeParse(mainRow?.value),
    };
    const change = savedChange(here, {
      ...saved,
      travel: saved.travel.success ? saved.travel.data : here.travel,
      mainPlans: saved.mainPlans.success
        ? saved.mainPlans.data
        : here.mainPlans,
    });
    if (!change) return;
    const show = await load();
    // Changed here meanwhile: that change's own write brings us back.
    if (stopped || !here.hydrated || !same(useWorkspace.getState(), here))
      return;
    persistence.showSaved(() => show(change));
  };

  const watching = liveQuery(() =>
    Promise.all([
      db.plans.toArray(),
      db.blocks.toArray(),
      db.courseColors.toArray(),
      db.settings.bulkGet(["travel", "mainPlans"]),
    ]),
  ).subscribe({
    // One at a time: a refresh drops what it read once the page has moved on.
    next: () => {
      refreshing = refreshing.then(async () => {
        if (!stopped) await refresh().catch(logUnlessStopped);
      });
    },
    error: logUnlessStopped,
  });
  function logUnlessStopped(error: unknown) {
    if (!stopped) console.warn("Following other tabs", error);
  }
  return () => {
    stopped = true;
    watching.unsubscribe();
  };
}

/** What storage holds that this page doesn't show, or null for nothing. */
function savedChange(
  here: WorkspaceState,
  saved: Pick<
    WorkspaceState,
    "plans" | "blocks" | "colors" | "travel" | "mainPlans"
  >,
): SavedChange | null {
  const stored = new Map(saved.plans.map((p) => [p.id, p]));
  const shown = new Map(here.plans.map((p) => [p.id, p]));
  const plans: SavedChange["plans"] = [
    ...here.plans.flatMap((p): SavedChange["plans"] =>
      stored.has(p.id) ? [] : [[p.id, null]],
    ),
    ...saved.plans.flatMap((p): SavedChange["plans"] =>
      sameJson(shown.get(p.id), p) ? [] : [[p.id, p]],
    ),
  ];
  // In this page's order: storage keeps none for blocks.
  const position = new Map(here.blocks.map((b, i) => [b.id, i]));
  const at = (id: LocalId) => position.get(id) ?? here.blocks.length;
  const blocks = [...saved.blocks].sort((a, b) => at(a.id) - at(b.id));
  const settingsChanged =
    !sameJson(here.blocks, blocks) ||
    !sameJson(here.colors, saved.colors) ||
    !sameJson(here.travel, saved.travel) ||
    !sameJson(here.mainPlans, saved.mainPlans);
  if (plans.length === 0 && !settingsChanged) return null;
  return {
    plans,
    ...(settingsChanged
      ? {
          settings: {
            blocks,
            colors: { ...saved.colors },
            travel: saved.travel,
            mainPlans: { ...saved.mainPlans },
            chatPlans: { ...saved.mainPlans },
            prefs: {},
          },
        }
      : {}),
  };
}
