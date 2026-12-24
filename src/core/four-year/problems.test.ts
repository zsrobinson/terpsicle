import { describe, expect, it } from "vitest";
import {
  type FourYearEntry,
  FourYearProblemSchema,
} from "~/core/schema/four-year";
import {
  aCourseIndexEntry,
  aFourYear,
  aFourYearCreditEntry,
  aFourYearEntry,
  aFourYearWildcardEntry,
} from "~/fixtures";
import { offeringSummary } from "../history/offering-pattern";
import { fourYearCourses, sameCourseKey } from "./course-lookup";
import { supersededAttempts } from "./credits";
import type { FourYearOfferings } from "./offerings";
import {
  concurrentCodes,
  firstSemesterMeetingPrereqs,
  languagePlacementCodes,
  meetsGroup,
  orHigherCodes,
  unmetPrereqGroups,
} from "./prereqs";
import {
  applyFourYearFix,
  detectFourYearProblems,
  type FourYearProblemsInput,
  recentSemesters,
} from "./problems";
import { statusAround } from "./test-helpers";

const none = { prerequisite: null, prereqs: { groups: [], complete: true } };
const lookup = fourYearCourses([
  aCourseIndexEntry({ code: "CMSC131", credits: { min: 4, max: 4 }, ...none }),
  aCourseIndexEntry({
    code: "CMSC132",
    credits: { min: 4, max: 4 },
    prerequisite: "Minimum grade of C- in CMSC131.",
    prereqs: { groups: [["CMSC131"]], complete: true },
  }),
  aCourseIndexEntry({
    code: "CMSC216",
    credits: { min: 4, max: 4 },
    prerequisite: "Minimum grade of C- in CMSC132.",
    prereqs: { groups: [["CMSC132"]], complete: true },
  }),
  aCourseIndexEntry({ code: "CMSC250", credits: { min: 4, max: 4 }, ...none }),
  aCourseIndexEntry(), // CMSC351: CMSC250 and CMSC216
  aCourseIndexEntry({
    code: "CMSC330",
    prerequisite: "CMSC216 and CMSC250; or MATH141.",
    prereqs: {
      groups: [
        ["CMSC216", "MATH141"],
        ["CMSC250", "MATH141"],
      ],
      complete: true,
    },
  }),
  aCourseIndexEntry({ code: "MATH140", credits: { min: 4, max: 4 }, ...none }),
  aCourseIndexEntry({ code: "MATH141", credits: { min: 4, max: 4 }, ...none }),
  aCourseIndexEntry({ code: "AMSC460", crossListings: ["CMSC460"], ...none }),
  aCourseIndexEntry({
    code: "CMSC466",
    prerequisite: "CMSC460.",
    prereqs: { groups: [["CMSC460"]], complete: true },
  }),
  aCourseIndexEntry({ code: "GEOL100", ...none }),
  aCourseIndexEntry({
    code: "GEOL110",
    credits: { min: 1, max: 1 },
    prerequisite:
      "Must have completed or be concurrently enrolled in GEOL120 or GEOL100.",
    prereqs: { groups: [["GEOL120", "GEOL100"]], complete: true },
  }),
  aCourseIndexEntry({ code: "PHYS161", ...none }),
  aCourseIndexEntry({
    code: "PHYS174",
    prerequisite:
      "Minimum grade of C- in MATH140; and must have completed or be concurrently enrolled in PHYS161.",
    prereqs: { groups: [["MATH140"], ["PHYS161"]], complete: true },
  }),
  aCourseIndexEntry({
    code: "CMSC498A",
    offered: ["202401", "202308"],
    ...none,
  }),
]);
const statusOf = statusAround("202608");

const course = (id: string, code: string, term = "202701") =>
  aFourYearEntry({ id: `entry_${id}`, code, term });

function input(
  entries: FourYearEntry[],
  extra: Partial<FourYearProblemsInput> = {},
): FourYearProblemsInput {
  return {
    doc: aFourYear({ entries }),
    lookup,
    statusOf,
    latestTermId: "202701",
    ...extra,
  };
}

