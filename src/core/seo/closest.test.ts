import { describe, expect, it } from "vitest";
import type { CourseSearchRow } from "../schema";
import { closestCourse, closestInstructor, pathParts } from "./closest";

const row = (code: string, title: string): CourseSearchRow =>
  [code, title, 4, 4, []] as CourseSearchRow;

const rows = [
  row("CMSC131", "Object-Oriented Programming I"),
  row("CMSC132", "Object-Oriented Programming II"),
  row("CMSC351", "Algorithms"),
  row("MATH140", "Calculus I"),
];

describe("pathParts", () => {
  it("decodes each part and drops empty and broken ones", () => {
    expect(pathParts("/schedule//course/CMSC%20131/")).toEqual([
      "schedule",
      "course",
      "CMSC 131",
    ]);
    expect(pathParts("/a/%E0%A4%A/b")).toEqual(["a", "b"]);
  });
});

describe("closestCourse", () => {
  it("finds a code in any case or punctuation, anywhere in the address", () => {
    expect(closestCourse("/courses/cmsc-351", rows)).toEqual({
      code: "CMSC351",
      title: "Algorithms",
    });
    expect(closestCourse("/schedule/course/math140/sections", rows)?.code).toBe(
      "MATH140",
    );
  });

  it("finds the one course a typo away", () => {
    expect(closestCourse("/schedule/course/CMSC3S1", rows)?.code).toBe(
      "CMSC351",
    );
    expect(closestCourse("/cmcs351", rows)?.code).toBe("CMSC351");
  });

  it("prefers an exact code to a near one", () => {
    expect(closestCourse("/cmsc13l/cmsc132", rows)?.code).toBe("CMSC132");
  });

  it("says nothing when a typo could be either of two courses", () => {
    expect(closestCourse("/schedule/course/CMSC13", rows)).toBeNull();
    expect(closestCourse("/schedule/course/CMSC13l", rows)).toBeNull();
  });

  it("says nothing for an address with no code in it", () => {
    expect(closestCourse("/schedule/nowhere", rows)).toBeNull();
    expect(closestCourse("/2026/12", rows)).toBeNull();
    expect(closestCourse("/", rows)).toBeNull();
  });
});

describe("closestInstructor", () => {
  const names: Record<string, string> = {
    kruskal: "Clyde Kruskal",
    goldman_aaron: "Aaron Goldman",
  };
  const known = (id: string) => names[id] ?? null;

  it("finds an instructor by the address's last part, in any case", () => {
    expect(closestInstructor("/professors/Kruskal", known)).toEqual({
      id: "kruskal",
      name: "Clyde Kruskal",
    });
  });

  it("reads a hyphen as PlanetTerp's underscore", () => {
    expect(closestInstructor("/prof/goldman-aaron", known)?.id).toBe(
      "goldman_aaron",
    );
  });

  it("says nothing for a name PlanetTerp doesn't list, or a course code", () => {
    expect(closestInstructor("/schedule/nowhere", known)).toBeNull();
    expect(closestInstructor("/x/cmsc351", () => "Someone")).toBeNull();
    expect(closestInstructor("/", known)).toBeNull();
  });
});
