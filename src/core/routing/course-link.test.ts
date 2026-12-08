import { describe, expect, it } from "vitest";
import {
  courseLocation,
  inPlan,
  planCourseLocation,
  planTabAt,
  scheduleCourseLocation,
  scheduleTabAt,
} from "./course-link";

describe("scheduleCourseLocation", () => {
  it("opens the course over Search in its term", () => {
    expect(scheduleCourseLocation("CMSC351", "202701")).toEqual({
      to: "/schedule/course/$code",
      params: { code: "CMSC351" },
      search: { tab: "search", term: "202701" },
    });
  });

  it("leaves the term to the scheduler when none is known", () => {
    expect(scheduleCourseLocation("CMSC351", null).search).toEqual({
      tab: "search",
    });
  });

  it("lands on a view below the top as a hash", () => {
    expect(scheduleCourseLocation("CMSC351", null, "grades").hash).toBe(
      "grades",
    );
    expect(scheduleCourseLocation("CMSC351", null, "about").hash).toBe("about");
    expect(scheduleCourseLocation("CMSC351", null, "instructors").hash).toBe(
      "instructors",
    );
    // Sections are where the panel starts.
    expect(
      scheduleCourseLocation("CMSC351", null, "sections"),
    ).not.toHaveProperty("hash");
  });
});

describe("planCourseLocation", () => {
  it("keeps the view under it, GenEd being Plan's own", () => {
    expect(planCourseLocation("CMSC351", "search")).toEqual({
      to: "/plan/course/$code",
      params: { code: "CMSC351" },
      search: { tab: "search" },
    });
    expect(planCourseLocation("CMSC351", "progress").search).toEqual({});
    expect(planCourseLocation("CMSC351", null).search).toEqual({});
  });
});

describe("inPlan", () => {
  it("knows Plan's paths from its look-alikes", () => {
    expect(inPlan("/plan")).toBe(true);
    expect(inPlan("/plan/search")).toBe(true);
    expect(inPlan("/plan/course/CMSC351")).toBe(true);
    expect(inPlan("/planner")).toBe(false);
    expect(inPlan("/schedule/course/CMSC351")).toBe(false);
  });
});

describe("planTabAt", () => {
  it("names the view a Plan path shows", () => {
    expect(planTabAt("/plan")).toBe("progress");
    expect(planTabAt("/plan/")).toBe("progress");
    expect(planTabAt("/plan/search")).toBe("search");
    expect(planTabAt("/plan/samples")).toBe("templates");
    expect(planTabAt("/plan/course/CMSC351")).toBeNull();
    expect(planTabAt("/chat")).toBeNull();
  });
});

describe("courseLocation", () => {
  it("opens a course where the page can act on it", () => {
    expect(courseLocation("CMSC351", "/plan/problems", "202701")).toEqual(
      planCourseLocation("CMSC351", "problems"),
    );
    expect(courseLocation("CMSC351", "/chat/CMSC351", "202701")).toEqual(
      scheduleCourseLocation("CMSC351", "202701"),
    );
    // A drill-in's path names no tab: Search, as from outside.
    expect(courseLocation("CMSC351", "/schedule/course/MATH140", null)).toEqual(
      scheduleCourseLocation("CMSC351", null),
    );
  });

  it("opens over Schedule's tab on screen, keeping its plan and term", () => {
    const at = courseLocation("CMSC351", "/schedule/problems", "202701");
    expect(at.to).toBe("/schedule/course/$code");
    expect(at.params).toEqual({ code: "CMSC351" });
    if (typeof at.search !== "function") throw new Error("not a function");
    expect(
      at.search({ term: "202608", planId: "p1", q: "graph", tab: "x" }),
    ).toEqual({ term: "202608", planId: "p1", tab: "problems" });
  });
});

describe("scheduleTabAt", () => {
  it("names the tab a Schedule path shows", () => {
    expect(scheduleTabAt("/schedule/search")).toBe("search");
    expect(scheduleTabAt("/schedule/courses/")).toBe("courses");
    expect(scheduleTabAt("/schedule/course/CMSC351")).toBeNull();
    expect(scheduleTabAt("/schedule")).toBeNull();
    expect(scheduleTabAt("/home")).toBeNull();
  });
});
