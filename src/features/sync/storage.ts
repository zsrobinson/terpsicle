import {
  BlockSchema,
  CourseColorPrefSchema,
  DEFAULT_TRAVEL_SETTINGS,
  DEFAULT_UI_PREFS,
  type LocalSyncDoc,
  LocalSyncDocSchema,
  LocalSyncMetaSchema,
  MainPlansSchema,
  PlanSchema,
  type SettingsDoc,
  SettingsRowSchema,
  SyncedPrefsSchema,
  TravelSettingsSchema,
  validRows,
} from "~/core/schema";
import { FourYearDocSchema } from "~/core/schema/four-year";
import {
  type DocKey,
  type DocSync,
  INITIAL_PLAN_SYNC_STATE,
  type PlanSyncState,
  planSyncReducer,
  SETTINGS_DOC_KEY,
  type SyncedTables,
  sameJson,
} from "~/core/sync";
// Types only: this chunk loads lazily, and signing out loads it on any page,
// so it imports no scheduler modules (scripts/check-bundle.ts).
import type { TerpsicleDb } from "~/state/db";

// Where plan sync keeps its state on the device (Dexie v2, DATA.md §5): the
// synced tables themselves (with Terpsicle Plan's `fourYear`, V3 §2.4), each
// doc's flags (`syncDocs`), the settings doc's `base`, and the `sync` row
// (account and cursor). The engine reads and writes all of it in one
// transaction per step, so two tabs never act on a stale view: IndexedDB runs
// read-write transactions over the same tables one at a time, across tabs too.

/** Everything plan sync knows on this device, at one moment. */
export interface SyncSnapshot {
  /** Whose account the flags and cursor belong to; null before any sign-in. */
  readonly userId: string | null;
  readonly sync: PlanSyncState;
  /** The settings doc as last saved or pulled (V2 §5.4); null before the first. */
  readonly base: SettingsDoc | null;
  readonly tables: SyncedTables;
}

export interface SyncStorage {
  read(): Promise<SyncSnapshot>;
  /**
   * Reads the snapshot, applies `step` (pure, synchronous) and writes back
   * what changed, all in one transaction.
   */
  update(
    step: (s: SyncSnapshot) => SyncSnapshot,
  ): Promise<{ before: SyncSnapshot; after: SyncSnapshot }>;
  /** Forgets the account (flags, cursor, base). Plans stay. */
  clearSync(): Promise<void>;
  /**
   * Removes plans, blocks, colors, travel, main plans, four-year plans,
   * Generate's form and the other products' prefs too (sign out and remove).
   */
  clearAll(): Promise<void>;
}

export const EMPTY_TABLES: SyncedTables = {
  plans: [],
  blocks: [],
  colors: {},
  travel: DEFAULT_TRAVEL_SETTINGS,
  mainPlans: {},
  fourYear: [],
  prefs: {},
};

export const EMPTY_SNAPSHOT: SyncSnapshot = {
  userId: null,
  sync: INITIAL_PLAN_SYNC_STATE,
  base: null,
  tables: EMPTY_TABLES,
};

/** Marks docs edited on this device: dirty, based on whatever rev they had. */
export function markEdited(
  s: SyncSnapshot,
  keys: readonly DocKey[],
): SyncSnapshot {
  const sync = planSyncReducer(s.sync, { type: "edited", keys });
  return sync === s.sync ? s : { ...s, sync };
}

/**
 * Rows to put and ids to delete between two versions of a table. Rows that
 * didn't change keep their identity through core's functions.
 */
function rowChanges<T extends { id: string }>(
  before: readonly T[],
  after: readonly T[],
): { put: T[]; remove: string[] } {
  const was = new Set(before);
  const ids = new Set(after.map((row) => row.id));
  return {
    put: after.filter((row) => !was.has(row)),
    remove: before.filter((row) => !ids.has(row.id)).map((row) => row.id),
  };
}

/**
 * Rows that validate, the rest skipped and logged by their key only:
 * `validRows` logs the row, and these can hold grades (V3 §2.5): a four-year
 * doc, or one sent and not answered in its `syncDocs` row.
 */
function validPrivateRows<T>(
  table: string,
  keyPath: string,
  schema: {
    safeParse(row: unknown): { success: true; data: T } | { success: false };
  },
  rows: readonly unknown[],
): T[] {
  const out: T[] = [];
  for (const row of rows) {
    const parsed = schema.safeParse(row);
    if (parsed.success) out.push(parsed.data);
    else
      console.warn(
        `Skipped an invalid ${table} row`,
        typeof row === "object" && row !== null
          ? Reflect.get(row, keyPath)
          : null,
      );
  }
  return out;
}

