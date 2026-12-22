import { describe, expect, it } from "vitest";
import { NOT_FOUND_PATH } from "./routing";
import { TAB_IDS, tabBarAt } from "./tab-bar";

describe("tabBarAt", () => {
  it("names the tab you're on: Home, then four products", () => {
    expect(tabBarAt("/home")).toEqual({ current: "home" });
    expect(tabBarAt("/schedule")).toEqual({ current: "schedule" });
    expect(tabBarAt("/schedule/course/CMSC351")).toEqual({
      current: "schedule",
    });
    expect(tabBarAt("/chat/")).toEqual({ current: "chat" });
    expect(tabBarAt("/plan/search")).toEqual({ current: "plan" });
    expect(tabBarAt("/plan/course/CMSC351")).toEqual({ current: "plan" });
    expect(tabBarAt("/plan/shared")).toEqual({ current: "plan" });
    expect(tabBarAt("/todo")).toEqual({ current: "todo" });
  });

  it("shows the bar with no tab current on Settings and Reviews' pages", () => {
    expect(tabBarAt("/settings")).toEqual({ current: null });
    expect(tabBarAt("/settings/notifications")).toEqual({ current: null });
    expect(tabBarAt("/reviews")).toEqual({ current: null });
    expect(tabBarAt("/reviews/cmsc351")).toEqual({ current: null });
  });

  it("keeps it on a missing page, with no tab current", () => {
    expect(tabBarAt(NOT_FOUND_PATH)).toEqual({ current: null });
  });

  it("leaves it off the marketing page, sign-in, admin and the site's own pages", () => {
    for (const path of [
      "/",
      "/signin",
      "/auth/callback",
      "/admin",
      "/admin/kit",
      "/privacy",
      "/homework",
      "/scheduler",
      "/reviewsx",
    ])
      expect(tabBarAt(path)).toBeNull();
  });

  it("keeps Home first and the products in color order, Reviews in a course's details", () => {
    expect(TAB_IDS).toEqual(["home", "schedule", "chat", "plan", "todo"]);
  });
});
