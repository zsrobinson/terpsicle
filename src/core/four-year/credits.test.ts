import { describe, expect, it } from "vitest";
import {
  aCourseIndexEntry,
  aFourYear,
  aFourYearCreditEntry,
  aFourYearEntry,
  aFourYearWildcardEntry,
} from "~/fixtures";
import {
  fourYearCourses,
  isRepeatable,
  isUnknownCourse,
} from "./course-lookup";
import {
  CREDITS_GOAL_TOOLTIP,
  columnCreditsLabel,
  columnSummary,
  countedEntries,
  creditSegments,
  creditsHeadline,
  creditsKnown,
  creditTotals,
  entryCredits,
  supersededAttempts,
} from "./credits";
import { statusAround } from "./test-helpers";

const lookup = fourYearCourses([
  aCourseIndexEntry({ code: "CMSC131", credits: { min: 4, max: 4 } }),
  aCourseIndexEntry({ code: "CMSC351" }),
  aCourseIndexEntry({ code: "CMSC389T", credits: { min: 1, max: 3 } }),
  aCourseIndexEntry({
    code: "IDEA258",
    restriction: "Must have permission. Repeatable to 6 credits.",
  }),
]);
// Fall 2026 is in progress: Spring 2026 is done, Spring 2027 planned.
const statusOf = statusAround("202608");

describe("course lookup", () => {
  it("knows a code is unknown only once its department loaded", () => {
    expect(isUnknownCourse(lookup, "CMSC999")).toBe(true);
    expect(isUnknownCourse(lookup, "HIST200")).toBe(false);
    const withHist = fourYearCourses([], ["HIST"]);
    expect(isUnknownCourse(withHist, "HIST200")).toBe(true);
  });

  it("reads repeatable courses from the sentences the index keeps", () => {
    expect(isRepeatable(aCourseIndexEntry())).toBe(false);
    expect(
      isRepeatable(
        aCourseIndexEntry({
          prerequisite: "Permission of ARHU. Repeatable to 6 credits.",
        }),
      ),
    ).toBe(true);
  });
});

describe("entryCredits", () => {
  it("uses the index, the entry's own credits, or 0 until its department loads", () => {
    expect(entryCredits(aFourYearEntry({ code: "CMSC131" }), lookup)).toBe(4);
    expect(entryCredits(aFourYearEntry({ code: "CMSC389T" }), lookup)).toBe(1);
    expect(
      entryCredits(aFourYearEntry({ code: "CMSC389T", credits: 3 }), lookup),
    ).toBe(3);
    expect(entryCredits(aFourYearEntry({ code: "HIST200" }), lookup)).toBe(0);
    expect(entryCredits(aFourYearWildcardEntry({ credits: 4 }), lookup)).toBe(
      4,
    );
    expect(entryCredits(aFourYearCreditEntry(), lookup)).toBe(4);
  });
});

describe("creditsKnown, with a department that failed", () => {
  it("stops waiting on it: no answer is coming", () => {
    const entries = [aFourYearEntry({ code: "MATH140", credits: null })];
    expect(creditsKnown(entries, lookup)).toBe(false);
    expect(creditsKnown(entries, lookup, new Set(["MATH"]))).toBe(true);
  });
});

describe("creditsKnown", () => {
  it("waits on a course whose department hasn't loaded, and nothing else", () => {
    expect(
      creditsKnown(
        [
          aFourYearEntry({ code: "CMSC131" }),
          aFourYearWildcardEntry(),
          aFourYearCreditEntry(),
        ],
        lookup,
      ),
    ).toBe(true);
    expect(creditsKnown([aFourYearEntry({ code: "HIST200" })], lookup)).toBe(
      false,
    );
    // Its own credits don't wait on the index.
    expect(
      creditsKnown([aFourYearEntry({ code: "HIST200", credits: 3 })], lookup),
    ).toBe(true);
    // Loaded, and not in it: 0 credits for good.
    expect(creditsKnown([aFourYearEntry({ code: "CMSC999" })], lookup)).toBe(
      true,
    );
    expect(creditsKnown([], fourYearCourses([]))).toBe(true);
  });
});

