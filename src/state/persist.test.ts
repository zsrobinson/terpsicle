import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aBlock, aPlan, aPlanCourse, archivedFixtureTermId } from "~/fixtures";
import { diffById, TerpsicleDb } from "./db";
import { EMPTY_DRAFT, useGenerateDrafts } from "./generate-drafts";
import {
  followSaved,
  hydrate,
  type Persistence,
  type SavedChange,
  startPersisting,
} from "./persist";
import { resetStores } from "./testing";
import { useUi } from "./ui-store";
import { useWorkspace } from "./workspace-store";

const SPRING = "202701";
const NOW = "2026-09-25T12:00:00.000Z";

let db: TerpsicleDb;
let persistence: Persistence;
let dbCount = 0;

async function reload(): Promise<void> {
  await persistence.flushed();
  persistence.stop();
  resetStores();
  await hydrate(db);
  persistence = startPersisting(db);
}

describe("persistence", () => {
  beforeEach(async () => {
    db = new TerpsicleDb(`test-${++dbCount}`);
    resetStores();
    await hydrate(db);
    persistence = startPersisting(db);
  });

  afterEach(async () => {
    await persistence.flushed();
    persistence.stop();
    db.close();
  });

  it("declares DATA.md §5's tables and keys", () => {
    expect(
      Object.fromEntries(
        db.tables.map((t) => [
          t.name,
          [t.schema.primKey.src, ...t.schema.indexes.map((i) => i.src)],
        ]),
      ),
    ).toEqual({
      plans: ["id", "termId"],
      blocks: ["id", "termId"],
      courseColors: ["courseCode"],
      settings: ["key"],
      syncDocs: ["key"],
      fourYear: ["id"],
    });
  });

  it("loads without the last visit's change notice, so coming back doesn't toast it again", async () => {
    useWorkspace
      .getState()
      .dispatch(
        { type: "plan/create", id: "planAAAA", termId: SPRING, now: NOW },
        "Created an empty schedule",
      );
    expect(useWorkspace.getState().notice).not.toBeNull();
    await persistence.flushed();
    // The scheduler mounts again in the same page: its stores are as it left them.
    await hydrate(db);
    expect(useWorkspace.getState().notice).toBeNull();
  });

  it("keeps the same objects when what's saved is what's here, so coming back draws nothing again", async () => {
    const { dispatch } = useWorkspace.getState();
    const create = (id: string) =>
      dispatch(
        { type: "plan/create", id, termId: SPRING, now: NOW },
        "Created an empty schedule",
      );
    create("planAAAA");
    create("planBBBB");
    await persistence.flushed();
    const before = useWorkspace.getState();
    await hydrate(db);
    const after = useWorkspace.getState();
    expect(after.plans).toBe(before.plans);
    expect(after.activePlanByTerm).toBe(before.activePlanByTerm);

    // Another tab renamed one: that one is new, the other is still itself.
    const renamed = before.plans.find((p) => p.id === "planBBBB");
    if (!renamed) throw new Error("planBBBB wasn't created");
    await db.plans.put({ ...renamed, name: "Backup" });
    await hydrate(db);
    const { plans } = useWorkspace.getState();
    expect(plans.find((p) => p.id === "planBBBB")?.name).toBe("Backup");
    expect(plans.find((p) => p.id === "planAAAA")).toBe(
      before.plans.find((p) => p.id === "planAAAA"),
    );
  });

  it("starts with defaults when nothing is saved", () => {
    expect(useWorkspace.getState()).toMatchObject({
      hydrated: true,
      plans: [],
      travel: { pace: "typical", accessible: false, extraMinutes: 0 },
    });
    expect(useUi.getState()).toMatchObject({
      lastTab: "courses",
      sidebarOpen: true,
      theme: "system",
    });
  });

  it("round-trips plans, blocks, colors, travel, main plans and UI prefs", async () => {
    const w = useWorkspace.getState();
    w.dispatch(
      { type: "plan/create", id: "planAAAA", termId: SPRING, now: NOW },
      "Created",
    );
    w.dispatch(
      { type: "plan/create", id: "planBBBB", termId: SPRING, now: NOW },
      "Created",
    );
    w.commit("Added a block", (s) => ({
      ...s,
      blocks: [aBlock({ termId: SPRING })],
      colors: { CMSC351: "violet" },
    }));
    w.setTravel({ pace: "faster", accessible: true });
    w.dispatch({ type: "plan/make-main", planId: "planBBBB" }, "Made main");
    w.activatePlan(SPRING, "planAAAA");
    const ui = useUi.getState();
    // The shell saves the view on screen (src/features/schedule/schedule-nav.ts).
    useUi.setState({
      lastTab: "problems",
      lastDrill: { kind: "course", courseCode: "CMSC351", tab: "grades" },
    });
    ui.setTheme("dark");
    ui.setLastTermId(SPRING);

    const before = {
      plans: useWorkspace.getState().plans,
      blocks: useWorkspace.getState().blocks,
      colors: useWorkspace.getState().colors,
    };
    await reload();

    const after = useWorkspace.getState();
    expect(after.plans).toEqual(before.plans);
    expect(after.blocks).toEqual(before.blocks);
    expect(after.colors).toEqual(before.colors);
    expect(after.travel).toEqual({
      pace: "faster",
      accessible: true,
      extraMinutes: 0,
    });
    expect(after.mainPlans).toEqual({ [SPRING]: "planBBBB" });
    expect(after.activePlanByTerm).toEqual({ [SPRING]: "planAAAA" });
    // Undo history is per visit.
    expect(after.past).toEqual([]);
    expect(useUi.getState()).toMatchObject({
      lastTab: "problems",
      theme: "dark",
      lastTermId: SPRING,
      lastDrill: { kind: "course", courseCode: "CMSC351", tab: "grades" },
    });
  });

  it("opens on the default term again once the saved one is behind us", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(2026, 11, 20, 12));
      useUi.getState().setLastTermId("202608");
      const open = {
        kind: "course",
        courseCode: "HIST201",
      } as const;
      useUi.setState({ lastDrill: open });
      await reload();
      expect(useUi.getState()).toMatchObject({
        lastTermId: "202608",
        lastDrill: open,
      });
      vi.setSystemTime(new Date(2027, 0, 27, 12));
      // Picked in this page, it stays when Schedule opens again.
      await hydrate(db);
      expect(useUi.getState().lastTermId).toBe("202608");
      await reload();
      // The course open over it closes too: Spring may not offer it.
      expect(useUi.getState()).toMatchObject({
        lastTermId: null,
        lastDrill: null,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("writes deletes, and undo writes the plan back", async () => {
    const w = useWorkspace.getState();
    w.dispatch(
      { type: "plan/create", id: "planAAAA", termId: SPRING, now: NOW },
      "Created",
    );
    w.dispatch(
      { type: "plan/create", id: "planBBBB", termId: SPRING, now: NOW },
      "Created",
    );
    w.dispatch(
      {
        type: "plan/delete",
        planId: "planBBBB",
        replacementId: "unusedID",
        now: NOW,
      },
      "Deleted Schedule B",
    );
    await persistence.flushed();
    expect(await db.plans.count()).toBe(1);
    useWorkspace.getState().undo();
    await persistence.flushed();
    expect((await db.plans.toArray()).map((p) => p.id).sort()).toEqual([
      "planAAAA",
      "planBBBB",
    ]);
  });

  it("skips an invalid row instead of failing the load", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    useWorkspace
      .getState()
      .dispatch(
        { type: "plan/create", id: "planAAAA", termId: SPRING, now: NOW },
        "Created",
      );
    await persistence.flushed();
    await db.plans.put({
      id: "broken!!",
      termId: "nope",
    } as never);
    await reload();
    expect(useWorkspace.getState().plans.map((p) => p.id)).toEqual([
      "planAAAA",
    ]);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("stores the colors round 9 painted saved courses with, once", async () => {
    // Saved before review r10: cyan and teal paint as blue, beside a blue.
    await db.plans.put(
      aPlan({
        termId: SPRING,
        courses: ["CMSC330", "ECON200", "HIST200"].map((courseCode) =>
          aPlanCourse({ courseCode }),
        ),
      }),
    );
    await db.courseColors.bulkPut([
      { courseCode: "CMSC330", color: "cyan" },
      { courseCode: "ECON200", color: "blue" },
      { courseCode: "HIST200", color: "teal" },
    ]);
    await reload();
    const frozen = { CMSC330: "violet", ECON200: "blue", HIST200: "green" };
    expect(useWorkspace.getState().colors).toEqual(frozen);
    expect(
      Object.fromEntries(
        (await db.courseColors.toArray()).map((r) => [r.courseCode, r.color]),
      ),
    ).toEqual(frozen);
    // Done: a retired id stored later isn't moved again.
    await db.courseColors.put({ courseCode: "CMSC330", color: "cyan" });
    await reload();
    expect(useWorkspace.getState().colors.CMSC330).toBe("cyan");
  });

  it("remembers Generate's inputs per term", async () => {
    const draft = {
      items: [
        { kind: "course" as const, courseCode: "CMSC351", required: true },
      ],
      mustHaves: { ...EMPTY_DRAFT.mustHaves, earliestStart: 600 },
      rankBy: { preset: "later-starts" as const },
    };
    useGenerateDrafts.getState().setDraft(SPRING, draft);
    await reload();
    expect(useGenerateDrafts.getState().drafts).toEqual({ [SPRING]: draft });
  });

  it("keeps a drill-in made between loading and saving", async () => {
    // A deep link's effect can run before persistence starts.
    await persistence.flushed();
    persistence.stop();
    resetStores();
    await hydrate(db);
    useUi.setState({ lastDrill: { kind: "course", courseCode: "CMSC351" } });
    persistence = startPersisting(db);
    await reload();
    expect(useUi.getState().lastDrill).toEqual({
      kind: "course",
      courseCode: "CMSC351",
    });
  });

  describe("changes made while plan sync isn't running", () => {
    const flags = async () =>
      Object.fromEntries(
        (await db.syncDocs.toArray()).map((d) => [
          d.key,
          { rev: d.rev, dirty: d.dirty },
        ]),
      );

    beforeEach(async () => {
      const plan = aPlan({ id: "plan_saved_1", termId: SPRING });
      useWorkspace.setState({ plans: [plan], hydrated: true });
      await persistence.flushed();
      await db.settings.put({
        key: "sync",
        value: { userId: "tstudent", cursor: 7 },
      });
      await db.syncDocs.put({
        key: "plan:plan_saved_1",
        rev: 7,
        dirty: false,
        inFlight: false,
      });
    });

    it("marks an edited, a new and a deleted schedule, and the settings, unsaved", async () => {
      const { commit } = useWorkspace.getState();
      commit("Renamed", (w) => ({
        ...w,
        plans: w.plans.map((p) => ({ ...p, name: "Offline" })),
      }));
      commit("Added", (w) => ({
        ...w,
        plans: [
          ...w.plans,
          aPlan({ id: "plan_new_001", courses: [aPlanCourse()] }),
        ],
      }));
      commit("Block", (w) => ({ ...w, blocks: [aBlock()] }));
      await persistence.flushed();
      expect(await flags()).toEqual({
        "plan:plan_saved_1": { rev: 7, dirty: true },
        "plan:plan_new_001": { rev: 0, dirty: true },
        settings: { rev: 0, dirty: true },
      });
    });

    it("marks an empty schedule the person added, not one the app made", async () => {
      const { dispatch, ensurePlan } = useWorkspace.getState();
      dispatch(
        {
          type: "plan/create",
          id: "plan_empty_01",
          termId: SPRING,
          now: "2026-10-01T15:00:00.000Z",
        },
        "Created an empty schedule",
      );
      await persistence.flushed();
      const marked = {
        "plan:plan_saved_1": { rev: 7, dirty: false },
        "plan:plan_empty_01": { rev: 0, dirty: true },
      };
      expect(await flags()).toEqual(marked);
      ensurePlan(archivedFixtureTermId);
      await persistence.flushed();
      expect(useWorkspace.getState().plans).toHaveLength(3);
      expect(await flags()).toEqual(marked);
    });

    it("leaves what the account sent, and what a signed-out device has, alone", async () => {
      persistence.showSaved(() =>
        useWorkspace.setState({
          plans: [aPlan({ id: "plan_saved_1", name: "Theirs" })],
        }),
      );
      await persistence.flushed();
      expect(await flags()).toEqual({
        "plan:plan_saved_1": { rev: 7, dirty: false },
      });
      await db.settings.delete("sync");
      await db.syncDocs.clear();
      useWorkspace.getState().commit("Deleted", (w) => ({ ...w, plans: [] }));
      await persistence.flushed();
      expect(await flags()).toEqual({});
    });
  });

  describe("another tab's changes", () => {
    let stop: () => void;
    let other: TerpsicleDb;
    // The scheduler's is `applyRemoteChange` (~/features/sync).
    const show = async () => (change: SavedChange) =>
      useWorkspace.setState((s) => ({
        plans: s.plans.map(
          (p) => change.plans.find(([id]) => id === p.id)?.[1] ?? p,
        ),
        ...(change.settings ? { blocks: change.settings.blocks } : {}),
      }));

    beforeEach(async () => {
      useWorkspace.setState({
        plans: [aPlan({ id: "plan_both_01", termId: SPRING, courses: [] })],
        hydrated: true,
      });
      await persistence.flushed();
      stop = followSaved(db, persistence, show);
      other = new TerpsicleDb(db.name);
    });
    afterEach(() => {
      stop();
      other.close();
    });

    it("shows here, so the next edit here keeps them", async () => {
      const course = aPlanCourse({ courseCode: "CMSC351" });
      const [plan] = await other.plans.toArray();
      if (!plan) throw new Error("no plan");
      await other.plans.put({ ...plan, courses: [course] });
      await other.blocks.put(aBlock({ id: "block_tab2_1" }));
      await vi.waitFor(() => {
        expect(useWorkspace.getState().plans[0]?.courses).toHaveLength(1);
        expect(useWorkspace.getState().blocks).toHaveLength(1);
      });
      useWorkspace.getState().commit("Renamed", (w) => ({
        ...w,
        plans: w.plans.map((p) => ({ ...p, name: "Mine" })),
      }));
      await persistence.flushed();
      expect(await db.plans.toArray()).toEqual([
        { ...plan, courses: [course], name: "Mine" },
      ]);
    });

    it("never puts back what an edit here just changed", async () => {
      // Another tab's change is being read as the person types here: what
      // storage has yet to take isn't something another tab took away.
      const seen: (string | undefined)[] = [];
      const stopSeeing = useWorkspace.subscribe((s) =>
        seen.push(s.plans[0]?.name),
      );
      const flushed = persistence.flushed;
      let release = () => {};
      vi.spyOn(persistence, "flushed").mockImplementationOnce(async () => {
        await flushed();
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      });
      await other.blocks.put(aBlock({ id: "block_tab2_1" }));
      await vi.waitFor(() => expect(persistence.flushed).toHaveBeenCalled());
      let written = () => {};
      persistence.enqueue(
        () =>
          new Promise<void>((resolve) => {
            written = resolve;
          }),
      );
      useWorkspace.getState().commit("Renamed", (w) => ({
        ...w,
        plans: w.plans.map((p) => ({ ...p, name: "Mine" })),
      }));
      release();
      await new Promise((resolve) => setTimeout(resolve, 100));
      written();
      await vi.waitFor(() =>
        expect(useWorkspace.getState().blocks).toHaveLength(1),
      );
      stopSeeing();
      expect(new Set(seen)).toEqual(new Set(["Mine"]));
    });

    it("leaves a schedule another tab's Undo puts back", async () => {
      const [plan] = await other.plans.toArray();
      if (!plan) throw new Error("no plan");
      const full = { ...plan, courses: [aPlanCourse()] };
      await other.plans.put(full);
      await vi.waitFor(() =>
        expect(useWorkspace.getState().plans[0]?.courses).toHaveLength(1),
      );
      // Deleted there and put back before this tab has shown it gone.
      persistence.enqueue(() => other.plans.put(full));
      persistence.showSaved(() => useWorkspace.setState({ plans: [] }));
      await persistence.flushed();
      expect(await db.plans.count()).toBe(1);
    });

    it("never replaces what storage refused to take", async () => {
      vi.spyOn(db.plans, "bulkPut").mockRejectedValueOnce(
        new Error("QuotaExceededError"),
      );
      vi.spyOn(console, "error").mockImplementation(() => {});
      useWorkspace.getState().commit("Renamed", (w) => ({
        ...w,
        plans: w.plans.map((p) => ({ ...p, name: "Only here" })),
      }));
      await persistence.flushed();
      await other.blocks.put(aBlock({ id: "block_tab2_1" }));
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(useWorkspace.getState().plans[0]?.name).toBe("Only here");
    });
  });
});

describe("diffById", () => {
  it("puts changed and new rows and deletes missing ones", () => {
    const a = { id: "a" };
    const b = { id: "b" };
    const b2 = { id: "b" };
    const c = { id: "c" };
    expect(diffById([a, b], [a, b2, c], (x) => x.id)).toEqual({
      put: [b2, c],
      remove: [],
    });
    expect(diffById([a, b], [b], (x) => x.id)).toEqual({
      put: [],
      remove: ["a"],
    });
  });
});

describe("hydrate, held", () => {
  it("loads the stores but leaves them unhydrated until the caller adds the rest", async () => {
    // The demo (`?demo=1`) replaces what's saved: nothing may take the saved
    // state for loaded first, or a first visit's Schedule A and its guide start.
    const held = new TerpsicleDb(`test-held-${++dbCount}`);
    resetStores();
    const block = aBlock({ termId: SPRING });
    await held.blocks.put(block);
    await hydrate(held, { hold: true });
    expect(useWorkspace.getState().blocks).toEqual([block]);
    expect(useWorkspace.getState().hydrated).toBe(false);
    held.close();
  });
});
