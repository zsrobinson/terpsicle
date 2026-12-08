import { describe, expect, it } from "vitest";
import { aFourYear, aPlan, aPlanCourse, aPublishedCalendar } from "~/fixtures";
import {
  homeStatusLine,
  homeTitle,
  isHomeEmpty,
  registeringTerm,
} from "./header";

// Home's header (docs/PRODUCT-MODEL.md §3, "/home"): the day as the title,
// the week of the term under it, and when Home is empty.

describe("homeTitle", () => {
  it("names the day in full", () => {
    expect(homeTitle("2026-12-07")).toBe("Monday, December 7");
    expect(homeTitle("2027-02-01")).toBe("Monday, February 1");
    expect(homeTitle("2026-09-26")).toBe("Saturday, September 26");
  });
});

describe("homeStatusLine", () => {
  const fall = aPublishedCalendar({
    termId: "202608",
    classesStart: "2026-08-31",
    classesEnd: "2026-12-11",
  });

  it("counts the week of classes from the published calendar", () => {
    expect(
      homeStatusLine("2026-12-07", { now: "202608", next: "202701" }, [fall]),
    ).toBe("Week 15 of Fall 2026");
    expect(
      homeStatusLine("2026-08-31", { now: "202608", next: "202701" }, [fall]),
    ).toBe("Week 1 of Fall 2026");
  });

  it("names the term around its classes, or before its calendar loads", () => {
    expect(
      homeStatusLine("2026-12-15", { now: "202608", next: "202701" }, [fall]),
    ).toBe("Fall 2026");
    expect(
      homeStatusLine("2026-12-07", { now: "202608", next: "202701" }, []),
    ).toBe("Fall 2026");
  });

  it("says when no term is in session", () => {
    expect(
      homeStatusLine("2027-01-10", { now: null, next: "202701" }, []),
    ).toBe("Between semesters");
  });
});

describe("registeringTerm", () => {
  it("is the next fall or spring, else the one in session", () => {
    expect(registeringTerm({ now: "202608", next: "202701" })).toBe("202701");
    expect(registeringTerm({ now: "202608", next: null })).toBe("202608");
    expect(registeringTerm({ now: null, next: null })).toBeNull();
  });
});

describe("isHomeEmpty", () => {
  it("is empty with no plan anywhere", () => {
    expect(isHomeEmpty({ plans: [], fourYear: null })).toBe(true);
    // A plan with nothing in it is no plan yet.
    expect(
      isHomeEmpty({ plans: [aPlan({ courses: [] })], fourYear: null }),
    ).toBe(true);
  });

  it("isn't, with a course in any term's plan or a four-year plan", () => {
    expect(
      isHomeEmpty({
        plans: [aPlan({ courses: [aPlanCourse()] })],
        fourYear: null,
      }),
    ).toBe(false);
    expect(isHomeEmpty({ plans: [], fourYear: aFourYear() })).toBe(false);
  });
});
