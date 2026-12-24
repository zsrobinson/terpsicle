import { describe, expect, it } from "vitest";
import {
  aBlock,
  aPlan,
  aPlanCourse,
  aPlanSyncDoc,
  aSavedCourse,
  aSettingsDoc,
  aSettingsSyncDoc,
} from "~/fixtures";
import { planCourseColors } from "../color";
import {
  DEFAULT_TRAVEL_SETTINGS,
  PlanSchema,
  type SettingsDoc,
  SettingsDocSchema,
  SyncDocSchema,
} from "../schema";
import { isUntouchedPlan } from "./app-made";
import {
  conflictCopyName,
  mergeSettings,
  nextOrder,
  plansAfterConflict,
  resolvePlanConflict,
  samePlanContent,
} from "./conflict";
import {
  applyDoc,
  changedDocKeys,
  docBody,
  docKeyOf,
  parseDocKey,
  planDocKey,
  SETTINGS_DOC_KEY,
  type SyncedTables,
  settingsDocOf,
  withPlan,
  withSettingsDoc,
} from "./docs";
import { sameJson } from "./equal";
import { firstSignInUnion } from "./first-sign-in";
import {
  baseRev,
  docsInFlight,
  docsToPush,
  hasUnsaved,
  INITIAL_PLAN_SYNC_STATE,
  MAX_SENT,
  type PlanSyncEvent,
  type PlanSyncState,
  planSyncReducer,
  sentByThisDevice,
  shouldApplyPulled,
} from "./state";

const SPRING = "202701";
const FALL = "202608";
const LATER = "2026-09-26T09:00:00.000Z";

const planA = aPlan({ id: "plan_a_0001", name: "Schedule A", order: 0 });
const planB = aPlan({
  id: "plan_b_0001",
  name: "Schedule B",
  order: 1,
  courses: [aPlanCourse(), aSavedCourse()],
});

function tables(overrides: Partial<SyncedTables> = {}): SyncedTables {
  return {
    plans: [planA, planB],
    blocks: [aBlock()],
    colors: { CMSC351: "blue" },
    travel: DEFAULT_TRAVEL_SETTINGS,
    mainPlans: {},
    fourYear: [],
    prefs: {},
    ...overrides,
  };
}

function ids(counter = { n: 0 }) {
  return () => `plan_new_${String(++counter.n).padStart(4, "0")}`;
}

