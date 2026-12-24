import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_UI_PREFS } from "~/core/schema";
import {
  fourYearDocKey,
  planDocKey,
  planSyncReducer,
  SETTINGS_DOC_KEY,
  settingsDocOf,
} from "~/core/sync";
import { aBlock, aFourYear, aPlan, aSettingsDoc } from "~/fixtures";
import { TerpsicleDb } from "~/state/db";
import { dexieSyncStorage, markEdited } from "./storage";

// Plan sync's state in IndexedDB (Dexie v2): one transaction reads the synced
// tables and the flags, and writes back only what a step changed.

let db: TerpsicleDb;
let count = 0;
const planA = aPlan({ id: "plan_a_0001" });
const planB = aPlan({ id: "plan_b_0001", name: "Schedule B", order: 1 });

describe("dexieSyncStorage", () => {
  beforeEach(async () => {
    db = new TerpsicleDb(`sync-storage-${++count}`);
    await db.plans.bulkPut([planA, planB]);
    await db.blocks.put(aBlock());
    await db.courseColors.put({ courseCode: "CMSC351", color: "teal" });
    await db.settings.put({
      key: "travel",
      value: { pace: "faster", accessible: false, extraMinutes: 0 },
    });
  });
  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it("reads the synced tables, with no account before a first sign-in", async () => {
    const snapshot = await dexieSyncStorage(db).read();
    expect(snapshot.userId).toBeNull();
    expect(snapshot.sync).toEqual({ cursor: 0, docs: {} });
    expect(snapshot.base).toBeNull();
    expect(snapshot.tables).toMatchObject({
      plans: [planA, planB],
      blocks: [aBlock()],
      colors: { CMSC351: "teal" },
      travel: { pace: "faster" },
      mainPlans: {},
    });
  });

  it("writes back only what a step changed: tables, flags, base and cursor", async () => {
    const storage = dexieSyncStorage(db);
    const base = aSettingsDoc();
    await storage.update((s) => ({
      userId: "tstudent",
      base,
      sync: {
        cursor: 7,
        docs: {
          [planDocKey(planA.id)]: { rev: 3, dirty: false, inFlight: false },
          [SETTINGS_DOC_KEY]: { rev: 7, dirty: false, inFlight: false },
        },
      },
      tables: {
        ...s.tables,
        plans: [{ ...planA, name: "Renamed" }],
        mainPlans: { "202701": planA.id },
      },
    }));
    expect((await db.plans.toArray()).map((p) => p.name)).toEqual(["Renamed"]);
    expect(await db.settings.get("sync")).toEqual({
      key: "sync",
      value: { userId: "tstudent", cursor: 7 },
    });
    expect(await db.syncDocs.get(SETTINGS_DOC_KEY)).toEqual({
      key: SETTINGS_DOC_KEY,
      rev: 7,
      dirty: false,
      inFlight: false,
      base,
    });

    await storage.update((s) => markEdited(s, [planDocKey(planA.id)]));
    const again = await storage.read();
    expect(again.userId).toBe("tstudent");
    expect(again.base).toEqual(base);
    expect(again.sync.docs[planDocKey(planA.id)]).toEqual({
      rev: 3,
      dirty: true,
      inFlight: false,
    });
    expect(again.tables.mainPlans).toEqual({ "202701": planA.id });
    expect(settingsDocOf(again.tables).blocks).toEqual([aBlock()]);
  });

  it("reads and writes the other products' prefs whole, keys it doesn't know too", async () => {
    const storage = dexieSyncStorage(db);
    expect((await storage.read()).tables.prefs).toEqual({});
    const prefs = {
      ai: { features: false },
      chatRules: { seen: ["CMSC351"] },
      later: { view: "week" },
    };
    await db.settings.put({ key: "prefs", value: prefs });
    const read = await storage.read();
    expect(read.tables.prefs).toEqual(prefs);
    expect(settingsDocOf(read.tables).prefs).toEqual(prefs);

    // A step that changes something else leaves the row alone.
    await storage.update((s) => ({
      ...s,
      tables: { ...s.tables, mainPlans: { "202701": planA.id } },
    }));
    expect((await db.settings.get("prefs"))?.value).toEqual(prefs);

    // A step that changes the prefs writes the row.
    await storage.update((s) => ({
      ...s,
      tables: {
        ...s.tables,
        prefs: { ...s.tables.prefs, ai: { features: true } },
      },
    }));
    expect((await db.settings.get("prefs"))?.value).toEqual({
      ...prefs,
      ai: { features: true },
    });
  });

  it("remembers what was sent and not answered, and forgets it with the answer", async () => {
    const storage = dexieSyncStorage(db);
    const key = planDocKey(planA.id);
    await storage.update((s) => ({
      ...markEdited(s, [key]),
      userId: "tstudent",
    }));
    await storage.update((s) => ({
      ...s,
      sync: planSyncReducer(s.sync, {
        type: "push-started",
        keys: [key],
        bodies: { [key]: planA },
      }),
    }));
    // Another page, opened after this one closed.
    const reopened = await dexieSyncStorage(db).read();
    expect(reopened.sync.docs[key]).toEqual({
      rev: 0,
      dirty: false,
      inFlight: true,
      sent: [planA],
    });
    await storage.update((s) => ({
      ...s,
      sync: planSyncReducer(s.sync, { type: "push-accepted", key, rev: 1 }),
    }));
    expect(await db.syncDocs.get(key)).toEqual({
      key,
      rev: 1,
      dirty: false,
      inFlight: false,
    });
  });

  it("logs a sync row that doesn't read by its key: it may hold grades", async () => {
    const key = fourYearDocKey("fouryear_mine_01");
    await db.syncDocs.put({
      key,
      rev: "3",
      dirty: true,
      inFlight: false,
      sent: [aFourYear({ grades: { entry_cmsc131: "A-" } })],
    } as never);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await dexieSyncStorage(db).read();
      expect(warn.mock.calls).toEqual([
        ["Skipped an invalid syncDocs row", key],
      ]);
    } finally {
      warn.mockRestore();
    }
  });

  it("forgets the account on sign-out, and clears the device on remove", async () => {
    const storage = dexieSyncStorage(db);
    await storage.update((s) => ({
      ...s,
      userId: "tstudent",
      sync: {
        cursor: 2,
        docs: {
          [planDocKey(planA.id)]: { rev: 2, dirty: true, inFlight: false },
        },
      },
    }));
    await storage.clearSync();
    const kept = await storage.read();
    expect(kept.userId).toBeNull();
    expect(kept.sync).toEqual({ cursor: 0, docs: {} });
    expect(kept.tables.plans).toHaveLength(2);

    await db.settings.put({
      key: "ui",
      value: {
        ...DEFAULT_UI_PREFS,
        theme: "dark",
        sidebarWidth: 412,
        tab: "search",
        drill: { kind: "course", courseCode: "CMSC351" },
        lastTermId: planA.termId,
        activePlanByTerm: { [planA.termId]: planA.id },
      },
    });
    await db.fourYear.put(aFourYear());
    await db.settings.put({ key: "fourYear", value: { activeId: null } });
    // Chat's rules name the person's courses: they go on a shared computer.
    await db.settings.put({
      key: "prefs",
      value: { chatRules: { seen: ["CMSC351"] } },
    });
    // So does Generate's form: the next person's would open on their courses.
    await db.settings.put({ key: "generate", value: {} });
    await storage.clearAll();
    expect(await db.settings.get("prefs")).toBeUndefined();
    expect(await db.settings.get("generate")).toBeUndefined();
    expect(await db.plans.count()).toBe(0);
    expect(await db.blocks.count()).toBe(0);
    expect(await db.courseColors.count()).toBe(0);
    expect(await db.settings.get("travel")).toBeUndefined();
    expect(await db.fourYear.count()).toBe(0);
    expect(await db.settings.get("fourYear")).toBeUndefined();
    // How it looks stays; the course that was open is the last person's.
    expect(await db.settings.get("ui")).toEqual({
      key: "ui",
      value: { ...DEFAULT_UI_PREFS, theme: "dark", sidebarWidth: 412 },
    });
  });

  it("reads and writes four-year docs with the rest, skipping one that doesn't read", async () => {
    const mine = aFourYear({ id: "fouryear_mine_01", grades: {} });
    await db.fourYear.bulkPut([
      mine,
      // A row an older or broken build left: skipped, and logged by id.
      { ...aFourYear({ id: "fouryear_bad_001" }), entries: "nope" } as never,
    ]);
    const storage = dexieSyncStorage(db);
    expect((await storage.read()).tables.fourYear).toEqual([mine]);

    const theirs = aFourYear({ id: "fouryear_acct_01", name: "CS major" });
    await storage.update((s) => ({
      ...s,
      userId: "tstudent",
      sync: {
        cursor: 3,
        docs: {
          [fourYearDocKey(theirs.id)]: {
            rev: 3,
            dirty: false,
            inFlight: false,
          },
        },
      },
      tables: { ...s.tables, fourYear: [theirs] },
    }));
    expect(await db.fourYear.get(mine.id)).toBeUndefined();
    expect(await db.fourYear.get(theirs.id)).toEqual(theirs);
    // Plans weren't touched.
    expect(await db.plans.count()).toBe(2);
    expect((await storage.read()).sync.docs).toEqual({
      [fourYearDocKey(theirs.id)]: { rev: 3, dirty: false, inFlight: false },
    });
  });
});
