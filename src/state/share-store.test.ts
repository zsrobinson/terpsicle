import { beforeEach, describe, expect, it, vi } from "vitest";
import { planCourseColors } from "~/core/color";
import { PlanDocSchema } from "~/core/schema";
import { encodeShare, sharedViewPlan } from "~/core/share";
import {
  archivedFixtureTermId,
  aSharePayload,
  CANCELLED_SECTION_KEY,
  fixtureTermId,
  mockDataSource,
  mockSection,
} from "~/fixtures";
import { useCatalog } from "./catalog-store";
import { createBucketDataSource, DataError } from "./data-source";
import { plansInTerm } from "./plan-ops";
import { createTestQueryClient } from "./query/testing";
import { saveSharedCopy, sharedPlanColors, useShare } from "./share-store";
import { loadStores, resetStores, seedDemoWorkspace } from "./testing";
import { useUi } from "./ui-store";
import { useWorkspace } from "./workspace-store";

// A plan in the archived term, so it's not the term the person would see.
const TERM = archivedFixtureTermId;
const KEY = "CMSC131-0101";

describe("shared links", () => {
  beforeEach(loadStores);

  it("opens a shared plan without touching the person's data", async () => {
    const param = encodeShare(aSharePayload({ termId: TERM, sections: [KEY] }));
    const before = useWorkspace.getState();
    const result = useShare.getState().open(param);
    expect(result.ok).toBe(true);
    expect(useShare.getState().shared).toMatchObject({ param });
    expect(useWorkspace.getState().plans).toBe(before.plans);
    expect(useUi.getState().lastTermId).toBeNull();
  });

  it("Save a copy makes a plan in the link's term with fresh snapshots, dropping missing sections", async () => {
    const payload = aSharePayload({
      termId: TERM,
      name: "Alex's week",
      sections: [KEY, CANCELLED_SECTION_KEY],
      saved: ["CMSC330"],
    });
    useShare.getState().open(encodeShare(payload));
    const copy = await saveSharedCopy(payload);

    expect(copy?.dropped).toEqual([CANCELLED_SECTION_KEY]);
    const plans = plansInTerm(useWorkspace.getState().plans, TERM);
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({
      id: copy?.planId,
      name: "Alex's week",
      courses: [
        {
          courseCode: "CMSC131",
          sectionCode: "0101",
          snapshot: {
            instructors: mockSection(KEY, TERM).instructors,
          },
        },
        { courseCode: "CMSC330", sectionCode: null, snapshot: null },
      ],
    });
    expect(useWorkspace.getState().activePlanByTerm[TERM]).toBe(copy?.planId);
    expect(useUi.getState().lastTermId).toBe(TERM);
    expect(useShare.getState().shared).toBeNull();
    // Undoable like any other change.
    useWorkspace.getState().undo();
    expect(plansInTerm(useWorkspace.getState().plans, TERM)).toHaveLength(0);
  });

  it("saves nothing when the link's courses didn't load: that's not the same as cancelled", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const payload = aSharePayload({ termId: TERM, sections: [KEY] });
    const param = encodeShare(payload);
    // Offline as the link opens: the term's manifest, or only its department.
    for (const lost of ["manifest", "/CMSC"]) {
      resetStores();
      useWorkspace.setState({ hydrated: true });
      const inner = createBucketDataSource(mockDataSource);
      let offline = true;
      const read = <T>(key: string, get: () => Promise<T>) =>
        offline && key.includes(lost)
          ? Promise.reject(new DataError(key, "network", "offline"))
          : get();
      useCatalog.getState().connect(createTestQueryClient(), {
        kind: "live",
        readJson: (key) => read(key, () => inner.readJson(key)),
        readBinary: (key) => read(key, () => inner.readBinary(key)),
      });
      await useCatalog.getState().loadTerms();
      useShare.getState().open(param);

      expect(await saveSharedCopy(payload), lost).toBeNull();
      expect(useWorkspace.getState().plans).toEqual([]);
      expect(useUi.getState().lastTermId).toBeNull();
      expect(useShare.getState().shared).toMatchObject({ param });

      offline = false;
      expect(await saveSharedCopy(payload), lost).toMatchObject({
        dropped: [],
      });
    }
  });

  // Review round 12: "Save a copy" of a shared schedule recolored all
  // eight courses (ENGL393 orange to green, CMSC351 green to blue, MATH240
  // violet to orange): the reader's own colors for those codes won, and
  // courses the link gave no color got one afresh.
  it("Save a copy keeps every course in the hue the shared view showed", async () => {
    seedDemoWorkspace();
    const payload = aSharePayload({
      termId: fixtureTermId,
      name: "Eight",
      sections: [
        "CMSC351-0301",
        "CMSC330-0103",
        "STAT400-0101",
        "ENGL393-0101",
        "ECON200-0101",
        "PSYC100-0101",
        "MATH140-0111",
        "MATH240-0101",
      ],
      // The sharer's colors for three, none for the rest; the reader has
      // their own for CMSC351 (violet) and ENGL393 (amber).
      colors: { ENGL393: "orange", CMSC351: "green", MATH240: "violet" },
    });
    // Every course on the reader's schedules, as they paint before.
    const paintAll = () => {
      const w = useWorkspace.getState();
      return w.plans.map((p) => {
        const all = planCourseColors(p, w.colors);
        return [p.id, p.courses.map((c) => [c.courseCode, all[c.courseCode]])];
      });
    };
    const theirs = paintAll();
    useShare.getState().open(encodeShare(payload));
    const codes = payload.sections.map((k) => k.slice(0, 7));
    await useCatalog
      .getState()
      .ensureDepts(fixtureTermId, [
        ...new Set(codes.map((c) => c.slice(0, 4))),
      ]);
    const index = useCatalog.getState().byTerm[fixtureTermId]?.index;
    if (!index) throw new Error("no catalog");
    // What the shared view paints (useCurrentPlan's shared branch).
    const view = sharedViewPlan(
      payload,
      index,
      "shared-plan",
      "1970-01-01T00:00:00.000Z",
    );
    const shown = sharedPlanColors(
      view,
      payload,
      useWorkspace.getState().colors,
    );

    const copy = await saveSharedCopy(payload);
    const w = useWorkspace.getState();
    const plan = w.plans.find((p) => p.id === copy?.planId);
    if (!plan) throw new Error("no copy");
    const painted = planCourseColors(plan, w.colors);
    expect(copy?.dropped).toEqual([]);
    for (const code of codes) expect(painted[code], code).toBe(shown[code]);
    expect(painted.ENGL393).toBe("orange");
    expect(painted.CMSC351).toBe("green");
    expect(painted.MATH240).toBe("violet");
    // The reader's other schedules keep theirs: no course on any of them
    // changes hue.
    expect(w.colors.CMSC351).toBe("violet");
    expect(w.colors.ENGL393).toBe("amber");
    expect(paintAll().filter(([id]) => id !== copy?.planId)).toEqual(theirs);
    // The copy's own hues survive a sync round trip: the push's body, over
    // the wire, read back by another device.
    const wire = PlanDocSchema.parse(JSON.parse(JSON.stringify(plan)));
    expect(wire).toEqual(plan);
    expect(wire.colors).toEqual(plan.colors);
    const elsewhere = planCourseColors(wire, w.colors);
    for (const code of codes)
      expect(elsewhere[code], `${code} after sync`).toBe(shown[code]);
  });
});
