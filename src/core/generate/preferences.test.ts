import { describe, expect, it } from "vitest";
import {
  DEFAULT_RANK_BY,
  type PlanStats,
  type RankBy,
  type ScoreBreakdown,
} from "../schema";
import {
  normalRankBy,
  preferenceMark,
  preferenceOf,
  rankByFor,
} from "./preferences";

const breakdown = (over: Partial<ScoreBreakdown> = {}): ScoreBreakdown => ({
  compact: 0.5,
  "fewer-days": 0.5,
  "later-starts": 0.5,
  "best-rated": 0.5,
  "higher-gpa": 0.5,
  "safest-seats": 0.5,
  ...over,
});

const stats = (over: Partial<PlanStats> = {}): PlanStats => ({
  credits: 12,
  daysOnCampus: 4,
  firstClass: 600,
  lastClass: 900,
  avgRating: 4.12,
  avgGpa: 3.214,
  fewestOpenSeats: 12,
  ...over,
});

describe("a result's words", () => {
  const says = (
    factor: Parameters<typeof preferenceMark>[0],
    score: number,
    over: Partial<PlanStats> = {},
  ) =>
    preferenceMark(factor, breakdown({ [factor]: score }), stats(over)).words;

  it("counts one seat as one", () => {
    expect(says("safest-seats", 0, { fewestOpenSeats: 1 })).toBe("1 seat left");
    expect(says("safest-seats", 0, { fewestOpenSeats: 2 })).toBe(
      "2 seats left",
    );
  });

  it("gives no average start to a schedule with no set times", () => {
    expect(says("later-starts", 1, { firstClass: null })).toBe("No set times");
    expect(says("later-starts", 1)).toBe("12pm+ avg start");
  });

  it("says when the gaps go past the scale's end", () => {
    expect(says("compact", 0)).toBe("20 hr+ gaps");
    expect(says("compact", 0.9)).toBe("2 hr gaps");
  });
});

describe("the one preference", () => {
  const weights = (over: Partial<Record<string, number>>): RankBy => ({
    preset: "custom",
    weights: {
      compact: 0,
      "fewer-days": 0,
      "later-starts": 0,
      "best-rated": 0,
      "higher-gpa": 0,
      "safest-seats": 0,
      ...over,
    },
  });

  it("reads a preset as its factor, and writes a factor as its preset", () => {
    expect(preferenceOf({ preset: "later-starts" })).toBe("later-starts");
    expect(rankByFor("best-rated")).toEqual({ preset: "best-rated" });
    expect(preferenceOf(rankByFor("safest-seats"))).toBe("safest-seats");
  });

  it("reads old weights as the heaviest factor, ties to the earlier one", () => {
    // A form saved when a chip could count double.
    expect(preferenceOf(weights({ compact: 0.5, "best-rated": 1 }))).toBe(
      "best-rated",
    );
    expect(
      preferenceOf(weights({ "later-starts": 0.5, "higher-gpa": 0.5 })),
    ).toBe("later-starts");
  });

  it("reads no weights at all as the default, compact days", () => {
    expect(preferenceOf(weights({}))).toBe("compact");
    expect(preferenceOf(DEFAULT_RANK_BY)).toBe("compact");
  });

  it("asks the generator for one factor, never weights", () => {
    expect(normalRankBy(weights({ "fewer-days": 1, compact: 0.5 }))).toEqual({
      preset: "fewer-days",
    });
    expect(normalRankBy({ preset: "higher-gpa" })).toEqual({
      preset: "higher-gpa",
    });
  });
});

describe("preferenceMark", () => {
  it("says each factor's value in plain words, with its 0–1 score", () => {
    const b = breakdown({ compact: 0.875, "later-starts": 0.625 });
    const s = stats();
    expect(preferenceMark("compact", b, s)).toEqual({
      score: 0.875,
      words: "2 hr 30 min gaps",
    });
    expect(preferenceMark("fewer-days", b, s).words).toBe("4 days");
    expect(preferenceMark("later-starts", b, s).words).toBe(
      "10:30am avg start",
    );
    expect(preferenceMark("best-rated", b, s).words).toBe("★ 4.1");
    expect(preferenceMark("higher-gpa", b, s).words).toBe("3.21 GPA");
    expect(preferenceMark("safest-seats", b, s).words).toBe("12 seats left");
  });

  it("says plainly when there's nothing to go on", () => {
    const s = stats({ avgRating: null, avgGpa: null, fewestOpenSeats: null });
    const b = breakdown();
    expect(preferenceMark("best-rated", b, s).words).toBe("No ratings");
    expect(preferenceMark("higher-gpa", b, s).words).toBe("No grades");
    expect(preferenceMark("safest-seats", b, s).words).toBe("Seats unknown");
    expect(
      preferenceMark("safest-seats", b, stats({ fewestOpenSeats: 0 })).words,
    ).toBe("A section is full");
    expect(preferenceMark("compact", breakdown({ compact: 1 }), s).words).toBe(
      "No gaps",
    );
    expect(
      preferenceMark("fewer-days", b, stats({ daysOnCampus: 1 })).words,
    ).toBe("1 day");
  });

  it("bounds the average start at the scale's ends", () => {
    const s = stats();
    expect(
      preferenceMark("later-starts", breakdown({ "later-starts": 0 }), s).words,
    ).toBe("8am avg start");
    expect(
      preferenceMark("later-starts", breakdown({ "later-starts": 1 }), s).words,
    ).toBe("12pm+ avg start");
  });
});
