import { describe, expect, it } from "vitest";
import {
  chatTabTitle,
  courseName,
  planTitle,
  scheduleTitle,
  tabTitle,
} from "./tab-title";

describe("tabTitle", () => {
  it("puts the page first and the site last", () => {
    expect(tabTitle("Account", "Settings")).toBe(
      "Account · Settings · Terpsicle",
    );
    expect(tabTitle("Privacy")).toBe("Privacy · Terpsicle");
  });

  it("leaves out what isn't known, and what only repeats", () => {
    expect(tabTitle("Search", null)).toBe("Search · Terpsicle");
    expect(tabTitle("", " ", undefined)).toBe("Terpsicle");
    expect(tabTitle("Schedule", "Schedule")).toBe("Schedule · Terpsicle");
  });
});

describe("courseName", () => {
  it("is the code, with its title once there is one", () => {
    expect(courseName("CMSC351", "Algorithms")).toBe("CMSC351 Algorithms");
    expect(courseName("CMSC351", null)).toBe("CMSC351");
  });
});

describe("scheduleTitle", () => {
  const schedule = "Schedule A";
  const term = "Spring 2027";

  it("names the schedule and its term on Courses", () => {
    expect(scheduleTitle({ schedule, term })).toBe(
      "Schedule A · Spring 2027 · Terpsicle",
    );
    expect(scheduleTitle({ schedule: "Shared schedule", term })).toBe(
      "Shared schedule · Spring 2027 · Terpsicle",
    );
  });

  it("names the open tool over the schedule it works on", () => {
    expect(scheduleTitle({ tool: "Problems", schedule, term })).toBe(
      "Problems · Schedule A · Terpsicle",
    );
  });

  it("names an open drill-in, whatever is under it", () => {
    const drill = courseName("CMSC351", "Algorithms");
    expect(scheduleTitle({ drill, tool: "Search", schedule, term })).toBe(
      "CMSC351 Algorithms · Schedule · Terpsicle",
    );
  });

  it("says Schedule until this browser's own names are read", () => {
    expect(scheduleTitle({})).toBe("Schedule · Terpsicle");
    expect(scheduleTitle({ term })).toBe("Schedule · Spring 2027 · Terpsicle");
    expect(scheduleTitle({ tool: "Search" })).toBe(
      "Search · Schedule · Terpsicle",
    );
  });
});

describe("planTitle", () => {
  it("names the plan, its tools and an open course the same way", () => {
    const plan = "My plan";
    expect(planTitle({ plan })).toBe("My plan · Plan · Terpsicle");
    expect(planTitle({ plan, tool: "Search" })).toBe(
      "Search · My plan · Terpsicle",
    );
    expect(planTitle({ plan, tool: "Search", drill: "MATH140" })).toBe(
      "MATH140 · Plan · Terpsicle",
    );
    expect(planTitle({})).toBe("Plan · Terpsicle");
    expect(planTitle({ tool: "Problems" })).toBe("Problems · Plan · Terpsicle");
  });
});

describe("chatTabTitle", () => {
  it("names the course in its room, like the other products' titles", () => {
    expect(chatTabTitle("CMSC351")).toBe("CMSC351 chat · Terpsicle");
  });

  it("is Chat on the list", () => {
    expect(chatTabTitle(null)).toBe("Chat · Terpsicle");
  });

  it("puts the unread count first, and only when there is one", () => {
    expect(chatTabTitle("CMSC351", 3)).toBe("(3) CMSC351 chat · Terpsicle");
    expect(chatTabTitle(null, 1)).toBe("(1) Chat · Terpsicle");
    expect(chatTabTitle(null, 0)).toBe("Chat · Terpsicle");
  });
});
