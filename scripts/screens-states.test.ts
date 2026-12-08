import { describe, expect, it } from "vitest";
import {
  ACROSS_PRODUCTS_PROPS,
  FRAME_REGIONS,
  frameChanges,
} from "../e2e/screens/checks";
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

describe("frameChanges", () => {
  const box = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
  const frame = (account: ReturnType<typeof box> | null) => ({
    bar: box(0, 0, 1440, 49),
    start: box(12, 8, 420, 32),
    account,
  });

  it("finds nothing within a pixel's rounding", () => {
    expect(
      frameChanges(
        frame(box(1300, 8, 128, 32)),
        frame(box(1301, 8, 127, 32)),
        "first paint → settled",
      ),
    ).toEqual([]);
  });

  it("names the region and the numbers that moved", () => {
    const [finding, ...rest] = frameChanges(
      frame(box(1300, 8, 128, 32)),
      frame(box(1276, 8, 152, 32)),
      "first paint → settled",
    );
    expect(rest).toEqual([]);
    expect(finding).toEqual({
      check: "frame-same",
      element: FRAME_REGIONS.account,
      detail:
        "account changed x, w (first paint → settled: 1300,8 128×32 → 1276,8 152×32)",
    });
  });

  it("finds a region that appears or goes away", () => {
    expect(
      frameChanges(frame(null), frame(box(1300, 8, 128, 32)), "a → b").map(
        (f) => f.detail,
      ),
    ).toEqual(["account appeared (a → b: none → 1300,8 128×32)"]);
    expect(
      frameChanges(frame(box(1300, 8, 128, 32)), frame(null), "a → b").map(
        (f) => f.detail,
      ),
    ).toEqual(["account went away (a → b: 1300,8 128×32 → none)"]);
  });

  it("lets the start's width differ between products, and nothing else", () => {
    const schedule = frame(box(1300, 8, 128, 32));
    const plan = { ...schedule, start: box(12, 8, 404, 32) };
    expect(
      frameChanges(schedule, plan, "/schedule → /plan", ACROSS_PRODUCTS_PROPS),
    ).toEqual([]);
    expect(
      frameChanges(
        schedule,
        { ...plan, start: box(20, 8, 404, 32) },
        "/schedule → /plan",
        ACROSS_PRODUCTS_PROPS,
      ).map((f) => f.element),
    ).toEqual([FRAME_REGIONS.start]);
  });
});
