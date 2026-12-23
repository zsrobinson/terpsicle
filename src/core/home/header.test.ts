import { describe, expect, it } from "vitest";
import { aFourYear, aPlan, aPlanCourse, aPublishedCalendar } from "~/fixtures";
import { termTags, todayTerm } from "../catalog/term-tag";
import type { IsoDate, TermId } from "../schema";
import {
  homeStatusLine,
  homeTitle,
  isHomeEmpty,
  registeringTerm,
} from "./header";
import { termStartNote } from "./today";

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
  const spring = aPublishedCalendar({
    termId: "202701",
    classesStart: "2027-01-27",
    classesEnd: "2027-05-11",
  });

  it("counts the week of classes from the published calendar", () => {
    expect(homeStatusLine("2026-12-07", "202608", [fall])).toBe(
      "Week 15 of Fall 2026",
    );
    expect(homeStatusLine("2026-08-31", "202608", [fall])).toBe(
      "Week 1 of Fall 2026",
    );
  });

  it("says when its classes are over, and names it before its calendar loads", () => {
    expect(homeStatusLine("2026-12-15", "202608", [fall])).toBe(
      "Fall 2026 classes are over",
    );
    expect(homeStatusLine("2026-12-07", "202608", [])).toBe("Fall 2026");
  });

  it("says when a term still to start begins", () => {
    expect(homeStatusLine("2026-12-22", "202701", [fall, spring])).toBe(
      "Spring 2027 starts Wednesday, January 27",
    );
    expect(homeStatusLine("2026-12-22", "202701", [fall])).toBe("Spring 2027");
  });

  it("says when there's no term to name", () => {
    expect(homeStatusLine("2027-01-10", null, [])).toBe("Between semesters");
  });
});