describe("creditTotals", () => {
  it("splits earned, in progress and planned; Before UMD is earned", () => {
    const doc = aFourYear({
      entries: [
        aFourYearCreditEntry({ id: "entry_ap" }),
        aFourYearEntry({ id: "entry_131", term: "202601", code: "CMSC131" }),
        aFourYearEntry({ id: "entry_351", term: "202608" }),
        aFourYearWildcardEntry({ id: "entry_4xx", term: "202701" }),
      ],
    });
    expect(creditTotals(doc, lookup, statusOf)).toEqual({
      earned: 8,
      inProgress: 3,
      planned: 3,
      total: 14,
    });
  });

  it("counts a course once under two codes Testudo cross-lists", () => {
    const listed = fourYearCourses([
      aCourseIndexEntry({ code: "AMSC460", crossListings: ["CMSC460"] }),
      aCourseIndexEntry({ code: "CMSC460", crossListings: ["AMSC460"] }),
    ]);
    const doc = aFourYear({
      entries: [
        aFourYearEntry({ id: "entry_a", code: "AMSC460", term: "202708" }),
        aFourYearEntry({ id: "entry_c", code: "CMSC460", term: "202801" }),
      ],
    });
    expect(supersededAttempts(doc, listed)).toEqual(new Set(["entry_a"]));
  });

  it("leaves out an F, and counts a course taken twice once, the later attempt", () => {
    const doc = aFourYear({
      entries: [
        aFourYearEntry({ id: "entry_first", term: "202601", code: "CMSC131" }),
        aFourYearEntry({ id: "entry_again", term: "202608", code: "CMSC131" }),
        aFourYearEntry({ id: "entry_failed", term: "202601" }),
      ],
      grades: { entry_first: "B", entry_failed: "F" },
    });
    expect(supersededAttempts(doc, lookup)).toEqual(new Set(["entry_first"]));
    expect(countedEntries(doc, lookup, statusOf).map((e) => e.id)).toEqual([
      "entry_again",
    ]);
    expect(creditTotals(doc, lookup, statusOf)).toMatchObject({
      earned: 0,
      inProgress: 4,
      total: 4,
    });
  });

  it("keeps a course you've taken over a planned repeat of it", () => {
    // A sample plan's CMSC131 in Spring 2027, after a transcript that has it.
    const doc = aFourYear({
      entries: [
        aFourYearEntry({ id: "entry_taken", term: "202601", code: "CMSC131" }),
        aFourYearEntry({ id: "entry_now", term: "202608", code: "CMSC351" }),
        aFourYearEntry({ id: "entry_again", term: "202701", code: "CMSC131" }),
        aFourYearEntry({ id: "entry_also", term: "202701", code: "CMSC351" }),
      ],
      grades: { entry_taken: "B" },
    });
    expect(supersededAttempts(doc, lookup, statusOf)).toEqual(
      new Set(["entry_again", "entry_also"]),
    );
    // The two you have count; the planned copies don't count again.
    expect(creditTotals(doc, lookup, statusOf)).toMatchObject({
      earned: 4,
      inProgress: 3,
      planned: 0,
    });
    // A planned retake of a course that earned nothing is the one that counts.
    const failed = { ...doc, grades: { entry_taken: "F" as const } };
    expect(supersededAttempts(failed, lookup, statusOf)).toEqual(
      new Set(["entry_taken", "entry_also"]),
    );
  });

  it("keeps a course you passed over a finished retake that earned nothing", () => {
    for (const grade of ["F", "AUD"] as const) {
      const doc = aFourYear({
        entries: [
          aFourYearEntry({ id: "entry_d", term: "202508", code: "CMSC131" }),
          aFourYearEntry({ id: "entry_re", term: "202601", code: "CMSC131" }),
        ],
        grades: { entry_d: "D", entry_re: grade },
      });
      expect(supersededAttempts(doc, lookup, statusOf)).toEqual(
        new Set(["entry_re"]),
      );
      expect(creditTotals(doc, lookup, statusOf).earned).toBe(4);
      // A retake that earned credit still replaces the first attempt.
      const passed = {
        ...doc,
        grades: { entry_d: "D", entry_re: "B" } as const,
      };
      expect(supersededAttempts(passed, lookup, statusOf)).toEqual(
        new Set(["entry_d"]),
      );
    }
  });

  it("counts an F for nothing while its semester's still in progress, and the planned retake instead", () => {
    const doc = aFourYear({
      entries: [
        aFourYearEntry({ id: "entry_now", term: "202608", code: "CMSC131" }),
        aFourYearEntry({ id: "entry_also", term: "202608", code: "CMSC351" }),
        aFourYearEntry({ id: "entry_re", term: "202701", code: "CMSC131" }),
      ],
      grades: { entry_now: "F", entry_also: "F" },
    });
    expect(supersededAttempts(doc, lookup, statusOf)).toEqual(
      new Set(["entry_now"]),
    );
    expect(creditTotals(doc, lookup, statusOf)).toMatchObject({
      inProgress: 0,
      planned: 4,
    });
    // Failing the retake doesn't take away the attempt you passed.
    const passed = aFourYear({
      entries: [
        aFourYearEntry({ id: "entry_d", term: "202601", code: "CMSC131" }),
        aFourYearEntry({ id: "entry_now", term: "202608", code: "CMSC131" }),
      ],
      grades: { entry_d: "D", entry_now: "F" },
    });
    expect(creditTotals(passed, lookup, statusOf)).toMatchObject({
      earned: 4,
      inProgress: 0,
    });
    // A grade typed on a planned course is a guess: it still counts.
    const guess = { ...doc, grades: { entry_re: "F" as const } };
    expect(
      countedEntries(guess, lookup, statusAround("202601")).map((e) => e.id),
    ).toContain("entry_re");
  });

  it("counts credit that counts as a course once, when the course is taken again", () => {
    const ap = aFourYearCreditEntry({ id: "entry_ap", countsAs: "CMSC131" });
    const doc = aFourYear({
      entries: [
        ap,
        aFourYearEntry({ id: "entry_umd", term: "202601", code: "CMSC131" }),
        aFourYearCreditEntry({ id: "entry_plain", countsAs: null }),
      ],
    });
    expect(supersededAttempts(doc, lookup)).toEqual(new Set(["entry_ap"]));
    expect(creditTotals(doc, lookup, statusOf).earned).toBe(8);
    expect(
      creditTotals(aFourYear({ entries: [ap] }), lookup, statusOf).earned,
    ).toBe(4);
  });

  it("keeps credit that counts as a course over a planned course it repeats", () => {
    const doc = aFourYear({
      entries: [
        aFourYearCreditEntry({ id: "entry_ap", countsAs: "CMSC131" }),
        aFourYearEntry({ id: "entry_later", term: "202701", code: "CMSC131" }),
      ],
    });
    expect(supersededAttempts(doc, lookup, statusOf)).toEqual(
      new Set(["entry_later"]),
    );
  });

  it("counts every attempt at a repeatable course", () => {
    const doc = aFourYear({
      entries: [
        aFourYearEntry({ id: "entry_one", term: "202601", code: "IDEA258" }),
        aFourYearEntry({ id: "entry_two", term: "202701", code: "IDEA258" }),
      ],
    });
    expect(creditTotals(doc, lookup, statusOf).total).toBe(6);
  });

  it("says it against 120, with the tooltip's caveat", () => {
    expect(creditsHeadline({ total: 99 })).toBe("99 of 120 credits");
    expect(CREDITS_GOAL_TOOLTIP).toContain("degree audit");
  });
});