describe("sameJson", () => {
  it("compares JSON structurally, in any key order", () => {
    expect(
      sameJson({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 }),
    ).toBe(true);
    expect(sameJson({ a: 1 }, { a: 2 })).toBe(false);
    expect(sameJson([1, 2], [2, 1])).toBe(false);
    expect(sameJson([1], { 0: 1 })).toBe(false);
    expect(sameJson(null, {})).toBe(false);
    expect(sameJson({ a: 1 }, { a: 1, b: 2 })).toBe(false);
  });

  it("treats a key set to undefined as missing", () => {
    expect(sameJson({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(sameJson(undefined, undefined)).toBe(true);
    expect(sameJson(undefined, null)).toBe(false);
  });
});

describe("sync doc schemas", () => {
  it("accept plan docs, tombstones and the settings doc", () => {
    expect(SyncDocSchema.safeParse(aPlanSyncDoc()).success).toBe(true);
    expect(
      SyncDocSchema.safeParse(aPlanSyncDoc({ id: "plan_gone_1", body: null }))
        .success,
    ).toBe(true);
    expect(SyncDocSchema.safeParse(aSettingsSyncDoc()).success).toBe(true);
  });

  it("reject a plan doc whose body has another id, and rev 0", () => {
    expect(
      SyncDocSchema.safeParse(aPlanSyncDoc({ id: "plan_other_1" })).success,
    ).toBe(false);
    expect(SyncDocSchema.safeParse(aPlanSyncDoc({ rev: 0 })).success).toBe(
      false,
    );
  });

  it("reject a settings doc with a block twice", () => {
    const doc = aSettingsSyncDoc({
      body: aSettingsDoc({ blocks: [aBlock(), aBlock()] }),
    });
    expect(SyncDocSchema.safeParse(doc).success).toBe(false);
  });
});

describe("doc keys", () => {
  it("round-trips plan and settings keys", () => {
    expect(planDocKey("plan_a_0001")).toBe("plan:plan_a_0001");
    expect(parseDocKey("plan:plan_a_0001")).toEqual({
      kind: "plan",
      id: "plan_a_0001",
    });
    expect(parseDocKey(SETTINGS_DOC_KEY)).toEqual({ kind: "settings" });
    expect(docKeyOf(aPlanSyncDoc())).toBe("plan:plan_fixture_a");
    expect(docKeyOf(aSettingsSyncDoc())).toBe(SETTINGS_DOC_KEY);
  });
});

describe("mapping tables and docs", () => {
  it("gathers blocks, colors, travel, main plans and prefs into the settings doc", () => {
    const t = tables({
      mainPlans: { [SPRING]: planA.id },
      prefs: { ai: { features: false } },
    });
    expect(settingsDocOf(t)).toEqual({
      blocks: [aBlock()],
      colors: { CMSC351: "blue" },
      travel: DEFAULT_TRAVEL_SETTINGS,
      mainPlans: { [SPRING]: planA.id },
      // The same map under its old name, for builds from before main plans.
      chatPlans: { [SPRING]: planA.id },
      prefs: { ai: { features: false } },
    });
  });

  it("reads a settings doc from a build before main plans", () => {
    const { mainPlans: _, ...old } = aSettingsDoc({
      mainPlans: { [SPRING]: planB.id },
    });
    const parsed = SettingsDocSchema.parse(old);
    expect(parsed.mainPlans).toEqual({ [SPRING]: planB.id });
    expect(withSettingsDoc(tables(), parsed).mainPlans).toEqual({
      [SPRING]: planB.id,
    });
    // A doc that has both reads `mainPlans`.
    expect(
      SettingsDocSchema.parse({ ...old, mainPlans: { [SPRING]: planA.id } })
        .mainPlans,
    ).toEqual({ [SPRING]: planA.id });
  });

  it("carries prefs this build doesn't know, both ways", () => {
    const prefs = {
      ai: { features: false },
      chatRules: { seen: ["CMSC351"] },
      later: { view: "week" },
    };
    const t = tables({ prefs });
    expect(settingsDocOf(t).prefs).toEqual(prefs);
    // What the server sends, read the way a pull reads it.
    const pulled = SettingsDocSchema.parse({
      ...settingsDocOf(tables()),
      prefs,
    });
    expect(withSettingsDoc(tables(), pulled).prefs).toEqual(prefs);
  });

  it("marks the settings doc edited when only the prefs change", () => {
    const t = tables();
    const next = { ...t, prefs: { ai: { features: false } } };
    expect(changedDocKeys(t, next)).toEqual([SETTINGS_DOC_KEY]);
    expect(changedDocKeys(t, { ...t, prefs: {} })).toEqual([]);
  });

  it("applies a settings doc, keeping unchanged tables as they were", () => {
    const t = tables();
    expect(withSettingsDoc(t, settingsDocOf(t))).toBe(t);
    const doc = { ...settingsDocOf(t), colors: { CMSC351: "green" as const } };
    const next = withSettingsDoc(t, doc);
    expect(next.colors).toEqual({ CMSC351: "green" });
    expect(next.blocks).toBe(t.blocks);
    expect(next.travel).toBe(t.travel);
    expect(next.plans).toBe(t.plans);
  });

  it("gives the body to push: the plan, null once deleted, or the settings", () => {
    const t = tables();
    expect(docBody(t, planDocKey(planA.id))).toBe(planA);
    expect(docBody(t, planDocKey("plan_gone_1"))).toBeNull();
    expect(docBody(t, SETTINGS_DOC_KEY)).toEqual(settingsDocOf(t));
  });

  it("replaces, adds and removes plans, keeping the array when nothing changes", () => {
    const plans = [planA, planB];
    const renamed = { ...planA, name: "Mine" };
    expect(withPlan(plans, planA.id, renamed)).toEqual([renamed, planB]);
    expect(withPlan(plans, planA.id, { ...planA })).toBe(plans);
    expect(withPlan(plans, "plan_c_0001", null)).toBe(plans);
    expect(withPlan(plans, planB.id, null)).toEqual([planA]);
    const planC = aPlan({ id: "plan_c_0001" });
    expect(withPlan(plans, planC.id, planC)).toEqual([planA, planB, planC]);
  });

  it("applies server docs as they are", () => {
    const t = tables();
    const renamed = { ...planA, name: "From my phone" };
    expect(applyDoc(t, aPlanSyncDoc({ body: renamed })).plans).toEqual([
      renamed,
      planB,
    ]);
    expect(
      applyDoc(t, aPlanSyncDoc({ id: planB.id, body: null })).plans,
    ).toEqual([planA]);
    expect(applyDoc(t, aPlanSyncDoc({ body: planA }))).toBe(t);
    const settings = aSettingsSyncDoc({
      body: aSettingsDoc({ blocks: [], mainPlans: { [SPRING]: planB.id } }),
    });
    const next = applyDoc(t, settings);
    expect(next.blocks).toEqual([]);
    expect(next.mainPlans).toEqual({ [SPRING]: planB.id });
    expect(next.plans).toBe(t.plans);
  });

  it("lists the docs an edit changed", () => {
    const t = tables();
    expect(changedDocKeys(t, t)).toEqual([]);
    // A new object with the same contents (an undo back to it) changes nothing.
    expect(changedDocKeys(t, { ...t, plans: [{ ...planA }, planB] })).toEqual(
      [],
    );
    const planC = aPlan({ id: "plan_c_0001" });
    expect(
      changedDocKeys(t, {
        ...t,
        plans: [{ ...planA, name: "Mine" }, planC],
      }),
    ).toEqual([
      planDocKey(planA.id),
      planDocKey(planC.id),
      planDocKey(planB.id),
    ]);
    expect(changedDocKeys(t, { ...t, blocks: [] })).toEqual([SETTINGS_DOC_KEY]);
    expect(changedDocKeys(t, { ...t, blocks: [aBlock()] })).toEqual([]);
    expect(
      changedDocKeys(t, { ...t, travel: { ...t.travel, accessible: true } }),
    ).toEqual([SETTINGS_DOC_KEY]);
  });
});

describe("conflictCopyName", () => {
  it("adds (copy), then counts up", () => {
    expect(conflictCopyName("Schedule A", [])).toBe("Schedule A (copy)");
    expect(conflictCopyName("Schedule A", ["Schedule A (copy)"])).toBe(
      "Schedule A (copy 2)",
    );
    expect(
      conflictCopyName("Schedule A", [
        "Schedule A (copy)",
        "Schedule A (copy 2)",
      ]),
    ).toBe("Schedule A (copy 3)");
  });

  it("counts on from the original name for a copy of a copy", () => {
    expect(conflictCopyName("Schedule A (copy)", ["Schedule A (copy)"])).toBe(
      "Schedule A (copy 2)",
    );
    expect(conflictCopyName("Schedule A (copy 2)", ["Schedule A (copy)"])).toBe(
      "Schedule A (copy 2)",
    );
  });

  it("fits the name limit", () => {
    const long = "x".repeat(60);
    const name = conflictCopyName(long, []);
    expect(name).toHaveLength(60);
    expect(name.endsWith(" (copy)")).toBe(true);
    expect(PlanSchema.shape.name.safeParse(name).success).toBe(true);
  });
});

describe("resolvePlanConflict", () => {
  const input = { plans: [planA, planB], copyId: "plan_copy_01", now: LATER };

  it("takes the server's version when both hold the same work", () => {
    const server = { ...planA, order: 5, updatedAt: LATER };
    expect(samePlanContent(planA, server)).toBe(true);
    expect(resolvePlanConflict({ ...input, local: planA, server })).toEqual({
      kind: "take-server",
      plan: server,
    });
  });

  it("counts the sections marked Registered as work", () => {
    const placed = { ...planA, courses: [aPlanCourse()] };
    const marked = { ...placed, registered: ["CMSC351-0101"] };
    expect(samePlanContent(placed, marked)).toBe(false);
    // None and an empty list are the same: older plans have no field.
    expect(samePlanContent(placed, { ...placed, registered: [] })).toBe(true);
  });

  it("counts a plan's own course hues as work", () => {
    const placed = { ...planA, courses: [aPlanCourse()] };
    const own = { ...placed, colors: { CMSC351: "amber" as const } };
    expect(samePlanContent(placed, own)).toBe(false);
    // None and an empty map are the same: older plans have no field.
    expect(samePlanContent(placed, { ...placed, colors: {} })).toBe(true);
  });

  it("keeps both when they differ: the server's stays, this device's becomes a copy", () => {
    const local = { ...planA, courses: [aPlanCourse()] };
    const server = { ...planA, name: "Schedule A", courses: [aSavedCourse()] };
    const result = resolvePlanConflict({ ...input, local, server });
    expect(result).toEqual({
      kind: "keep-both",
      plan: server,
      copy: {
        ...local,
        id: "plan_copy_01",
        name: "Schedule A (copy)",
        order: 2,
        createdAt: LATER,
        updatedAt: LATER,
      },
    });
    if (result.kind !== "keep-both") throw new Error("expected keep-both");
    expect(PlanSchema.safeParse(result.copy).success).toBe(true);
    expect(plansAfterConflict([planA, planB], planA.id, result)).toEqual([
      server,
      planB,
      result.copy,
    ]);
  });

  it("names the copy against the server's names, not this device's old one", () => {
    const local = { ...planA, name: "Mine", courses: [] };
    const server = { ...planA, name: "Schedule B (copy)" };
    const result = resolvePlanConflict({ ...input, local, server });
    expect(result.kind === "keep-both" && result.copy.name).toBe("Mine (copy)");
    const clash = resolvePlanConflict({
      ...input,
      local: { ...planA, name: "Schedule B", courses: [] },
      server: { ...planA, name: "Schedule C" },
    });
    expect(clash.kind === "keep-both" && clash.copy.name).toBe(
      "Schedule B (copy)",
    );
  });

  it("lets an edit win over a delete, either way", () => {
    expect(
      resolvePlanConflict({ ...input, local: null, server: planA }),
    ).toEqual({ kind: "take-server", plan: planA });
    expect(
      resolvePlanConflict({ ...input, local: planA, server: null }),
    ).toEqual({ kind: "keep-local", plan: planA });
    expect(
      resolvePlanConflict({ ...input, local: null, server: null }),
    ).toEqual({ kind: "take-server", plan: null });
  });

  it("keeps this device's version over one it sent itself, a delete too", () => {
    const local = { ...planA, name: "Now" };
    const ours = { ...input, server: planA, ours: true };
    expect(resolvePlanConflict({ ...ours, local })).toEqual({
      kind: "keep-local",
      plan: local,
    });
    expect(resolvePlanConflict({ ...ours, local: null })).toEqual({
      kind: "keep-local",
      plan: null,
    });
    // Nothing left to say: it's saved as it is here.
    expect(resolvePlanConflict({ ...ours, local: planA })).toEqual({
      kind: "take-server",
      plan: planA,
    });
  });

  it("updates the plans for each outcome", () => {
    const plans = [planA, planB];
    expect(
      plansAfterConflict(plans, planA.id, { kind: "take-server", plan: null }),
    ).toEqual([planB]);
    expect(
      plansAfterConflict(plans, planA.id, { kind: "keep-local", plan: planA }),
    ).toBe(plans);
  });

  it("puts the copy after the term's last tab", () => {
    expect(nextOrder([])).toBe(0);
    expect(nextOrder([{ order: 0 }, { order: 3 }])).toBe(4);
    expect(nextOrder([{ order: 1.5 }])).toBe(2);
  });
});

describe("mergeSettings", () => {
  const lunch = aBlock({ id: "block_lunch_1", label: "Lunch" });
  const work = aBlock({
    id: "block_work_01",
    label: "Work",
    start: 900,
    end: 1020,
  });
  const gym = aBlock({
    id: "block_gym_001",
    label: "Gym",
    start: 420,
    end: 480,
  });
  const base = aSettingsDoc({
    blocks: [lunch, work],
    colors: { CMSC351: "blue", MATH240: "green" },
    mainPlans: { [SPRING]: planA.id },
  });
  const edit = (doc: SettingsDoc, patch: Partial<SettingsDoc>) => ({
    ...doc,
    ...patch,
  });

  it("keeps what each side changed when they changed different things", () => {
    const local = edit(base, {
      blocks: [{ ...lunch, label: "Long lunch" }, work],
    });
    const server = edit(base, {
      travel: { ...DEFAULT_TRAVEL_SETTINGS, pace: "slower" },
      colors: { ...base.colors, MATH240: "pink" },
    });
    expect(mergeSettings({ base, local, server })).toEqual({
      ...server,
      blocks: [{ ...lunch, label: "Long lunch" }, work],
    });
  });

  it("keeps this device's value for a key both changed", () => {
    const local = edit(base, { colors: { ...base.colors, CMSC351: "teal" } });
    const server = edit(base, { colors: { ...base.colors, CMSC351: "pink" } });
    expect(mergeSettings({ base, local, server }).colors.CMSC351).toBe("teal");
  });

  it("keeps additions from both sides", () => {
    const local = edit(base, { blocks: [lunch, work, gym] });
    const run = aBlock({ id: "block_run_001", label: "Run" });
    const server = edit(base, { blocks: [run, lunch, work] });
    expect(mergeSettings({ base, local, server }).blocks).toEqual([
      run,
      lunch,
      work,
      gym,
    ]);
  });

  it("applies a delete from either side unless the other side edited it", () => {
    const deletedHere = edit(base, { blocks: [work] });
    expect(
      mergeSettings({ base, local: deletedHere, server: base }).blocks,
    ).toEqual([work]);
    const deletedThere = edit(base, { blocks: [lunch] });
    expect(
      mergeSettings({ base, local: base, server: deletedThere }).blocks,
    ).toEqual([lunch]);
    const editedThere = edit(base, {
      blocks: [{ ...lunch, start: 690 }, work],
    });
    expect(
      mergeSettings({ base, local: deletedHere, server: editedThere }).blocks,
    ).toEqual([{ ...lunch, start: 690 }, work]);
    const editedHere = edit(base, { blocks: [{ ...lunch, start: 690 }, work] });
    expect(
      mergeSettings({ base, local: editedHere, server: deletedHere }).blocks,
    ).toEqual([work, { ...lunch, start: 690 }]);
  });

  it("with no base, takes the server's value for shared keys and keeps the rest", () => {
    const local = aSettingsDoc({
      blocks: [{ ...lunch, label: "Mine" }, gym],
      colors: { CMSC351: "teal", ENGL101: "pink" },
      travel: { ...DEFAULT_TRAVEL_SETTINGS, accessible: true },
      mainPlans: { [SPRING]: planB.id, [FALL]: planA.id },
      prefs: { ai: { features: false }, chatRules: { seen: ["CMSC351"] } },
    });
    const server = edit(base, { prefs: { ai: { features: true } } });
    expect(mergeSettings({ base: null, local, server })).toEqual({
      blocks: [lunch, work, gym],
      colors: { CMSC351: "blue", MATH240: "green", ENGL101: "pink" },
      travel: DEFAULT_TRAVEL_SETTINGS,
      mainPlans: { [SPRING]: planA.id, [FALL]: planA.id },
      chatPlans: { [SPRING]: planA.id, [FALL]: planA.id },
      prefs: { ai: { features: true }, chatRules: { seen: ["CMSC351"] } },
    });
  });

  it("settles each product's prefs as one key", () => {
    const withPrefs = edit(base, {
      prefs: { ai: { features: true }, later: { view: "day" } },
    });
    // AI turned off here, while another device changed a pref this build
    // doesn't know: both changes stay.
    const local = edit(withPrefs, {
      prefs: { ai: { features: false }, later: { view: "day" } },
    });
    const server = edit(withPrefs, {
      prefs: { ai: { features: true }, later: { view: "week" } },
    });
    expect(mergeSettings({ base: withPrefs, local, server }).prefs).toEqual({
      ai: { features: false },
      later: { view: "week" },
    });
    // Only the server changed them: its prefs, whole.
    expect(
      mergeSettings({ base: withPrefs, local: withPrefs, server }).prefs,
    ).toEqual(server.prefs);
  });
});

describe("isUntouchedPlan", () => {
  it("is a default name with no courses", () => {
    expect(isUntouchedPlan(aPlan({ name: "Schedule A", courses: [] }))).toBe(
      true,
    );
    expect(isUntouchedPlan(aPlan({ name: "Schedule AB", courses: [] }))).toBe(
      true,
    );
    expect(isUntouchedPlan(aPlan({ name: "Schedule A" }))).toBe(false);
    expect(isUntouchedPlan(aPlan({ name: "Fall ideas", courses: [] }))).toBe(
      false,
    );
    expect(
      isUntouchedPlan(aPlan({ name: "Schedule A", courses: [aSavedCourse()] })),
    ).toBe(false);
  });
});

describe("firstSignInUnion", () => {
  const base = { cursor: 7, now: LATER };

  it("uploads everything to an empty account", () => {
    const local = tables();
    const result = firstSignInUnion({
      ...base,
      local,
      server: [],
      newId: ids(),
    });
    expect(result.tables.plans).toEqual([planA, planB]);
    expect(result.tables.blocks).toBe(local.blocks);
    expect(result.uploaded).toEqual([planA.id, planB.id]);
    expect(result.renamed).toEqual([]);
    expect(result.sync).toEqual({
      cursor: 7,
      docs: {
        [planDocKey(planA.id)]: { rev: 0, dirty: true, inFlight: false },
        [planDocKey(planB.id)]: { rev: 0, dirty: true, inFlight: false },
        [SETTINGS_DOC_KEY]: { rev: 0, dirty: true, inFlight: false },
      },
    });
  });

  it("keeps the account's plans and adds this device's after them, renaming a clash", () => {
    const mine = aPlan({
      id: "plan_mine_01",
      name: "Schedule B",
      order: 0,
      courses: [aSavedCourse("ENGL101")],
    });
    const theirs = aPlanSyncDoc({
      rev: 3,
      body: aPlan({ id: "plan_acct_01", name: "Schedule B", order: 0 }),
    });
    const result = firstSignInUnion({
      ...base,
      local: tables({ plans: [mine] }),
      server: [theirs],
      newId: ids(),
    });
    expect(result.tables.plans).toEqual([
      theirs.body,
      { ...mine, name: "Schedule B (copy)", order: 1, updatedAt: LATER },
    ]);
    expect(result.renamed).toEqual([
      { id: mine.id, from: "Schedule B", to: "Schedule B (copy)" },
    ]);
    expect(result.sync.docs[planDocKey("plan_acct_01")]).toEqual({
      rev: 3,
      dirty: false,
      inFlight: false,
    });
    expect(result.sync.docs[planDocKey(mine.id)]?.dirty).toBe(true);
  });

  it("never renames onto a name this device already uses", () => {
    const a = aPlan({ id: "plan_mine_01", name: "Schedule B", order: 0 });
    const b = aPlan({
      id: "plan_mine_02",
      name: "Schedule B (copy)",
      order: 1,
    });
    const result = firstSignInUnion({
      ...base,
      local: tables({ plans: [a, b] }),
      server: [
        aPlanSyncDoc({
          body: aPlan({ id: "plan_acct_01", name: "Schedule B" }),
        }),
      ],
      newId: ids(),
    });
    expect(result.tables.plans.map((p) => p.name)).toEqual([
      "Schedule B",
      "Schedule B (copy 2)",
      "Schedule B (copy)",
    ]);
  });

  it("keeps this device's tab order in a term the account doesn't have", () => {
    const fall = aPlan({ id: "plan_fall_01", termId: FALL, order: 3 });
    const result = firstSignInUnion({
      ...base,
      local: tables({ plans: [fall] }),
      server: [aPlanSyncDoc()],
      newId: ids(),
    });
    expect(result.tables.plans).toContainEqual(fall);
  });

  it("leaves out an untouched auto-made plan only where the account has plans", () => {
    const empty = aPlan({
      id: "plan_auto_01",
      name: "Schedule A",
      courses: [],
    });
    const emptyFall = { ...empty, id: "plan_auto_02", termId: FALL };
    const result = firstSignInUnion({
      ...base,
      local: tables({
        plans: [empty, emptyFall],
        mainPlans: { [SPRING]: empty.id, [FALL]: emptyFall.id },
      }),
      server: [aPlanSyncDoc()],
      newId: ids(),
    });
    expect(result.skipped).toEqual([empty.id]);
    expect(result.uploaded).toEqual([emptyFall.id]);
    expect(result.tables.plans.map((p) => p.id)).toEqual([
      emptyFall.id,
      "plan_fixture_a",
    ]);
    expect(result.tables.mainPlans).toEqual({ [FALL]: emptyFall.id });
  });

  it("keeps an empty schedule the person added after the app's own", () => {
    const own = aPlan({ id: "plan_auto_01", name: "Schedule A", courses: [] });
    const added = {
      ...own,
      id: "plan_added_01",
      name: "Schedule B",
      order: 1,
      createdAt: "2026-10-02T15:00:00.000Z",
    };
    const result = firstSignInUnion({
      ...base,
      local: tables({
        plans: [added, own],
        mainPlans: { [SPRING]: added.id },
      }),
      server: [aPlanSyncDoc()],
      newId: ids(),
    });
    expect(result.skipped).toEqual([own.id]);
    expect(result.uploaded).toEqual([added.id]);
    expect(result.tables.mainPlans).toEqual({ [SPRING]: added.id });
  });

  it("skips a plan the account already has as it is", () => {
    const doc = aPlanSyncDoc({ rev: 4, body: { ...planA, order: 9 } });
    const result = firstSignInUnion({
      ...base,
      local: tables({ plans: [planA] }),
      server: [doc],
      newId: ids(),
    });
    expect(result.tables.plans).toEqual([doc.body]);
    expect(result.uploaded).toEqual([]);
    expect(result.sync.docs[planDocKey(planA.id)]?.dirty).toBe(false);
  });

  it("keeps both when the account has this plan but different", () => {
    const edited = { ...planA, courses: [aSavedCourse("ENGL101")] };
    const doc = aPlanSyncDoc({ rev: 4, body: planA });
    const result = firstSignInUnion({
      ...base,
      local: tables({ plans: [edited] }),
      server: [doc],
      newId: ids(),
    });
    const copy = {
      ...edited,
      id: "plan_new_0001",
      name: "Schedule A (copy)",
      order: 1,
      createdAt: LATER,
      updatedAt: LATER,
    };
    expect(result.tables.plans).toEqual([planA, copy]);
    expect(result.copies).toEqual([{ id: copy.id, of: planA.id }]);
    expect(result.sync.docs[planDocKey(copy.id)]).toEqual({
      rev: 0,
      dirty: true,
      inFlight: false,
    });
  });

  it("brings back a plan the account deleted, based on the tombstone's rev", () => {
    const result = firstSignInUnion({
      ...base,
      local: tables({ plans: [planB] }),
      server: [aPlanSyncDoc({ id: planB.id, rev: 5, body: null })],
      newId: ids(),
    });
    expect(result.tables.plans).toEqual([planB]);
    expect(result.sync.docs[planDocKey(planB.id)]).toEqual({
      rev: 5,
      dirty: true,
      inFlight: false,
    });
  });

  it("merges the settings doc and marks it dirty only if it gained something", () => {
    const server = aSettingsSyncDoc({ rev: 2 });
    const same = firstSignInUnion({
      ...base,
      local: tables({ plans: [] }),
      server: [server],
      newId: ids(),
    });
    expect(same.sync.docs[SETTINGS_DOC_KEY]).toEqual({
      rev: 2,
      dirty: false,
      inFlight: false,
    });
    const gym = aBlock({ id: "block_gym_001", label: "Gym" });
    const more = firstSignInUnion({
      ...base,
      local: tables({
        plans: [],
        blocks: [aBlock(), gym],
        colors: { CMSC351: "pink" },
      }),
      server: [server],
      newId: ids(),
    });
    expect(more.tables.blocks).toEqual([aBlock(), gym]);
    expect(more.tables.colors).toEqual({ CMSC351: "blue" });
    expect(more.sync.docs[SETTINGS_DOC_KEY]?.dirty).toBe(true);
  });

  // The account's colors win the merge, so a schedule from this device would
  // repaint in them: CMSC351 turned the account's violet beside MATH240's
  // (review round 14). Every schedule it brings keeps the hues it had here.
  it("keeps every hue this device painted its schedules in, whatever the account's colors", () => {
    const placed = (courseCode: string) => aPlanCourse({ courseCode });
    const heavy = aPlan({
      id: "plan_heavy_01",
      name: "Engineering heavy option",
      courses: [placed("CMSC351"), placed("MATH240"), placed("STAT400")],
      colors: { STAT400: "pink" },
    });
    const edited = {
      ...planA,
      courses: [placed("CMSC351"), placed("HIST200")],
    };
    const local = tables({
      plans: [heavy, edited],
      colors: { CMSC351: "green", MATH240: "violet", HIST200: "orange" },
    });
    const account = aSettingsSyncDoc({
      body: aSettingsDoc({
        colors: { CMSC351: "violet", MATH240: "violet", HIST200: "pink" },
      }),
    });
    const result = firstSignInUnion({
      ...base,
      local,
      server: [
        account,
        aPlanSyncDoc({
          body: aPlan({ id: "plan_acct_01", name: "Engineering heavy option" }),
        }),
        aPlanSyncDoc({ body: planA }),
      ],
      newId: ids(),
    });
    expect(result.tables.colors.CMSC351).toBe("violet");
    const painted = (id: string) => {
      const plan = result.tables.plans.find((p) => p.id === id);
      if (!plan) throw new Error(`no plan ${id}`);
      return planCourseColors(plan, result.tables.colors);
    };
    const here = (plan: typeof heavy) => planCourseColors(plan, local.colors);
    // Uploaded, renamed for a clash, as it looked here.
    expect(painted(heavy.id)).toMatchObject({
      CMSC351: here(heavy).CMSC351,
      MATH240: here(heavy).MATH240,
      STAT400: "pink",
    });
    // The copy of a schedule the account holds differently, the same.
    const [copy] = result.copies;
    expect(copy).toBeDefined();
    expect(painted(copy?.id ?? "")).toMatchObject({
      CMSC351: "green",
      HIST200: "orange",
    });
    // The account's own schedule keeps the account's colors.
    expect(painted(planA.id).CMSC351).toBe("violet");
  });
});

describe("planSyncReducer", () => {
  const a = planDocKey(planA.id);
  const b = planDocKey(planB.id);
  const run = (events: PlanSyncEvent[], state = INITIAL_PLAN_SYNC_STATE) =>
    events.reduce(planSyncReducer, state);

  it("marks edits dirty, then in flight, then saved", () => {
    let s = run([{ type: "edited", keys: [a, b] }]);
    expect(docsToPush(s)).toEqual([a, b]);
    expect(hasUnsaved(s)).toBe(true);
    s = run([{ type: "push-started", keys: [a, b] }], s);
    expect(docsToPush(s)).toEqual([]);
    expect(docsInFlight(s)).toEqual([a, b]);
    s = run(
      [
        { type: "push-accepted", key: a, rev: 8 },
        { type: "push-accepted", key: b, rev: 9 },
      ],
      s,
    );
    expect(s.docs[a]).toEqual({ rev: 8, dirty: false, inFlight: false });
    expect(baseRev(s, a)).toBe(8);
    expect(baseRev(s, planDocKey("plan_new_0001"))).toBe(0);
    expect(hasUnsaved(s)).toBe(false);
  });

  it("keeps an edit made while a push is out", () => {
    const s = run([
      { type: "edited", keys: [a] },
      { type: "push-started", keys: [a] },
      { type: "edited", keys: [a] },
      { type: "push-accepted", key: a, rev: 3 },
    ]);
    expect(s.docs[a]).toEqual({ rev: 3, dirty: true, inFlight: false });
    expect(docsToPush(s)).toEqual([a]);
  });

  it("only starts pushes for dirty docs that aren't already out", () => {
    const s = run([
      { type: "edited", keys: [a] },
      { type: "push-started", keys: [a] },
    ]);
    expect(run([{ type: "push-started", keys: [a, b] }], s)).toBe(s);
  });

  it("makes a failed push dirty again", () => {
    const s = run([
      { type: "edited", keys: [a] },
      { type: "push-started", keys: [a] },
      { type: "push-failed", keys: [a, b] },
    ]);
    expect(s.docs[a]).toEqual({ rev: 0, dirty: true, inFlight: false });
    expect(s.docs[b]).toBeUndefined();
  });

  it("remembers each body sent until the server answers", () => {
    const send = (body: unknown): PlanSyncEvent[] => [
      { type: "edited", keys: [a] },
      { type: "push-started", keys: [a], bodies: { [a]: body } },
      { type: "push-failed", keys: [a] },
    ];
    const s = run([...send(planA), ...send({ ...planA }), ...send(planB)]);
    expect(s.docs[a]?.sent).toEqual([planA, planB]);
    expect(sentByThisDevice(s, a, { ...planA })).toBe(true);
    expect(sentByThisDevice(s, a, { ...planA, order: 7 })).toBe(false);
    expect(sentByThisDevice(s, b, planA)).toBe(false);
    // A delete isn't one: a tombstone never makes a copy.
    expect(run(send(null)).docs[a]?.sent).toBeUndefined();

    const answers: PlanSyncEvent[] = [
      { type: "push-accepted", key: a, rev: 3 },
      { type: "push-refused", key: a },
      { type: "push-conflict", key: a, rev: 3, pushAgain: true },
    ];
    for (const answer of answers)
      expect(sentByThisDevice(run([answer], s), a, planA)).toBe(false);

    const many = Array.from({ length: MAX_SENT + 3 }, (_, i) => ({
      ...planA,
      order: i,
    }));
    const full = run(many.flatMap(send));
    expect(full.docs[a]?.sent).toEqual([many[0], ...many.slice(4)]);
  });

  it("moves a conflicted doc onto the server's rev, and queues the copy", () => {
    const s = run([
      { type: "edited", keys: [a] },
      { type: "push-started", keys: [a] },
      { type: "push-conflict", key: a, rev: 12, pushAgain: false, copy: b },
    ]);
    expect(s.docs[a]).toEqual({ rev: 12, dirty: false, inFlight: false });
    expect(s.docs[b]).toEqual({ rev: 0, dirty: true, inFlight: false });
    const again = run(
      [{ type: "push-conflict", key: a, rev: 13, pushAgain: true }],
      s,
    );
    expect(again.docs[a]).toEqual({ rev: 13, dirty: true, inFlight: false });
  });

  it("applies pulled docs only where nothing is unsaved, and moves the cursor", () => {
    let s: PlanSyncState = run([
      { type: "pulled", docs: [{ key: a, rev: 4 }], cursor: 4 },
      { type: "edited", keys: [b] },
    ]);
    expect(shouldApplyPulled(s, a, 4)).toBe(false);
    expect(shouldApplyPulled(s, a, 5)).toBe(true);
    expect(shouldApplyPulled(s, b, 9)).toBe(false);
    expect(shouldApplyPulled(s, SETTINGS_DOC_KEY, 1)).toBe(true);
    s = run(
      [
        {
          type: "pulled",
          docs: [
            { key: a, rev: 6 },
            { key: b, rev: 9 },
          ],
          cursor: 9,
        },
      ],
      s,
    );
    expect(s.cursor).toBe(9);
    expect(s.docs[a]).toEqual({ rev: 6, dirty: false, inFlight: false });
    expect(s.docs[b]).toEqual({ rev: 0, dirty: true, inFlight: false });
    expect(run([{ type: "pulled", docs: [], cursor: 3 }], s)).toBe(s);
  });

  it("returns the same state for events that change nothing", () => {
    const s = run([{ type: "edited", keys: [a] }]);
    expect(run([{ type: "edited", keys: [a] }], s)).toBe(s);
    expect(run([{ type: "push-failed", keys: [a] }], s)).toBe(s);
  });
});

// Plan.colors (review round 12): optional and additive. A row saved before
// it parses with none, a build that doesn't know it reads a new row without
// rejecting it, and a plan's own hues ride its doc from one device to
// another unchanged, painting the same there.
describe("a plan's own course hues", () => {
  const own = aPlan({
    id: "plan_hues_01",
    courses: [aPlanCourse({ courseCode: "CMSC351" })],
    colors: { CMSC351: "amber" },
  });

  it("is optional: an old row parses with none, and a new one keeps them", () => {
    const { colors: _, ...old } = own;
    const parsed = PlanSchema.parse(JSON.parse(JSON.stringify(old)));
    expect("colors" in parsed).toBe(false);
    expect(PlanSchema.parse(JSON.parse(JSON.stringify(own))).colors).toEqual({
      CMSC351: "amber",
    });
  });

  it("is ignored, not refused, by a build that doesn't know it", () => {
    // A build from before the field: the same schema without it. zod's
    // objects strip a key they don't know, so the row still loads.
    const before = PlanSchema.omit({ colors: true });
    const parsed = before.safeParse(JSON.parse(JSON.stringify(own)));
    expect(parsed.success).toBe(true);
    expect(parsed.data && "colors" in parsed.data).toBe(false);
  });

  it("goes out in its plan's push and comes back from a pull as it was", () => {
    const before = tables({ colors: { CMSC351: "blue" } });
    const after = { ...before, plans: [...before.plans, own] };
    expect(changedDocKeys(before, after)).toEqual([planDocKey(own.id)]);
    // Over the wire, as the push and pull carry it.
    const body = docBody(after, planDocKey(own.id));
    const doc = SyncDocSchema.parse(
      JSON.parse(
        JSON.stringify({
          kind: "plan",
          id: own.id,
          rev: 7,
          updatedAt: LATER,
          body,
        }),
      ),
    );
    if (doc.kind !== "plan") throw new Error("not a plan doc");
    const other = applyDoc(tables({ colors: { CMSC351: "blue" } }), doc);
    const arrived = other.plans.find((p) => p.id === own.id);
    expect(arrived).toEqual(own);
    expect(planCourseColors(arrived ?? own, other.colors).CMSC351).toBe(
      "amber",
    );
    // Changing only the hue makes its plan dirty, and nothing else.
    const recolored = {
      ...after,
      plans: after.plans.map((p) =>
        p.id === own.id ? { ...p, colors: { CMSC351: "pink" as const } } : p,
      ),
    };
    expect(changedDocKeys(after, recolored)).toEqual([planDocKey(own.id)]);
  });
});
