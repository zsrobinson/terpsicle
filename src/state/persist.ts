import { replaceEqualDeep } from "@tanstack/react-query";
import { freezeCourseColors, freezeOrder } from "~/core/color";
import {
  BlockSchema,
  type CourseCode,
  type CourseColor,
  CourseColorPrefSchema,
  DEFAULT_TRAVEL_SETTINGS,
  DEFAULT_UI_PREFS,
  type Plan,
  PlanSchema,
  type SettingsRow,
  SettingsRowSchema,
  type UiPrefs,
  validRows,
} from "~/core/schema";
import { diffById, type TerpsicleDb } from "./db";
import { useGenerateDrafts } from "./generate-drafts";
import type { Workspace } from "./plan-ops";
import { uiPrefsOf, useUi } from "./ui-store";
import { useWorkspace } from "./workspace-store";

// Loads the stores from IndexedDB, then writes every change back. Writes are
// queued so they land in order; each store change writes only the rows that
// changed. The undo stack, hover state and search text aren't persisted
// (DATA.md §5).

/**
 * Reads everything into the stores. Invalid rows are skipped, never fatal.
 * `hold` leaves the workspace's `hydrated` false, for a caller that has
 * something to do first (save what changes next, `?demo=1`) and sets it then.
 * `cancelled`: the page that asked has gone, so what was read is dropped. It
 * would land over the next page's stores, and anything done there since.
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
  useUi.setState({
    lastTab: ui.tab,
    lastDrill: ui.drill,
    sidebarOpen: ui.sidebarOpen,
    theme: ui.theme,
    lastTermId: ui.lastTermId,
    collapsedGroups: ui.collapsedGroups,
    sidebarWidth: ui.sidebarWidth,
    calendarView: ui.calendarView,
  });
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
 * Once per device, the first load after review r10: every saved course's
 * color as round 9 painted it, stored (`freezeCourseColors`), so no
 * schedule changes color when colors stop being worked out on each paint.
 * Marked done only once there's a course to keep, so a device whose plans
 * arrive by sync after this load still freezes them on its next. `plans`
 * come in `freezeOrder`: a course two plans painted differently keeps the
 * color of the one open in its term.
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
  const enqueue = (write: () => Promise<unknown>) => {
    queue = queue.then(write).catch(onError);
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
  };
}