function sameFlags(a: DocSync | undefined, b: DocSync | undefined): boolean {
  return (
    a?.rev === b?.rev &&
    a?.dirty === b?.dirty &&
    a?.inFlight === b?.inFlight &&
    a?.sent === b?.sent
  );
}

// ---------- Dexie ----------

const SETTINGS_SYNC_ROW = "sync";
/** Plan's open four-year doc (`FourYearPrefs`): local, but it names a doc that goes with them. */
const SETTINGS_FOUR_YEAR_ROW = "fourYear";
/** Generate's form per term (`GenerateDrafts`): local, but it names their courses. */
const SETTINGS_GENERATE_ROW = "generate";
/**
 * The other products' prefs (`SyncedPrefs`), whoever wrote them: Settings,
 * Reviews and Chat write this row too (~/features/prefs), so every step reads
 * it fresh and a Schedule push carries what they wrote.
 */
export const SETTINGS_PREFS_ROW = "prefs";

export function dexieSyncStorage(db: TerpsicleDb): SyncStorage {
  const tables = [
    db.plans,
    db.blocks,
    db.courseColors,
    db.settings,
    db.syncDocs,
    db.fourYear,
  ];

  async function readInTx(): Promise<SyncSnapshot> {
    const [plans, blocks, colors, settings, docs, fourYear] = await Promise.all(
      [
        db.plans.toArray(),
        db.blocks.toArray(),
        db.courseColors.toArray(),
        db.settings.bulkGet([
          "travel",
          "mainPlans",
          SETTINGS_SYNC_ROW,
          SETTINGS_PREFS_ROW,
        ]),
        db.syncDocs.toArray(),
        db.fourYear.toArray(),
      ],
    );
    const [travelRow, mainPlansRow, syncRow, prefsRow] = settings;
    const travel = TravelSettingsSchema.safeParse(travelRow?.value);
    const mainPlans = MainPlansSchema.safeParse(mainPlansRow?.value);
    const prefs = SyncedPrefsSchema.safeParse(prefsRow?.value);
    const meta = LocalSyncMetaSchema.safeParse(syncRow?.value);
    const flags: Partial<Record<DocKey, DocSync>> = {};
    let base: SettingsDoc | null = null;
    for (const row of validPrivateRows(
      "syncDocs",
      "key",
      LocalSyncDocSchema,
      docs,
    )) {
      flags[row.key] = {
        rev: row.rev,
        dirty: row.dirty,
        inFlight: row.inFlight,
        ...(row.sent ? { sent: row.sent } : {}),
      };
      if (row.key === SETTINGS_DOC_KEY) base = row.base ?? null;
    }
    return {
      userId: meta.success ? meta.data.userId : null,
      sync: { cursor: meta.success ? meta.data.cursor : 0, docs: flags },
      base,
      tables: {
        plans: validRows("plans", PlanSchema, plans),
        blocks: validRows("blocks", BlockSchema, blocks),
        colors: Object.fromEntries(
          validRows("courseColors", CourseColorPrefSchema, colors).map((c) => [
            c.courseCode,
            c.color,
          ]),
        ),
        travel: travel.success ? travel.data : DEFAULT_TRAVEL_SETTINGS,
        mainPlans: mainPlans.success ? mainPlans.data : {},
        fourYear: validPrivateRows(
          "fourYear",
          "id",
          FourYearDocSchema,
          fourYear,
        ),
        prefs: prefs.success ? prefs.data : {},
      },
    };
  }

  async function writeInTx(
    before: SyncSnapshot,
    after: SyncSnapshot,
  ): Promise<void> {
    const a = after.tables;
    const b = before.tables;
    if (a.plans !== b.plans) {
      const { put, remove } = rowChanges(b.plans, a.plans);
      if (put.length) await db.plans.bulkPut(put);
      if (remove.length) await db.plans.bulkDelete(remove);
    }
    if (a.blocks !== b.blocks) {
      const { put, remove } = rowChanges(b.blocks, a.blocks);
      if (put.length) await db.blocks.bulkPut(put);
      if (remove.length) await db.blocks.bulkDelete(remove);
    }
    if (a.colors !== b.colors) {
      await db.courseColors.clear();
      await db.courseColors.bulkPut(
        Object.entries(a.colors).map(([courseCode, color]) => ({
          courseCode,
          color,
        })),
      );
    }
    if (a.travel !== b.travel)
      await db.settings.put({ key: "travel", value: a.travel });
    if (a.mainPlans !== b.mainPlans)
      await db.settings.put({ key: "mainPlans", value: { ...a.mainPlans } });
    if (a.prefs !== b.prefs)
      await db.settings.put({ key: SETTINGS_PREFS_ROW, value: { ...a.prefs } });
    if (a.fourYear !== b.fourYear) {
      const { put, remove } = rowChanges(b.fourYear, a.fourYear);
      if (put.length) await db.fourYear.bulkPut(put);
      if (remove.length) await db.fourYear.bulkDelete(remove);
    }

    const rows: LocalSyncDoc[] = [];
    const removed: DocKey[] = [];
    const keys = new Set([
      ...(Object.keys(before.sync.docs) as DocKey[]),
      ...(Object.keys(after.sync.docs) as DocKey[]),
    ]);
    for (const key of keys) {
      const next = after.sync.docs[key];
      const baseChanged =
        key === SETTINGS_DOC_KEY && !sameJson(before.base, after.base);
      if (!next) {
        if (before.sync.docs[key]) removed.push(key);
      } else if (!sameFlags(before.sync.docs[key], next) || baseChanged) {
        rows.push({
          key,
          ...next,
          ...(key === SETTINGS_DOC_KEY ? { base: after.base } : {}),
        });
      }
    }
    if (rows.length) await db.syncDocs.bulkPut(rows);
    if (removed.length) await db.syncDocs.bulkDelete(removed);

    if (after.userId === null) {
      if (before.userId !== null) await db.settings.delete(SETTINGS_SYNC_ROW);
    } else if (
      after.userId !== before.userId ||
      after.sync.cursor !== before.sync.cursor
    ) {
      await db.settings.put({
        key: SETTINGS_SYNC_ROW,
        value: { userId: after.userId, cursor: after.sync.cursor },
      });
    }
  }

  return {
    read: () => db.transaction("r", tables, readInTx),
    update: (step) =>
      db.transaction("rw", tables, async () => {
        const before = await readInTx();
        const after = step(before);
        if (after !== before) await writeInTx(before, after);
        return { before, after };
      }),
    clearSync: () =>
      db.transaction("rw", [db.settings, db.syncDocs], async () => {
        await db.syncDocs.clear();
        await db.settings.delete(SETTINGS_SYNC_ROW);
      }),
    clearAll: () =>
      db.transaction("rw", tables, async () => {
        // How the app looks stays; what was open in it goes, or the next
        // person would start on the last one's course.
        const ui = SettingsRowSchema.safeParse(await db.settings.get("ui"));
        if (ui.success && ui.data.key === "ui")
          await db.settings.put({
            key: "ui",
            value: {
              ...DEFAULT_UI_PREFS,
              theme: ui.data.value.theme,
              sidebarOpen: ui.data.value.sidebarOpen,
              sidebarWidth: ui.data.value.sidebarWidth,
              calendarView: ui.data.value.calendarView,
            },
          });
        await Promise.all([
          db.plans.clear(),
          db.blocks.clear(),
          db.courseColors.clear(),
          db.syncDocs.clear(),
          db.fourYear.clear(),
          db.settings.bulkDelete([
            "travel",
            "mainPlans",
            SETTINGS_SYNC_ROW,
            SETTINGS_FOUR_YEAR_ROW,
            SETTINGS_PREFS_ROW,
            SETTINGS_GENERATE_ROW,
          ]),
        ]);
      }),
  };
}

// ---------- in memory (tests) ----------

/** A device's storage in memory: for the engine's tests. */
export function memorySyncStorage(
  initial: SyncSnapshot = EMPTY_SNAPSHOT,
): SyncStorage & { snapshot: SyncSnapshot } {
  const storage = {
    snapshot: initial,
    read: async () => storage.snapshot,
    update: async (step: (s: SyncSnapshot) => SyncSnapshot) => {
      const before = storage.snapshot;
      const after = step(before);
      storage.snapshot = after;
      return { before, after };
    },
    clearSync: async () => {
      storage.snapshot = {
        ...storage.snapshot,
        userId: null,
        sync: INITIAL_PLAN_SYNC_STATE,
        base: null,
      };
    },
    clearAll: async () => {
      storage.snapshot = EMPTY_SNAPSHOT;
    },
  };
  return storage;
}