describe("columns", () => {
  it("counts every block in a column at its credits", () => {
    const doc = aFourYear({
      entries: [
        aFourYearEntry({ id: "entry_131", code: "CMSC131" }),
        aFourYearEntry({ id: "entry_351" }),
        aFourYearWildcardEntry(),
      ],
    });
    const summary = columnSummary(doc, "202701", lookup);
    expect(summary).toEqual({ entries: 3, credits: 10, creditsMax: 10 });
    expect(columnCreditsLabel(summary)).toBe("10 credits");
    expect(columnCreditsLabel({ credits: 1, creditsMax: 1 })).toBe("1 credit");
  });

  it("says a range while a variable-credit course has no credits picked", () => {
    // CMSC389T is 1–3 credits in Testudo.
    const unset = aFourYear({
      entries: [
        aFourYearEntry({ id: "entry_131", code: "CMSC131" }),
        aFourYearEntry({ id: "entry_389", code: "CMSC389T" }),
      ],
    });
    const summary = columnSummary(unset, "202701", lookup);
    expect(summary).toEqual({ entries: 2, credits: 5, creditsMax: 7 });
    expect(columnCreditsLabel(summary)).toBe("5–7 credits");
    const picked = aFourYear({
      entries: [
        aFourYearEntry({ id: "entry_131", code: "CMSC131" }),
        aFourYearEntry({ id: "entry_389", code: "CMSC389T", credits: 2 }),
      ],
    });
    expect(columnCreditsLabel(columnSummary(picked, "202701", lookup))).toBe(
      "6 credits",
    );
  });
});

describe("creditSegments", () => {
  it("shares the 120 between what's complete, in progress and planned", () => {
    expect(
      creditSegments({ earned: 30, inProgress: 15, planned: 60, total: 105 }),
    ).toEqual([
      { status: "done", credits: 30, share: 0.25 },
      { status: "in-progress", credits: 15, share: 0.125 },
      { status: "planned", credits: 60, share: 0.5 },
    ]);
  });

  it("leaves out a state with no credits, and never runs past the end", () => {
    const segments = creditSegments({
      earned: 0,
      inProgress: 0,
      planned: 130,
      total: 130,
    });
    expect(segments).toEqual([{ status: "planned", credits: 130, share: 1 }]);
    expect(
      creditSegments({ earned: 0, inProgress: 0, planned: 0, total: 0 }),
    ).toEqual([]);
  });
});
