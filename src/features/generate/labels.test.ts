import { describe, expect, it } from "vitest";
import type { PlanStats, Problem, WildcardReport } from "~/core/schema";
import {
  classWhen,
  freeDaysLabel,
  nothingFitsTitle,
  optionWarnings,
  overlapSentence,
  problemCounts,
  problemsAgainst,
  spanLabel,
  unfitWildcardNote,
  wildcardNote,
} from "./labels";

const stats = (patch: Partial<PlanStats> = {}): PlanStats => ({
  credits: 14,
  daysOnCampus: 5,
  firstClass: 570,
  lastClass: 915,
  avgRating: null,
  avgGpa: null,
  fewestOpenSeats: null,
  ...patch,
});

describe("result labels", () => {
  it("counts problems and full sections without treating notes as problems", () => {
    const words = (...problems: Pick<Problem, "kind" | "severity">[]) =>
      optionWarnings(problemCounts(problems));
    expect(words()).toEqual([]);
    expect(words({ kind: "instructor-tba", severity: "info" })).toEqual([]);
    expect(words({ kind: "few-seats", severity: "warning" })).toEqual([
      "1 problem",
    ]);
    expect(
      words(
        { kind: "full", severity: "warning" },
        { kind: "full", severity: "warning" },
        { kind: "overlap", severity: "warning" },
        { kind: "instructor-tba", severity: "info" },
      ),
    ).toEqual(["2 full", "3 problems"]);
  });

  it("says an option's problems against the schedule it would join", () => {
    expect(problemsAgainst(1, 5, "Schedule A")).toBe("4 fewer than Schedule A");
    expect(problemsAgainst(0, 2, "Schedule A")).toBe("2 fewer than Schedule A");
    expect(problemsAgainst(2, 2, "Schedule A")).toBe("same as Schedule A");
    expect(problemsAgainst(0, 0, "Schedule A")).toBe("same as Schedule A");
    expect(problemsAgainst(3, 1, "Schedule A")).toBe("2 more than Schedule A");
  });

  it("names free days, else the days on campus, and the span", () => {
    expect(freeDaysLabel(["Tu", "F"], stats())).toBe("Tue, Fri off");
    expect(freeDaysLabel([], stats())).toBe("5 days");
    expect(spanLabel(stats())).toBe("9:30am–3:15pm");
  });

  it("says when a class meets, in person where it does", () => {
    const t = { courseCode: "ENGL101", sectionCode: "9009", start: 750 };
    expect(classWhen({ ...t, days: "TuTh", onlineDays: "" })).toBe(
      "TuTh 12:30pm",
    );
    // A hybrid's online day is in the result's details.
    expect(classWhen({ ...t, days: "Tu", onlineDays: "Th" })).toBe(
      "Tu 12:30pm",
    );
    expect(classWhen({ ...t, days: "", onlineDays: "TuTh" })).toBe(
      "TuTh 12:30pm online",
    );
    expect(classWhen({ ...t, days: "", onlineDays: "", start: null })).toBe(
      "online",
    );
    expect(
      classWhen({ ...t, days: "TuTh", onlineDays: "", numbered: true }),
    ).toBe("9009 TuTh 12:30pm");
  });
});

describe("wildcard notes", () => {
  const report = (patch: Partial<WildcardReport> = {}): WildcardReport => ({
    wildcard: "CMSC4XX",
    matched: 37,
    fit: 30,
    tried: 30,
    ...patch,
  });

  it("stays quiet when every fitting course was tried", () => {
    expect(wildcardNote(report(), "Spring 2027")).toBeNull();
  });

  it("says plainly when nothing matches or fits", () => {
    expect(
      wildcardNote(
        report({ wildcard: "ARTTXXX", matched: 0, fit: 0, tried: 0 }),
        "Spring 2027",
      ),
    ).toBe("Spring 2027 has no ARTT courses.");
    expect(wildcardNote(report({ fit: 0, tried: 0 }), "Spring 2027")).toBe(
      "None of the 37 CMSC 400-level courses fits your filters and required courses.",
    );
    expect(
      wildcardNote(report({ matched: 1, fit: 0, tried: 0 }), "Spring 2027"),
    ).toBe(
      "The one CMSC 400-level course doesn't fit your filters and required courses.",
    );
    expect(unfitWildcardNote(report({ wildcard: "gen-ed:DSHS" }))).toBe(
      "No DSHS course fits with the rest of your courses.",
    );
  });

  it("owns up to the cap", () => {
    expect(
      wildcardNote(
        report({ wildcard: "gen-ed:DSHS", matched: 420, fit: 408, tried: 40 }),
        "Spring 2027",
      ),
    ).toBe(
      "Tried the 40 most promising of 408 DSHS courses. Add filters to narrow them down.",
    );
  });
});

describe("nothingFitsTitle", () => {
  it("counts the courses every plan had to hold, in words up to ten", () => {
    expect(nothingFitsTitle(0)).toBe("No schedule fits.");
    expect(nothingFitsTitle(1)).toBe("No schedule fits that course.");
    expect(nothingFitsTitle(2)).toBe("No schedule fits both.");
    expect(nothingFitsTitle(5)).toBe("No schedule fits all five.");
    expect(nothingFitsTitle(10)).toBe("No schedule fits all ten.");
    expect(nothingFitsTitle(12)).toBe("No schedule fits all 12.");
  });

  it("names the two courses that can't share a week", () => {
    expect(overlapSentence(["CMSC351", "MATH240"])).toBe(
      "CMSC351 and MATH240 always overlap.",
    );
  });
});
