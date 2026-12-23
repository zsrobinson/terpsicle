import { beforeEach, describe, expect, it } from "vitest";
import { plansInTerm } from "./plan-ops";
import { resetStores } from "./testing";
import { UNDO_LIMIT, useWorkspace } from "./workspace-store";

const SPRING = "202701";
const NOW = "2026-09-25T12:00:00.000Z";

const names = () =>
  plansInTerm(useWorkspace.getState().plans, SPRING).map((p) => p.name);

function createPlan(id: string) {
  useWorkspace
    .getState()
    .dispatch(
      { type: "plan/create", id, termId: SPRING, now: NOW },
      "Created an empty schedule",
    );
}

describe("workspace store", () => {
  beforeEach(() => {
    resetStores();
    useWorkspace.setState({ hydrated: true });
  });

  it("makes a first plan for a term, once, without history", () => {
    const { ensurePlan } = useWorkspace.getState();
    ensurePlan(SPRING);
    ensurePlan(SPRING);
    expect(names()).toEqual(["Schedule A"]);
    expect(useWorkspace.getState().past).toEqual([]);
  });

  it("waits for persisted state before making a first plan", () => {
    useWorkspace.setState({ hydrated: false });
    useWorkspace.getState().ensurePlan(SPRING);
    expect(names()).toEqual([]);
  });

  it("undoes and redoes, restoring the open plan too", () => {
    createPlan("planAAAA");
    createPlan("planBBBB");
    useWorkspace.getState().dispatch(
      {
        type: "plan/delete",
        planId: "planBBBB",
        replacementId: "unusedID",
        now: NOW,
      },
      "Deleted Schedule B",
    );
    expect(names()).toEqual(["Schedule A"]);
    expect(useWorkspace.getState().notice).toMatchObject({
      kind: "commit",
      label: "Deleted Schedule B",
      toast: true,
    });

    expect(useWorkspace.getState().undo()).toBe(true);
    expect(names()).toEqual(["Schedule A", "Schedule B"]);
    expect(useWorkspace.getState().activePlanByTerm[SPRING]).toBe("planBBBB");
    expect(useWorkspace.getState().notice?.kind).toBe("undo");

    expect(useWorkspace.getState().redo()).toBe(true);
    expect(names()).toEqual(["Schedule A"]);
  });

  it("a new change clears redo", () => {
    createPlan("planAAAA");
    useWorkspace.getState().undo();
    createPlan("planBBBB");
    expect(useWorkspace.getState().redo()).toBe(false);
  });

  it("does nothing, and keeps no history, for a no-op change", () => {
    useWorkspace.getState().commit("Nothing", (w) => w);
    expect(useWorkspace.getState().past).toEqual([]);
    expect(useWorkspace.getState().notice).toBeNull();
    expect(useWorkspace.getState().undo()).toBe(false);
  });

  it("keeps a bounded history", () => {
    for (let i = 0; i < UNDO_LIMIT + 5; i++)
      createPlan(`plan${String(i).padStart(4, "0")}`);
    expect(useWorkspace.getState().past).toHaveLength(UNDO_LIMIT);
  });

  it("quiet changes are still undoable", () => {
    createPlan("planAAAA");
    useWorkspace
      .getState()
      .dispatch(
        { type: "plan/rename", planId: "planAAAA", name: "Mine", now: NOW },
        "Renamed Schedule A",
        { toast: false },
      );
    expect(useWorkspace.getState().notice?.toast).toBe(false);
    useWorkspace.getState().undo();
    expect(names()).toEqual(["Schedule A"]);
  });

  it("undoes making a plan main, with the toast's second line", () => {
    createPlan("planAAAA");
    createPlan("planBBBB");
    useWorkspace
      .getState()
      .dispatch(
        { type: "plan/make-main", planId: "planBBBB" },
        "Schedule B is your main schedule for Spring 2027",
        { description: "Chat, Plan, Todo and your calendar use it now." },
      );
    expect(useWorkspace.getState().mainPlans).toEqual({ [SPRING]: "planBBBB" });
    expect(useWorkspace.getState().notice).toMatchObject({
      label: "Schedule B is your main schedule for Spring 2027",
      description: "Chat, Plan, Todo and your calendar use it now.",
      toast: true,
    });
    expect(useWorkspace.getState().undo()).toBe(true);
    expect(useWorkspace.getState().mainPlans).toEqual({});
  });

  it("opening a plan tab isn't an edit", () => {
    createPlan("planAAAA");
    createPlan("planBBBB");
    const before = useWorkspace.getState().past.length;
    useWorkspace.getState().activatePlan(SPRING, "planAAAA");
    expect(useWorkspace.getState().activePlanByTerm[SPRING]).toBe("planAAAA");
    expect(useWorkspace.getState().past).toHaveLength(before);
  });

  describe("across terms", () => {
    const SUMMER = "202705";
    const make = (id: string, termId: string) =>
      useWorkspace
        .getState()
        .dispatch({ type: "plan/create", id, termId, now: NOW }, `Made ${id}`);
    const rename = (planId: string) =>
      useWorkspace
        .getState()
        .dispatch(
          { type: "plan/rename", planId, name: "Mine", now: NOW },
          "Renamed",
        );
    const open = (termId: string) =>
      useWorkspace.getState().activePlanByTerm[termId];

    it("leaves the other terms' open tabs alone, and says whose change it was", () => {
      make("springAA", SPRING);
      make("springBB", SPRING);
      make("summerAA", SUMMER);
      make("summerBB", SUMMER);
      useWorkspace.getState().activatePlan(SPRING, "springAA");
      rename("springAA");
      useWorkspace.getState().activatePlan(SPRING, "springBB");
      useWorkspace.getState().activatePlan(SUMMER, "summerAA");

      useWorkspace.getState().undo();
      expect(open(SUMMER)).toBe("summerAA");
      // In its own term, undo goes back to the schedule it changed.
      expect(open(SPRING)).toBe("springAA");
      expect(useWorkspace.getState().notice?.terms).toEqual([SPRING]);

      useWorkspace.getState().activatePlan(SUMMER, "summerBB");
      useWorkspace.getState().redo();
      expect(open(SUMMER)).toBe("summerBB");
      expect(useWorkspace.getState().notice?.terms).toEqual([SPRING]);
    });

    it("keeps a term's first schedule, made since, through undo and redo", () => {
      make("springAA", SPRING);
      rename("springAA");
      useWorkspace.getState().ensurePlan(SUMMER);
      const first = open(SUMMER);
      const kept = () =>
        plansInTerm(useWorkspace.getState().plans, SUMMER).map((p) => p.id);

      useWorkspace.getState().undo();
      expect(kept()).toEqual([first]);
      expect(open(SUMMER)).toBe(first);
      expect(useWorkspace.getState().notice?.terms).toEqual([SPRING]);
      useWorkspace.getState().undo();
      expect(kept()).toEqual([first]);
      useWorkspace.getState().redo();
      useWorkspace.getState().redo();
      expect(kept()).toEqual([first]);
    });
  });
});
