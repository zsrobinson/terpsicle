import { describe, expect, it } from "vitest";
import type { PlanStats, WildcardReport } from "~/core/schema";
import {
  differenceLabel,
  freeDaysLabel,
  leadDifferences,
  leadWords,
  nothingFitsTitle,
  overlapSentence,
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
  it("names free days, else the days on campus, and the span", () => {
    expect(freeDaysLabel(["Tu", "F"], stats())).toBe("Tue, Fri off");
    expect(freeDaysLabel([], stats())).toBe("5 days");
    expect(spanLabel(stats())).toBe("9:30am–3:15pm");
  });

  it("spells out hybrid sections", () => {
    const d = { courseCode: "ENGL101", sectionCode: "9009", start: 750 };
    expect(differenceLabel({ ...d, days: "TuTh", onlineDays: "" })).toBe(
      "ENGL101 9009 TuTh 12:30pm",
    );
    expect(differenceLabel({ ...d, days: "Tu", onlineDays: "Th" })).toBe(
      "ENGL101 9009 Tu 12:30pm, Th online",
    );
    expect(differenceLabel({ ...d, days: "", onlineDays: "TuTh" })).toBe(
      "ENGL101 9009 TuTh 12:30pm online",
    );
    expect(
      differenceLabel({ ...d, days: "", onlineDays: "", start: null }),
    ).toBe("ENGL101 9009 online");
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

describe("leadDifferences", () => {
  const d = (courseCode: string, start: number | null, days = "TuTh") => ({
    courseCode,
    sectionCode: "0101",
    days,
    onlineDays: "",
    start,
  });

  it("leads with a course that moved, never one at the same time", () => {
    const lead = leadDifferences(
      [d("ENGL101", 600), d("CMSC330", 840)],
      [d("ENGL101", 600), d("CMSC330", 660)],
      new Set(),
    );
    expect(leadWords(lead)).toBe("CMSC330 TuTh 2pm");
  });

  it("says a time before online", () => {
    const lead = leadDifferences(
      [d("ENGL101", null, ""), d("CMSC330", 840)],
      [],
      new Set(),
    );
    expect(leadWords(lead)).toBe("CMSC330 TuTh 2pm");
  });

  it("never leads two rows with the same words while it can tell them apart", () => {
    const used = new Set<string>();
    const rows = [0, 1, 2].map(() =>
      leadWords(
        leadDifferences([d("ENGL101", 600), d("CMSC330", 840)], [], used),
      ),
    );
    expect(rows).toEqual([
      "ENGL101 TuTh 10am",
      "CMSC330 TuTh 2pm",
      "ENGL101 10am · CMSC330 2pm",
    ]);
  });
});
