import { describe, expect, it } from "vitest";
import { type Place, placeState, scrollKeyOf, topLevelOf } from "./last-place";

const place: Place = {
  pathname: "/plan",
  search: {},
  href: "/plan",
  key: "k-plan",
};

describe("scrollKeyOf", () => {
  it("is the entry's own key, as the router's default is", () => {
    expect(scrollKeyOf({ href: "/plan", state: { __TSR_key: "k9" } })).toBe(
      "k9",
    );
    expect(scrollKeyOf({ href: "/plan", state: null })).toBe("/plan");
  });

  it("is the place's key on the entry a tab returned to it with", () => {
    expect(
      scrollKeyOf({
        href: "/plan",
        state: { __TSR_key: "k9", ...placeState(place) },
      }),
    ).toBe("k-plan");
  });

  it("is the entry's own again at another address, which carried the state on", () => {
    expect(
      scrollKeyOf({
        href: "/plan/search",
        state: { __TSR_key: "k10", ...placeState(place) },
      }),
    ).toBe("k10");
  });
});

describe("topLevelOf", () => {
  it("is Plan's view you're over, with nothing open over it and its filters kept", () => {
    expect(topLevelOf("plan", "/plan/search", { q: "cmsc" })).toBeNull();
    expect(topLevelOf("plan", "/plan", {})).toBeNull();
    expect(
      topLevelOf("plan", "/plan/course/CMSC351", { tab: "search", q: "cmsc" }),
    ).toEqual({ pathname: "/plan/search", search: { q: "cmsc" } });
    expect(topLevelOf("plan", "/plan/course/CMSC351", {})).toEqual({
      pathname: "/plan",
      search: {},
    });
    expect(
      topLevelOf("plan", "/plan/problems", {
        credit: "c1",
        semester: "202608",
      }),
    ).toEqual({ pathname: "/plan/problems", search: { semester: "202608" } });
  });

  it("is a product's own page, without its filters", () => {
    expect(topLevelOf("reviews", "/reviews/demo", { term: "202601" })).toEqual({
      pathname: "/reviews",
      search: {},
    });
    expect(topLevelOf("todo", "/todo", { course: "CMSC330" })).toEqual({
      pathname: "/todo",
      search: {},
    });
    expect(topLevelOf("plan", "/plan/course/CMSC330", {})).toEqual({
      pathname: "/plan",
      search: {},
    });
  });

  it("is nothing where you are already: the tab scrolls to the top", () => {
    expect(topLevelOf("plan", "/plan", {})).toBeNull();
    expect(
      topLevelOf("schedule", "/schedule/search", { q: "cmsc" }),
    ).toBeNull();
    expect(topLevelOf("schedule", "/schedule", {})).toBeNull();
  });

  it("in Schedule is the rail tab under a drill-in, its term and plan kept", () => {
    expect(
      topLevelOf("schedule", "/schedule/course/CMSC330", {
        tab: "search",
        term: "202701",
        planId: "plan_a",
        detailsTab: "grades",
      }),
    ).toEqual({
      pathname: "/schedule/search",
      search: { term: "202701", planId: "plan_a" },
    });
    expect(topLevelOf("schedule", "/schedule/walk-settings", {})).toEqual({
      pathname: "/schedule/courses",
      search: {},
    });
  });
});
