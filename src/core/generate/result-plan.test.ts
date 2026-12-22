import { describe, expect, it } from "vitest";
import {
  aGenerateRequest,
  aPlan,
  aPlanCourse,
  aSavedCourse,
  demoPlan,
  fixtureTermId,
  mockCourses,
} from "~/fixtures";
import { buildCatalogIndex, snapshotOf } from "../catalog/catalog-index";
import type { GeneratedPlan } from "../schema";
import { changesFrom, optionCourses, resultCourses } from "./result-plan";

const index = buildCatalogIndex(fixtureTermId, mockCourses());

const result = (
  sections: GeneratedPlan["sections"],
  skipped: GeneratedPlan["skipped"] = [],
): GeneratedPlan => ({
  id: [...sections].sort().join(","),
  sections,
  skipped,
  filled: [],
  score: 1,
  breakdown: {
    compact: 1,
    "fewer-days": 1,
    "later-starts": 1,
    "best-rated": 1,
    "higher-gpa": 1,
    "safest-seats": 1,
  },
  stats: {
    credits: 6,
    daysOnCampus: 3,
    firstClass: 600,
    lastClass: 900,
    avgRating: null,
    avgGpa: null,
    fewestOpenSeats: null,
  },
  equivalents: { count: 1, byCourse: [] },
});

describe("resultCourses", () => {
  const request = aGenerateRequest({
    items: [
      { kind: "course", courseCode: "CMSC351", required: true },
      { kind: "course", courseCode: "ENGL393", required: false },
      {
        kind: "pick",
        id: "hum",
        count: 1,
        courses: [{ courseCode: "MUSC130" }, { courseCode: "PHIL140" }],
      },
    ],
  });

  it("places the sections with snapshots and saves left-out optional courses", () => {
    const courses = resultCourses(
      result(["CMSC351-0301", "MUSC130-0201"], ["ENGL393", "PHIL140"]),
      request,
      index,
    );
    const section = index.sections.get("CMSC351-0301")?.section;
    if (!section) throw new Error("the mock term lacks CMSC351 0301");
    expect(courses).toEqual([
      {
        courseCode: "CMSC351",
        sectionCode: "0301",
        snapshot: snapshotOf(section),
      },
      expect.objectContaining({ courseCode: "MUSC130", sectionCode: "0201" }),
      { courseCode: "ENGL393", sectionCode: null, snapshot: null },
    ]);
  });

  it("skips sections the catalog no longer has", () => {
    expect(resultCourses(result(["CMSC351-9999"]), request, index)).toEqual([]);
  });
});

describe("optionCourses", () => {
  const request = aGenerateRequest({
    items: [
      { kind: "course", courseCode: "CMSC351", required: true },
      { kind: "course", courseCode: "ENGL393", required: false },
    ],
  });
  const first = result(["CMSC351-0301"], ["ENGL393"]);
  const second = result(["CMSC351-0101", "ENGL393-0312"]);
  const run = { results: [first, second], request };

  it("is the run's own result, ranked, once the run is in", () => {
    expect(optionCourses(second.id, run, index)).toEqual({
      courses: resultCourses(second, request, index),
      rank: 2,
    });
    // Its left-out optional course too, as its details would add it.
    expect(optionCourses(first.id, run, index)?.courses).toContainEqual({
      courseCode: "ENGL393",
      sectionCode: null,
      snapshot: null,
    });
  });

  it("is nothing when the run is in without it", () => {
    expect(optionCourses("CMSC351-0201", run, index)).toBeNull();
  });

  it("is its sections from its id alone before the run is in, unranked", () => {
    expect(optionCourses(second.id, null, index)).toEqual({
      courses: resultCourses(second, { items: [] }, index),
      rank: null,
    });
  });

  it("is nothing from its id while a section isn't known", () => {
    expect(optionCourses("CMSC351-0301,CMSC351-9999", null, index)).toBeNull();
    expect(optionCourses("not a section", null, index)).toBeNull();
  });
});

describe("changesFrom", () => {
  it("names every kind of change, result order first", () => {
    const plan = aPlan({
      courses: [
        aPlanCourse({ courseCode: "CMSC351", sectionCode: "0101" }),
        aPlanCourse({ courseCode: "CMSC330", sectionCode: "0103" }),
        aSavedCourse("MUSC130"),
        aPlanCourse({ courseCode: "STAT400", sectionCode: "0101" }),
        aPlanCourse({ courseCode: "ECON200", sectionCode: "0101" }),
      ],
    });
    const next = [
      aPlanCourse({ courseCode: "CMSC351", sectionCode: "0301" }),
      aPlanCourse({ courseCode: "CMSC330", sectionCode: "0103" }),
      aPlanCourse({ courseCode: "MUSC130", sectionCode: "0201" }),
      aPlanCourse({ courseCode: "ENGL393", sectionCode: "0312" }),
      aSavedCourse("STAT400"),
    ];
    expect(changesFrom(plan, next)).toEqual([
      { kind: "switched", courseCode: "CMSC351", from: "0101", to: "0301" },
      { kind: "placed", courseCode: "MUSC130", to: "0201" },
      { kind: "added", courseCode: "ENGL393", to: "0312" },
      { kind: "unplaced", courseCode: "STAT400", from: "0101" },
      { kind: "dropped", courseCode: "ECON200", from: "0101" },
    ]);
  });

  it("finds nothing when the result matches the plan", () => {
    expect(changesFrom(demoPlan, demoPlan.courses)).toEqual([]);
  });
});
