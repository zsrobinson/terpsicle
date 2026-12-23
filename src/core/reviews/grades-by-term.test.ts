import { expect, it } from "vitest";
import { someGrades } from "~/fixtures";
import { gradesInTerm, gradeTerms } from "./grades-by-term";

const row = (termId: string, instructorId: string) => ({
  termId,
  instructorId,
  counts: someGrades(),
});
const rows = [
  row("202508", "brandt"),
  row("202601", "brandt"),
  row("202601", "okafor"),
];
const students = (counts: readonly number[] | null) =>
  counts?.reduce((sum, n) => sum + n, 0) ?? null;
const EACH = students(someGrades()) ?? 0;

it("lists each term once, newest first", () => {
  expect(gradeTerms(rows)).toEqual(["202601", "202508"]);
});

it("sums everyone who taught in a term, and knows a term with nobody", () => {
  expect(students(gradesInTerm(rows, "202601"))).toBe(2 * EACH);
  expect(students(gradesInTerm(rows, "202508"))).toBe(EACH);
  expect(gradesInTerm(rows, "202401")).toBeNull();
});