describe("prerequisite checks", () => {
  it("counts a cross-listed code either way", () => {
    expect(meetsGroup("AMSC460", ["CMSC460"], lookup)).toBe(true);
    expect(meetsGroup("CMSC460", ["AMSC460"], lookup)).toBe(true);
    expect(meetsGroup("MATH140", ["CMSC460"], lookup)).toBe(false);
  });

  it("needs an earlier column: the same term doesn't count, Before UMD does", () => {
    const cs216 = course("216", "CMSC216", "202708");
    const doc = aFourYear({
      entries: [
        course("131", "CMSC131", "before"),
        course("132", "CMSC132", "202708"),
        cs216,
      ],
    });
    expect(unmetPrereqGroups(doc, cs216, lookup)).toEqual([["CMSC132"]]);
    const ok = aFourYear({
      entries: [course("132", "CMSC132", "202701"), cs216],
    });
    expect(unmetPrereqGroups(ok, cs216, lookup)).toEqual([]);
  });

  it("doesn't let a failed course or a placeholder meet anything", () => {
    const cs132 = course("132", "CMSC132", "202708");
    const doc = aFourYear({
      entries: [course("131", "CMSC131", "202601"), cs132],
      grades: { entry_131: "F" },
    });
    expect(unmetPrereqGroups(doc, cs132, lookup)).toEqual([["CMSC131"]]);
  });

  it("finds the first semester after every group's earliest course", () => {
    const cs351 = course("351", "CMSC351", "202608");
    const doc = aFourYear({
      entries: [
        cs351,
        course("250", "CMSC250", "202701"),
        course("216", "CMSC216", "202708"),
        course("216b", "CMSC216", "202801"),
      ],
    });
    expect(firstSemesterMeetingPrereqs(doc, cs351, lookup)).toBe("202801");
    const missing = aFourYear({
      entries: [cs351, course("250", "CMSC250", "202701")],
    });
    expect(firstSemesterMeetingPrereqs(missing, cs351, lookup)).toBeNull();
    const early = aFourYear({
      entries: [
        course("250", "CMSC250", "before"),
        course("216", "CMSC216", "before"),
        cs351,
      ],
    });
    expect(firstSemesterMeetingPrereqs(early, cs351, lookup)).toBe("202608");
  });

  it("asks for no course where a math placement does", () => {
    // Testudo's own sentences (Spring 2027).
    const placed = fourYearCourses([
      aCourseIndexEntry({
        code: "MATH140",
        prerequisite:
          "Minimum grade of C- in MATH115; or must have math eligibility of MATH140; and math eligibility is based on the Math Placement Test.",
        prereqs: { groups: [["MATH115", "MATH140"]], complete: false },
      }),
      aCourseIndexEntry({
        code: "ENES100",
        prerequisite: "Must have math eligibility for MATH140 or higher.",
        prereqs: { groups: [["MATH140"]], complete: false },
      }),
      aCourseIndexEntry({
        code: "ECON200",
        prerequisite:
          "MATH107; or must have math eligibility of MATH113 or higher.",
        prereqs: { groups: [["MATH107", "MATH113"]], complete: false },
      }),
      aCourseIndexEntry({
        code: "BSCI180",
        prerequisite:
          "Must have math eligibility of MATH120 or higher; and minimum grade of a C- in either BSCI160 or BSCI170 .",
        prereqs: {
          groups: [["MATH120"], ["BSCI160", "BSCI170"]],
          complete: false,
        },
      }),
    ]);
    const unmet = (code: string) => {
      const entry = course("x", code, "202608");
      const doc = aFourYear({ entries: [entry] });
      return unmetPrereqGroups(doc, entry, placed);
    };
    expect(unmet("MATH140")).toEqual([]);
    expect(unmet("ENES100")).toEqual([]);
    expect(unmet("ECON200")).toEqual([]);
    // What isn't placement is still asked for.
    expect(unmet("BSCI180")).toEqual([["BSCI160", "BSCI170"]]);
  });

  it("asks for no course where a language placement does", () => {
    // Testudo's own sentence (Spring 2027).
    const spanish = fourYearCourses([
      aCourseIndexEntry({
        code: "SPAN203",
        prerequisite:
          "SPAN103; or must have appropriate World Language Placement (WLP) score.",
        prereqs: { groups: [["SPAN103"]], complete: false },
      }),
    ]);
    const entry = course("x", "SPAN203", "202608");
    expect(
      unmetPrereqGroups(aFourYear({ entries: [entry] }), entry, spanish),
    ).toEqual([]);
    // Planned after it, so not placed past: it comes first.
    const later = aFourYear({
      entries: [entry, course("y", "SPAN103", "202701")],
    });
    expect(unmetPrereqGroups(later, entry, spanish)).toEqual([["SPAN103"]]);
    expect([
      ...languagePlacementCodes(
        "SPAN203; or must have appropriate World Language Placement (WLP) score; and ENGL101.",
      ),
    ]).toEqual(["SPAN203"]);
  });

  it("asks for no course a math placement rests on", () => {
    // Testudo's own sentence (Spring 2027).
    const math = fourYearCourses([
      aCourseIndexEntry({
        code: "MATH115",
        prerequisite:
          "Must have math eligibility of MATH115 or higher; and math eligibility is based on the Math Placement Exam or the successful completion of MATH003 with appropriate eligibility.",
        prereqs: { groups: [["MATH115"], ["MATH003"]], complete: false },
      }),
    ]);
    const entry = course("x", "MATH115", "202608");
    expect(
      unmetPrereqGroups(aFourYear({ entries: [entry] }), entry, math),
    ).toEqual([]);
  });

  it("takes an honors version for its course, and not another course's number", () => {
    const honors = fourYearCourses([
      aCourseIndexEntry({ code: "CMSC250", title: "Discrete Structures" }),
      aCourseIndexEntry({ code: "CMSC250H", title: "Discrete Structures" }),
      aCourseIndexEntry({ code: "CMSC398", title: "Special Topics" }),
      aCourseIndexEntry({ code: "CMSC398H", title: "Honors Seminar" }),
      aCourseIndexEntry({
        code: "CHEM399",
        title: "Research",
        credits: { min: 1, max: 3 },
      }),
      aCourseIndexEntry({ code: "CHEM399A", title: "Research" }),
    ]);
    expect(meetsGroup("CMSC250H", ["CMSC250"], honors)).toBe(true);
    expect(meetsGroup("CMSC250", ["CMSC250H"], honors)).toBe(false);
    expect(meetsGroup("CMSC398H", ["CMSC398"], honors)).toBe(false);
    expect(meetsGroup("CHEM399A", ["CHEM399"], honors)).toBe(false);
  });

  it("counts a version's credits once, and knows its own cross-listing", () => {
    const honors = fourYearCourses([
      aCourseIndexEntry({ code: "CMSC250", title: "Discrete Structures" }),
      aCourseIndexEntry({
        code: "CMSC250H",
        title: "Discrete Structures",
        crossListings: ["MATH250H"],
      }),
      aCourseIndexEntry({ code: "MATH250H", crossListings: ["CMSC250H"] }),
      aCourseIndexEntry({ code: "CMSC498", title: "Selected Topics" }),
      aCourseIndexEntry({ code: "CMSC498P", title: "Selected Topics" }),
    ]);
    const key = (code: string) => sameCourseKey(honors, code);
    expect(key("CMSC250H")).toBe("CMSC250");
    expect(key("MATH250H")).toBe("CMSC250");
    expect(key("CMSC498P")).toBe("CMSC498P");
    // Lists that differ still meet (Spring 2027).
    const neuro = fourYearCourses([
      aCourseIndexEntry({
        code: "NEUR338A",
        crossListings: ["PSYC489C", "BSCI439Z"],
      }),
      aCourseIndexEntry({ code: "PSYC489C", crossListings: ["NEUR338A"] }),
      aCourseIndexEntry({ code: "BSCI439Z", crossListings: ["PSYC489C"] }),
    ]);
    expect(
      ["NEUR338A", "PSYC489C", "BSCI439Z"].map((c) => sameCourseKey(neuro, c)),
    ).toEqual(["BSCI439Z", "BSCI439Z", "BSCI439Z"]);
    // So does a listing only one of them gives, whichever sorts first.
    const space = fourYearCourses([
      aCourseIndexEntry({ code: "ENAE488P", crossListings: ["ENAE682"] }),
      aCourseIndexEntry({ code: "ENAE682", crossListings: [] }),
    ]);
    expect(sameCourseKey(space, "ENAE682")).toBe("ENAE488P");
    const again = course("h", "CMSC250H", "202605");
    const doc = aFourYear({
      entries: [course("a", "CMSC250", "202601"), again],
    });
    expect([...supersededAttempts(doc, honors)]).toEqual(["entry_a"]);
  });

  it("lets a course that must be completed or in progress share the semester", () => {
    const nfsc = fourYearCourses([
      aCourseIndexEntry({
        code: "NFSC380",
        prerequisite:
          "Minimum of C- in NFSC315; and BCHM461 must be completed or in progress.",
        prereqs: { groups: [["NFSC315"], ["BCHM461"]], complete: false },
      }),
    ]);
    const entry = course("x", "NFSC380", "202701");
    const doc = aFourYear({
      entries: [
        course("n", "NFSC315", "202701"),
        course("b", "BCHM461", "202701"),
        entry,
      ],
    });
    expect(unmetPrereqGroups(doc, entry, nfsc)).toEqual([["NFSC315"]]);
  });

  it("takes a later course of the department where Testudo says 'or higher'", () => {
    const sentence =
      "Minimum grade of C- in BSCI201; and minimum grade of C- in MATH113 or higher.";
    const higher = fourYearCourses([
      aCourseIndexEntry({
        code: "KNES300",
        prerequisite: sentence,
        prereqs: { groups: [["BSCI201"], ["MATH113"]], complete: false },
      }),
    ]);
    const unmet = (...codes: string[]) => {
      const entry = course("x", "KNES300", "202708");
      const taken = codes.map((c) => course(c, c, "202701"));
      return unmetPrereqGroups(
        aFourYear({ entries: [...taken, entry] }),
        entry,
        higher,
      );
    };
    expect(unmet("BSCI201", "MATH140")).toEqual([]);
    expect(unmet("BSCI201", "MATH107")).toEqual([["MATH113"]]);
    // Only the code it's said of: BSCI330 isn't BSCI201.
    expect(unmet("BSCI330", "MATH140")).toEqual([["BSCI201"]]);
    expect([...orHigherCodes("STAT100, and MATH115 (or higher).")]).toEqual([
      "MATH115",
    ]);
    expect([...orHigherCodes("C- or higher in CMSC330")]).toEqual([]);
    expect([
      ...orHigherCodes(
        "JOUR201; and (MATH107 or MATH110; or must have completed a higher level math course).",
      ),
    ]).toEqual(["MATH107", "MATH110"]);
    const problems = detectFourYearProblems(
      input([course("x", "KNES300", "202701")], { lookup: higher }),
    );
    expect(
      problems.find((p) => p.kind === "prereq-order")?.title,
    ).toMatchObject([
      { courseCode: "KNES300" },
      { text: " needs " },
      { courseCode: "BSCI201" },
      { text: " and " },
      { courseCode: "MATH113" },
      { text: " or higher" },
      { text: " first" },
    ]);
  });

  it("never counts a course as its own prerequisite", () => {
    const own = fourYearCourses([
      aCourseIndexEntry({
        code: "MUSC220",
        prerequisite: "MUSC120 or MUSC220.",
        prereqs: { groups: [["MUSC120", "MUSC220"]], complete: true },
      }),
      aCourseIndexEntry({
        code: "MUSC221",
        prerequisite: "MUSC221.",
        prereqs: { groups: [["MUSC221"]], complete: true },
      }),
    ]);
    const one = course("220", "MUSC220", "202608");
    const two = course("221", "MUSC221", "202608");
    const doc = aFourYear({ entries: [one, two] });
    expect(unmetPrereqGroups(doc, one, own)).toEqual([["MUSC120"]]);
    expect(unmetPrereqGroups(doc, two, own)).toEqual([]);
    expect(firstSemesterMeetingPrereqs(doc, two, own)).toBe("202608");
  });
});

