import { describe, expect, it } from "vitest";
import { type ScreenState, undeclaredStates } from "../e2e/screens/registry";

const state = (route: string, kind: ScreenState["kind"]): ScreenState => ({
  route,
  state: kind,
  kind,
  path: route,
});

describe("undeclaredStates", () => {
  it("lists the model states a route's kinds don't declare", () => {
    const screens = [
      state("/a", "empty"),
      state("/a", "long names"),
      state("/a", "filled"),
    ];
    expect(undeclaredStates(["/a"], screens)).toEqual([
      { route: "/a", missing: ["loading", "error", "signed out", "offline"] },
    ]);
  });

  it("lists a route once, however often it ran", () => {
    const screens = (
      ["empty", "error", "signed out", "long names"] as const
    ).map((kind) => state("/b", kind));
    expect(undeclaredStates(["/b", "/b"], screens)).toEqual([
      { route: "/b", missing: ["loading", "offline"] },
    ]);
  });
});
