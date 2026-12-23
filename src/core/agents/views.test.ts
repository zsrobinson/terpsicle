import { describe, expect, it } from "vitest";
import {
  aFourYear,
  aFourYearCreditEntry,
  aFourYearEntry,
  aFourYearWildcardEntry,
  aPlan,
  aPlanCourse,
  aSavedCourse,
  aSettingsDoc,
} from "~/fixtures";
import { fourYearView, plansView, settingsView } from "./views";

describe("agent views", () => {
  it("lists plans newest term first, marking the main one and registered sections", () => {
    const older = aPlan({ id: "plan_old", termId: "202608", name: "Old" });
    const main = aPlan({
      id: "plan_main",
      termId: "202701",
      order: 1,
      courses: [aPlanCourse(), aSavedCourse("MUSC130")],
      registered: ["CMSC351-0101"],
    });
    const other = aPlan({ id: "plan_b", termId: "202701", order: 0 });
    const view = plansView([older, main, other], { "202701": "plan_main" });
    expect(view.map((p) => p.id)).toEqual(["plan_b", "plan_main", "plan_old"]);
    const shown = view[1];
    expect(shown?.term).toEqual({ id: "202701", name: "Spring 2027" });
    expect(shown?.main).toBe(true);
    expect(shown?.courses).toEqual([
      { course: "CMSC351", section: "CMSC351-0101", registered: true },
      { course: "MUSC130", section: null, registered: false },
    ]);
  });

  it("has the first tab as main with no choice, or a choice that's gone", () => {
    const b = aPlan({ id: "plan_b", termId: "202701", order: 1 });
    const a = aPlan({ id: "plan_a", termId: "202701", order: 0 });
    const gone = { "202701": "plan_gone" };
    for (const mainPlans of [{}, gone])
      expect(plansView([b, a], mainPlans).map((p) => [p.id, p.main])).toEqual([
        ["plan_a", true],
        ["plan_b", false],
      ]);
    expect(
      settingsView(aSettingsDoc({ mainPlans: gone }), [b, a]).mainPlans,
    ).toEqual({ "202701": "plan_a" });
    expect(settingsView(null, [b, a])).toEqual({
      saved: false,
      mainPlans: { "202701": "plan_a" },
    });
  });

  it("groups a four-year plan by semester and never carries a grade", () => {
    const course = aFourYearEntry({
      id: "e1",
      term: "202608",
      code: "CMSC131",
    });
    const { grades: _, ...doc } = aFourYear({
      entries: [
        course,
        aFourYearWildcardEntry({ id: "e2", term: "202608" }),
        aFourYearCreditEntry({ id: "e3" }),
      ],
      grades: { e1: "A" },
    });
    const view = fourYearView(doc);
    expect(view.semesters.map((s) => s.name)).toEqual([
      "Fall 2026",
      "Before UMD",
    ]);
    expect(view.semesters[0]?.entries[0]).toMatchObject({
      id: "e1",
      kind: "course",
      course: "CMSC131",
    });
    expect(JSON.stringify(view)).not.toMatch(/grade/i);
  });

  it("says when settings were never saved, and words blocks", () => {
    expect(settingsView(null, [])).toEqual({ saved: false, mainPlans: {} });
    const view = settingsView(aSettingsDoc(), []);
    expect(view.saved && view.blocks[0]?.when).toMatch(/^MWF 12/);
  });
});