describe("detectFourYearProblems", () => {
  it("says a course is before its prerequisite, with Testudo's sentence and a move", () => {
    const problems = detectFourYearProblems(
      input([
        course("351", "CMSC351", "202701"),
        course("250", "CMSC250", "202608"),
        course("216", "CMSC216", "202708"),
        course("132", "CMSC132", "202608"),
        // Spring 2028 already has a full load, so the move leaves no light semester.
        course("140", "MATH140", "202801"),
        course("141", "MATH141", "202801"),
        course("131", "CMSC131", "202801"),
      ]),
    );
    const [p] = problems.filter((q) => q.kind === "prereq-order");
    expect(p?.title).toEqual([
      { kind: "course", courseCode: "CMSC351" },
      { kind: "text", text: " is before " },
      { kind: "course", courseCode: "CMSC216" },
    ]);
    expect(p?.detail).toEqual([
      {
        kind: "text",
        text: "Testudo says: Minimum grade of C- in CMSC250 and CMSC216.",
      },
    ]);
    expect(p?.fix).toEqual({
      kind: "move",
      entryId: "entry_351",
      term: "202801",
      label: "Move CMSC351 to Spring 2028",
    });
    for (const q of problems)
      expect(FourYearProblemSchema.safeParse(q).success).toBe(true);
  });

  it("says when they're in the same semester, and names what's missing", () => {
    const same = detectFourYearProblems(
      input([
        course("250", "CMSC250", "202708"),
        course("216", "CMSC216", "202608"),
        course("351", "CMSC351", "202708"),
      ]),
    );
    expect(
      same.find((p) => p.id === "prereq-order:entry_351")?.title[1],
    ).toEqual({
      kind: "text",
      text: " is in the same semester as ",
    });

    const missing = detectFourYearProblems(
      input([course("351", "CMSC351", "202708")]),
    );
    const p = missing.find((q) => q.kind === "prereq-order");
    expect(p?.title).toEqual([
      { kind: "course", courseCode: "CMSC351" },
      { kind: "text", text: " needs " },
      { kind: "course", courseCode: "CMSC250" },
      { kind: "text", text: " and " },
      { kind: "course", courseCode: "CMSC216" },
      { kind: "text", text: " first" },
    ]);
    expect(p?.fix).toBeNull();

    const alternatives = detectFourYearProblems(
      input([course("330", "CMSC330", "202708")]),
    );
    expect(
      alternatives
        .find((q) => q.kind === "prereq-order")
        ?.title.map((m) =>
          m.kind === "text" ? m.text : m.kind === "course" ? m.courseCode : "",
        )
        .join(""),
    ).toBe("CMSC330 needs CMSC216 or MATH141, and CMSC250 or MATH141 first");
  });

  it("lets a course Testudo says you may take at the same time be in the same semester", () => {
    const prereqs = (entries: ReturnType<typeof course>[]) =>
      detectFourYearProblems(input(entries)).filter(
        (p) => p.kind === "prereq-order",
      );
    // A lab with its lecture.
    expect(
      prereqs([course("100", "GEOL100"), course("110", "GEOL110")]),
    ).toEqual([]);
    // Only the clause that says so: MATH140 still comes first.
    const [p] = prereqs([
      course("140", "MATH140"),
      course("161", "PHYS161"),
      course("174", "PHYS174"),
    ]);
    expect(p?.title).toEqual([
      { kind: "course", courseCode: "PHYS174" },
      { kind: "text", text: " is in the same semester as " },
      { kind: "course", courseCode: "MATH140" },
    ]);
    expect(p?.fix).toMatchObject({ kind: "move", term: "202708" });

    // Nothing of GEOL120 or GEOL100 in the plan: the title says either
    // works, before or alongside.
    const [missing] = prereqs([course("110", "GEOL110")]);
    expect(missing?.title).toEqual([
      { kind: "course", courseCode: "GEOL110" },
      { kind: "text", text: " needs " },
      { kind: "course", courseCode: "GEOL120" },
      { kind: "text", text: " or " },
      { kind: "course", courseCode: "GEOL100" },
      { kind: "text", text: " first, or in the same semester" },
    ]);

    // Its move goes no later than it has to: a later PHYS161 may share it.
    const [later] = prereqs([
      course("140", "MATH140"),
      course("174", "PHYS174"),
      course("161", "PHYS161", "202708"),
    ]);
    expect(later?.fix).toMatchObject({ kind: "move", term: "202708" });
  });

  it("reads only the codes after 'concurrent' as ones to take together", () => {
    expect([
      ...concurrentCodes(
        "Must have completed or be concurrently enrolled in GEOL120 or GEOL100.",
      ),
    ]).toEqual(["GEOL120", "GEOL100"]);
    expect([
      ...concurrentCodes(
        "Must have completed CMSC132 and be concurrently enrolled in CMSC216.",
      ),
    ]).toEqual(["CMSC216"]);
    expect([
      ...concurrentCodes(
        "Minimum grade of C- in MATH140; and must have completed or be concurrently enrolled in PHYS 161.",
      ),
    ]).toEqual(["PHYS161"]);
    expect([
      ...concurrentCodes(
        "Must be concurrently enrolled in PHYS161. Minimum grade of C- in MATH141.",
      ),
    ]).toEqual(["PHYS161"]);
    expect([
      ...concurrentCodes(
        "Minimum of C- in NFSC315; and BCHM461 must be completed or in progress.",
      ),
    ]).toEqual(["BCHM461"]);
    expect([...concurrentCodes("ENME351 Co-requisite: ENME332")]).toEqual([
      "ENME332",
    ]);
    expect([...concurrentCodes(null)]).toEqual([]);
  });

  it("lets only the codes Testudo says share a semester", () => {
    const phys = fourYearCourses([
      ...lookup.courses.values(),
      aCourseIndexEntry({
        code: "PHYS260",
        prerequisite:
          "Must have completed MATH141 or be concurrently enrolled in PHYS161.",
        prereqs: { groups: [["MATH141", "PHYS161"]], complete: true },
      }),
    ]);
    const p260 = course("260", "PHYS260", "202701");
    const unmet = (code: string) =>
      unmetPrereqGroups(
        aFourYear({ entries: [course("with", code, "202701"), p260] }),
        p260,
        phys,
      );
    expect(unmet("PHYS161")).toEqual([]);
    expect(unmet("MATH141")).toEqual([["MATH141", "PHYS161"]]);
    // The fix agrees: after MATH141, though PHYS161 could have shared it.
    const doc = aFourYear({
      entries: [course("with", "MATH141", "202701"), p260],
    });
    expect(firstSemesterMeetingPrereqs(doc, p260, phys)).toBe("202708");
  });

  it("doesn't check done semesters or Before UMD", () => {
    expect(
      detectFourYearProblems(
        input([
          course("351", "CMSC351", "202601"),
          course("132", "CMSC132", "before"),
        ]),
      ),
    ).toEqual([]);
  });

  it("drops a fix that would create a new problem", () => {
    // Moving CMSC216 after CMSC132 puts it after CMSC351, which needs it.
    const problems = detectFourYearProblems(
      input([
        course("131", "CMSC131", "202608"),
        course("216", "CMSC216", "202701"),
        course("132", "CMSC132", "202701"),
        course("250", "CMSC250", "202701"),
        course("351", "CMSC351", "202708"),
        course("140", "MATH140", "202708"),
        course("141", "MATH141", "202708"),
      ]),
    );
    const p = problems.find((q) => q.kind === "prereq-order");
    expect(p?.subjects).toEqual([{ kind: "entry", entryId: "entry_216" }]);
    expect(p?.fix).toBeNull();
  });

  it("says a light semester's range while a variable-credit course has none picked", () => {
    const withVariable = fourYearCourses([
      ...lookup.courses.values(),
      aCourseIndexEntry({
        code: "CMSC389T",
        credits: { min: 1, max: 3 },
        ...none,
      }),
    ]);
    const problems = detectFourYearProblems(
      input(
        [
          course("250", "CMSC250", "202708"),
          course("389", "CMSC389T", "202708"),
        ],
        { lookup: withVariable },
      ),
    );
    expect(problems.find((p) => p.kind === "light-semester")?.title).toEqual([
      { kind: "text", text: "Fall 2027 has 5–7 credits." },
    ]);
  });

  it("doesn't call a semester light while a course's department is on its way", () => {
    const entries = [
      course("250", "CMSC250", "202708"),
      course("140", "MATH140", "202708"),
    ];
    const light = (withMath: boolean) =>
      detectFourYearProblems(
        input(entries, {
          lookup: withMath
            ? lookup
            : fourYearCourses(
                [...lookup.courses.values()].filter(
                  (c) => !c.code.startsWith("MATH"),
                ),
              ),
        }),
      ).filter((p) => p.kind === "light-semester");
    expect(light(true)).toHaveLength(1);
    expect(light(false)).toEqual([]);
  });

  it("flags a light planned semester, not an empty one or a summer", () => {
    const problems = detectFourYearProblems(
      input([
        course("250", "CMSC250", "202708"),
        aFourYearWildcardEntry({ id: "entry_w", term: "202708", credits: 2 }),
        course("131", "CMSC131", "202705"),
        course("140", "MATH140", "202608"),
      ]),
    );
    expect(problems.map((p) => p.id)).toEqual(["light-semester:202708"]);
    expect(problems[0]?.title).toEqual([
      { kind: "text", text: "Fall 2027 has 6 credits." },
    ]);
    expect(problems[0]?.detail).toEqual([
      { kind: "text", text: "Full time is 12." },
    ]);
  });

  it("flags a course taken twice, offering to remove the later one", () => {
    const problems = detectFourYearProblems(
      input([
        course("a", "CMSC131", "202601"),
        course("b", "CMSC131", "202701"),
        course("c", "CMSC131", "202701"),
        course("d", "MATH140", "202701"),
        course("e", "MATH141", "202701"),
      ]),
    );
    const repeated = problems.filter((p) => p.kind === "repeated-course");
    expect(repeated.map((p) => p.id)).toEqual([
      "repeated-course:entry_b:entry_a",
      "repeated-course:entry_c:entry_a",
    ]);
    expect(repeated[0]?.title).toEqual([
      { kind: "course", courseCode: "CMSC131" },
      { kind: "text", text: " is in Spring 2026 and Spring 2027" },
    ]);
    expect(repeated[0]?.fix).toEqual({
      kind: "remove",
      entryId: "entry_b",
      label: "Remove the later one",
    });
  });

  describe("GenEd placeholders you no longer need", () => {
    const genEdLookup = fourYearCourses([
      aCourseIndexEntry({
        code: "HIST200",
        genEds: [[{ code: "DSHS" }]],
        ...none,
      }),
      aCourseIndexEntry({
        code: "HIST210",
        genEds: [[{ code: "DSHS" }]],
        ...none,
      }),
    ]);
    const dshs = (id: string, term: string) =>
      aFourYearWildcardEntry({
        id: `entry_${id}`,
        term,
        wildcard: { kind: "gen-ed", code: "DSHS" },
      });
    const run = (entries: FourYearEntry[]) =>
      detectFourYearProblems(input(entries, { lookup: genEdLookup })).filter(
        (p) => p.kind === "unneeded-placeholder",
      );

    it("flags a planned placeholder once taken courses cover its category", () => {
      const problems = run([
        course("a", "HIST200", "202601"),
        course("b", "HIST210", "202608"),
        dshs("placeholder", "202708"),
      ]);
      expect(problems).toHaveLength(1);
      expect(problems[0]?.title).toEqual([
        { kind: "text", text: "Fall 2027's DSHS placeholder isn't needed" },
      ]);
      expect(problems[0]?.fix).toEqual({
        kind: "remove",
        entryId: "entry_placeholder",
        label: "Remove the placeholder",
      });
      for (const p of problems)
        expect(FourYearProblemSchema.safeParse(p).success).toBe(true);
    });

    it("leaves it alone while the category still needs it, or when only planned courses cover it", () => {
      expect(
        run([course("a", "HIST200", "202601"), dshs("placeholder", "202708")]),
      ).toEqual([]);
      expect(
        run([
          course("a", "HIST200", "202601"),
          course("b", "HIST210", "202701"),
          dshs("placeholder", "202708"),
        ]),
      ).toEqual([]);
    });
  });

  it("names both codes when another version of a course is the repeat", () => {
    const honors = fourYearCourses([
      aCourseIndexEntry({ code: "CMSC250", title: "Discrete Structures" }),
      aCourseIndexEntry({ code: "CMSC250H", title: "Discrete Structures" }),
    ]);
    const problems = detectFourYearProblems(
      input(
        [course("a", "CMSC250", "202601"), course("b", "CMSC250H", "202701")],
        { lookup: honors },
      ),
    );
    expect(
      problems.find((p) => p.kind === "repeated-course")?.title,
    ).toMatchObject([
      { courseCode: "CMSC250" },
      { text: " and " },
      { courseCode: "CMSC250H" },
      { text: " are one course" },
    ]);
  });

  it("offers to remove a repeat even when that leaves its semester under full time", () => {
    const problems = detectFourYearProblems(
      input([
        course("a", "CMSC131", "202601"),
        course("b", "CMSC131", "202708"),
        course("c", "MATH140", "202708"),
        course("d", "MATH141", "202708"),
      ]),
    );
    const repeated = problems.find((p) => p.kind === "repeated-course");
    expect(repeated?.fix).toEqual({
      kind: "remove",
      entryId: "entry_b",
      label: "Remove the later one",
    });
  });

  it("doesn't flag a retake of a course that earned nothing, or offer to remove history", () => {
    const retake = input([
      course("a", "CMSC131", "202601"),
      course("b", "CMSC131", "202608"),
    ]);
    const failed = {
      ...retake,
      doc: { ...retake.doc, grades: { entry_a: "F" as const } },
    };
    expect(
      detectFourYearProblems(failed).filter(
        (p) => p.kind === "repeated-course",
      ),
    ).toEqual([]);
    const both = detectFourYearProblems(
      input([
        course("a", "CMSC131", "202601"),
        course("b", "CMSC131", "202601"),
      ]),
    );
    expect(both[0]).toMatchObject({ kind: "repeated-course", fix: null });
    expect(both[0]?.title[1]).toEqual({
      kind: "text",
      text: " is in Spring 2026 twice",
    });
  });

  it("doesn't ask to check the code of a course from the transcript", () => {
    const [p] = detectFourYearProblems(
      input([
        aFourYearEntry({
          id: "entry_univ",
          code: "CMSC999",
          term: "202701",
          source: "transcript",
          credits: 1,
        }),
      ]),
    );
    expect(p?.kind).toBe("unknown-course");
    expect(p?.detail).toEqual([
      {
        kind: "text",
        text: "Testudo doesn't list it anymore. Its credits count; add its course info so its GenEds do too, and say what it counts as.",
      },
    ]);
  });

  it("warns about a code Testudo doesn't have, first, but not before its department loads", () => {
    const problems = detectFourYearProblems(
      input([
        course("140", "MATH140", "202601"),
        course("x", "CMSC999", "202601"),
        course("h", "HIST999", "202601"),
      ]),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({
      kind: "unknown-course",
      severity: "warning",
      id: "unknown-course:entry_x",
    });
  });

  it("lets details answer a code Testudo doesn't have", () => {
    const x = aFourYearEntry({
      id: "entry_x",
      code: "CMSC999",
      term: "202601",
      credits: 3,
      details: { title: "Old topics course", genEds: [] },
    });
    expect(detectFourYearProblems(input([x]))).toEqual([]);
    const [problem] = detectFourYearProblems(input([{ ...x, details: null }]));
    expect(problem).toMatchObject({ kind: "unknown-course", fix: null });
  });

  it("offers an honors code Testudo dropped its base course's details", () => {
    const withBase = fourYearCourses([
      ...lookup.courses.values(),
      aCourseIndexEntry({
        code: "MATH241",
        title: "Calculus III",
        credits: { min: 4, max: 4 },
        genEds: [[{ code: "FSAR" }], [{ code: "DSHS" }, { code: "DSHU" }]],
        ...none,
      }),
    ]);
    const entry = course("math241h", "MATH241H", "202601");
    const [problem] = detectFourYearProblems(
      input([entry], { lookup: withBase }),
    );
    expect(problem?.fix).toEqual({
      kind: "details",
      code: "MATH241H",
      // Where Testudo says "or", the person picks: only one-option groups.
      details: { title: "Calculus III", genEds: ["FSAR"], countsAs: "MATH241" },
      credits: 4,
      label: "Count it as MATH241",
    });
    expect(FourYearProblemSchema.safeParse(problem).success).toBe(true);
    if (!problem?.fix) throw new Error("no fix");
    const fixed = applyFourYearFix(
      aFourYear({ entries: [entry] }),
      problem.fix,
    );
    expect(fixed.entries[0]).toMatchObject({
      credits: 4,
      details: { title: "Calculus III", genEds: ["FSAR"], countsAs: "MATH241" },
    });
    expect(
      detectFourYearProblems(input(fixed.entries, { lookup: withBase })),
    ).toEqual([]);
  });

  it("asks what credit Testudo gave as a department's level counts as, until someone says", () => {
    const chem = aFourYearCreditEntry({
      id: "entry_chem",
      title: "AP CHEMISTRY",
      equivalentPattern: "CHEM1XX",
    });
    const [problem, ...rest] = detectFourYearProblems(input([chem]));
    expect(rest).toEqual([]);
    expect(problem).toMatchObject({
      kind: "unmatched-credit",
      severity: "info",
      id: "unmatched-credit:entry_chem",
      title: [{ kind: "text", text: "AP Chemistry came in as CHEM1XX" }],
      fix: null,
    });
    expect(problem?.detail[0]).toMatchObject({
      text: expect.stringContaining("a 100-level CHEM course"),
    });
    // Saying a course, or saying it's none, answers it; so does having no placeholder.
    for (const answered of [
      { ...chem, countsAs: "CHEM131" },
      { ...chem, countsAs: null },
      { ...chem, equivalentPattern: null },
    ])
      expect(detectFourYearProblems(input([answered]))).toEqual([]);
  });

  /** Problems other than a light semester, which a one-course test always has. */
  const about = (entries: FourYearEntry[]) =>
    detectFourYearProblems(input(entries)).filter(
      (p) => p.kind !== "light-semester",
    );

  it("lets credit that counts as a course meet prerequisites and repeat it", () => {
    const ap = aFourYearCreditEntry({
      id: "entry_ap",
      title: "INTRO PROGRAMMING",
      countsAs: "CMSC131",
    });
    const cs132 = course("132", "CMSC132", "202701");
    expect(about([ap, cs132])).toEqual([]);
    expect(about([{ ...ap, countsAs: null }, cs132])).toMatchObject([
      { kind: "prereq-order" },
    ]);
    expect(about([ap, course("131", "CMSC131", "202608")])).toMatchObject([
      {
        kind: "repeated-course",
        title: [
          { kind: "course", courseCode: "CMSC131" },
          { kind: "text", text: " is in Before UMD and Fall 2026" },
        ],
      },
    ]);
  });

  it("lets course info's Counts as meet prerequisites for a code Testudo dropped", () => {
    const honors = aFourYearEntry({
      id: "entry_h",
      code: "CMSC131H",
      term: "202601",
      credits: 4,
      details: { title: "Honors OOP", genEds: [], countsAs: "CMSC131" },
    });
    const cs132 = course("132", "CMSC132", "202701");
    expect(about([honors, cs132])).toEqual([]);
    const without = { ...honors, details: { title: "Honors OOP", genEds: [] } };
    expect(about([without, cs132])).toMatchObject([{ kind: "prereq-order" }]);
  });

  describe("not offered lately", () => {
    const ran = (offered: string[], listed: string[] = []) => {
      const recorded = new Set(["202401", ...recentSemesters("202705")]);
      const terms = new Set(offered);
      return {
        listed: new Set(["202701", ...listed]),
        recorded,
        now: "202701",
        courses: new Map([
          [
            "CMSC498A",
            {
              summary: offeringSummary({
                offered: terms,
                recorded,
                now: "202701",
              }),
              offered: terms,
            },
          ],
        ]),
      };
    };
    const lately = (offerings: FourYearOfferings | null, more = {}) =>
      detectFourYearProblems(
        input([course("498", "CMSC498A", "202708")], { offerings, ...more }),
      )
        .filter((p) => p.kind === "not-offered-lately")
        .map((p) => ({ title: p.title.at(-1), detail: p.detail.at(-1) }));

    it("says when it last was", () => {
      expect(recentSemesters("202705")).toEqual([
        "202701",
        "202608",
        "202601",
        "202508",
      ]);
      expect(lately(ran(["202401"]))).toEqual([
        {
          title: { kind: "text", text: " was last offered Spring 2024" },
          detail: {
            kind: "text",
            text: "Testudo hasn't listed it in the last 4 fall and spring semesters.",
          },
        },
      ]);
      expect(lately(ran(["202401"]), { latestTermId: null })).toEqual([]);
    });

    it("says nothing when the history has it in one of them", () => {
      // PSYC334: the course index alone starts at Summer 2026.
      expect(lately(ran(["202601", "202705"], ["202705"]))).toEqual([]);
      expect(lately(null)).toEqual([]);
    });

    it("never calls a term still to come the last one", () => {
      expect(lately(ran(["202401", "202705"], ["202705"]))).toEqual([
        {
          title: {
            kind: "text",
            text: " hasn't run lately in a fall or spring",
          },
          detail: {
            kind: "text",
            text: "Testudo lists it for Summer 2027, but not in the last 4 fall and spring semesters.",
          },
        },
      ]);
    });
  });

  it("applies fixes the way the reducer would", () => {
    const doc = aFourYear({
      entries: [course("a", "CMSC131"), course("b", "CMSC132")],
    });
    expect(
      applyFourYearFix(doc, {
        kind: "move",
        entryId: "entry_a",
        term: "202608",
        label: "Move",
      }).entries[0],
    ).toMatchObject({ term: "202608" });
    expect(
      applyFourYearFix(doc, {
        kind: "remove",
        entryId: "entry_a",
        label: "Remove",
      }).entries,
    ).toHaveLength(1);
  });
});

describe("courses in a term they usually aren't offered", () => {
  const spring = (years: number[]) => years.map((y) => `${y}01`);
  const fall = (years: number[]) => years.map((y) => `${y}08`);
  // Every fall and spring from Fall 2018 to Spring 2027 is on record but
  // Fall 2025 and Spring 2026, the history's gap.
  const recorded = new Set([
    ...fall([2018, 2019, 2020, 2021, 2022, 2023, 2024, 2026]),
    ...spring([2019, 2020, 2021, 2022, 2023, 2024, 2025, 2027]),
  ]);
  const listed = new Set(["202608", "202701"]);
  const ran = (terms: string[]) => {
    const offered = new Set(terms);
    return {
      summary: offeringSummary({ offered, recorded, now: "202701" }),
      offered,
    };
  };
  const offerings: FourYearOfferings = {
    listed,
    recorded,
    now: "202701",
    courses: new Map([
      // Spring only; it missed Spring 2023.
      ["CMSC452", ran(spring([2019, 2020, 2021, 2022, 2024, 2025, 2027]))],
      ["CMSC473", ran(fall([2021, 2022, 2023, 2024, 2026]))],
      ["CCJS453", ran(fall([2018, 2020, 2022, 2024, 2026]))],
      ["CMSC454", ran([...spring([2020, 2022, 2024, 2025, 2027]), "202208"])],
    ]),
  };
  const entries = (code: string, term: string) => [
    course("offered", code, term),
    // Full semesters around it, so a move makes no light semester.
    ...["202708", "202801", "202808"].flatMap((t) => [
      course(`a${t}`, "MATH140", t),
      course(`b${t}`, "MATH141", t),
      course(`c${t}`, "CMSC250", t),
    ]),
  ];
  const withOfferings = fourYearCourses([
    ...lookup.courses.values(),
    ...["CMSC452", "CMSC473", "CMSC454"].map((code) =>
      aCourseIndexEntry({ code, ...none }),
    ),
    aCourseIndexEntry({ code: "CCJS453", ...none }),
  ]);
  const about = (code: string, term: string) =>
    detectFourYearProblems(
      input(entries(code, term), { lookup: withOfferings, offerings }),
    ).filter((p) => p.kind === "unlikely-term");

  it("says a spring-only course in a fall is usually spring only, and moves it", () => {
    const [p, ...rest] = about("CMSC452", "202708");
    expect(rest).toEqual([]);
    expect(FourYearProblemSchema.parse(p)).toEqual(p);
    expect(p).toMatchObject({
      id: "unlikely-term:entry_offered",
      severity: "info",
      title: [
        { kind: "course", courseCode: "CMSC452" },
        { kind: "text", text: " is usually spring only" },
      ],
      detail: [
        {
          kind: "text",
          // Spring 2027 is listed, not over: it hasn't "last" run yet.
          text: "Offered in 7 of the 8 springs on record since 2019, and in no fall. Testudo lists it for Spring 2027. An estimate from past semesters, not a promise.",
        },
      ],
      fix: {
        kind: "move",
        entryId: "entry_offered",
        term: "202801",
        label: "Move CMSC452 to Spring 2028",
      },
    });
  });

  it("says an alternate-year course in its off year runs every other year", () => {
    const [p] = about("CCJS453", "202708");
    expect(p?.title).toEqual([
      { kind: "course", courseCode: "CCJS453" },
      { kind: "text", text: " runs every other fall" },
    ]);
    expect(p?.detail).toEqual([
      {
        kind: "text",
        text: "Testudo lists it for Fall 2026. Fall 2028 is likely; Fall 2027 isn't. An estimate from past semesters, not a promise.",
      },
    ]);
    expect(p?.fix).toMatchObject({ term: "202808" });
  });

  it("says a term Testudo lists doesn't have it, whatever the pattern", () => {
    const [p] = about("CMSC473", "202701");
    expect(p?.title).toEqual([
      { kind: "course", courseCode: "CMSC473" },
      { kind: "text", text: " isn't offered in Spring 2027" },
    ]);
    expect(p?.detail).toEqual([
      {
        kind: "text",
        text: "Testudo lists Spring 2027 without it. It's usually fall only.",
      },
    ]);
    expect(p?.fix).toMatchObject({ term: "202708" });
    // CMSC454 is in Spring 2027: nothing to say.
    expect(about("CMSC454", "202701")).toEqual([]);
  });

  it("says nothing in a term it's likely in, or with no season to go by", () => {
    expect(about("CMSC452", "202801")).toEqual([]);
    expect(about("CMSC473", "202708")).toEqual([]);
    // Mostly spring: the record isn't sure enough to warn about a fall.
    expect(about("CMSC454", "202708")).toEqual([]);
  });

  it("says a course you added to the semester in progress isn't in Testudo's list for it", () => {
    // Fall 2026 is listed and in progress; CMSC452 isn't in it.
    const [p] = about("CMSC452", "202608");
    expect(p?.title).toEqual([
      { kind: "course", courseCode: "CMSC452" },
      { kind: "text", text: " isn't offered in Fall 2026" },
    ]);
    // From the transcript, it's what you're taking: nothing to say.
    const imported = entries("CMSC452", "202608").map((e) =>
      e.id === "entry_offered" ? { ...e, source: "transcript" as const } : e,
    );
    expect(
      detectFourYearProblems(
        input(imported, { lookup: withOfferings, offerings }),
      ).filter((q) => q.kind === "unlikely-term"),
    ).toEqual([]);
  });

  it("says nothing about a done semester, or one in progress that has it", () => {
    expect(about("CMSC452", "202508")).toEqual([]);
    // CCJS453 is in Fall 2026's list.
    expect(about("CCJS453", "202608")).toEqual([]);
  });

  it("says nothing without the history", () => {
    expect(
      detectFourYearProblems(
        input(entries("CMSC452", "202708"), {
          lookup: withOfferings,
          offerings: null,
        }),
      ).filter((p) => p.kind === "unlikely-term"),
    ).toEqual([]);
  });

  it("offers no move that would leave the plan", () => {
    // Spring 2030 is the plan's last semester; Spring 2031 isn't in it.
    const [p] = about("CMSC452", "203008");
    expect(p?.fix).toBeNull();
  });
});
