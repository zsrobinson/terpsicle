import { describe, expect, it } from "vitest";
import { someGrades } from "~/fixtures";
import { filterReviews, gradeTerms, pickGrades, taughtIn } from "./demo-course";

const row = (termId: string, instructor: string) => ({
  termId,
  instructor,
  counts: someGrades(),
});
const course = {
  grades: [
    row("202601", "brandt"),
    row("202601", "okafor"),
    row("202508", "brandt"),
  ],
};
const students = (counts: readonly number[]) =>
  counts.reduce((sum, n) => sum + n, 0);
const EACH = students(someGrades());

describe("pickGrades", () => {
  it("sums everyone, and counts a term once", () => {
    const all = pickGrades(course, null, null);
    expect(students(all.counts)).toBe(3 * EACH);
    expect(all.terms).toBe(2);
  });

  it("narrows to an instructor, a term or both", () => {
    expect(students(pickGrades(course, "brandt", null).counts)).toBe(2 * EACH);
    expect(students(pickGrades(course, null, "202601").counts)).toBe(2 * EACH);
    expect(students(pickGrades(course, "brandt", "202508").counts)).toBe(EACH);
  });

  it("keeps an instructor and a term they didn't teach, with no grades", () => {
    const pick = pickGrades(course, "okafor", "202508");
    expect(pick).toMatchObject({
      instructor: "okafor",
      term: "202508",
      terms: 0,
      taught: false,
    });
    expect(students(pick.counts)).toBe(0);
    expect(pickGrades(course, "brandt", "202508").taught).toBe(true);
  });

  it("shows everyone for someone or some term it doesn't know", () => {
    const everyone = pickGrades(course, null, null);
    expect(pickGrades(course, "nobody", null)).toEqual(everyone);
    expect(pickGrades(course, null, "199908")).toEqual(everyone);
  });
});

it("taughtIn is whether an instructor has grades in a term", () => {
  expect(taughtIn(course, "brandt", "202508")).toBe(true);
  expect(taughtIn(course, "okafor", "202508")).toBe(false);
});

it("gradeTerms is each term once, newest first", () => {
  expect(gradeTerms(course)).toEqual(["202601", "202508"]);
});

describe("filterReviews", () => {
  const review = (
    instructorId: string,
    termId: string | null,
    rating: number,
    createdMonth: string,
  ) => ({ instructorId, termId, rating, createdMonth });
  const reviews = [
    review("brandt", "202508", 4, "2026-01"),
    review("okafor", "202601", 3.5, "2026-06"),
    review("brandt", null, 2.5, "2025-05"),
  ];
  const all = {
    instructor: null,
    term: null,
    rating: null,
    sort: "latest",
  } as const;

  it("puts the newest first", () => {
    expect(filterReviews(reviews, all).map((r) => r.createdMonth)).toEqual([
      "2026-06",
      "2026-01",
      "2025-05",
    ]);
  });

  it("filters by instructor, term and rating together", () => {
    const pick = (change: Partial<Parameters<typeof filterReviews>[1]>) =>
      filterReviews(reviews, { ...all, ...change }).map((r) => r.rating);
    expect(pick({ instructor: "brandt" })).toEqual([4, 2.5]);
    expect(pick({ term: "202601" })).toEqual([3.5]);
    expect(pick({ rating: "high" })).toEqual([4]);
    expect(pick({ rating: "middle" })).toEqual([3.5]);
    expect(pick({ rating: "low" })).toEqual([2.5]);
    expect(pick({ instructor: "okafor", rating: "low" })).toEqual([]);
  });
});
