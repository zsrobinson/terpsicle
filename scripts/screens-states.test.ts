import { describe, expect, it } from "vitest";
import {
  ACROSS_PRODUCTS_PROPS,
  FRAME_REGIONS,
  frameChanges,
  repeatedFigures,
} from "../e2e/screens/checks";
import {
  SCREENS,
  type ScreenState,
  SIX_STATES_REQUIRED,
  STATE_WAIVERS,
  undeclaredStates,
} from "../e2e/screens/registry";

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

  it("leaves out a state a waiver says can't occur there", () => {
    const screens = [state("/c", "empty"), state("/c", "signed out")];
    expect(
      undeclaredStates(["/c"], screens, {
        "/c": { loading: "nothing to load", offline: "no network" },
      }),
    ).toEqual([{ route: "/c", missing: ["error", "full"] }]);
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

// docs/PRODUCT-MODEL.md §4.4 rule 10, hard: every product's front door
// declares all six states, or says why one can't occur there.
describe("the six states", () => {
  it("are declared for every product's front door", () => {
    expect(undeclaredStates(SIX_STATES_REQUIRED)).toEqual([]);
  });

  it("are waived only for routes the registry has, and never all of them", () => {
    const routes = new Set(SCREENS.map((s) => s.route));
    for (const [route, waived] of Object.entries(STATE_WAIVERS)) {
      expect(routes, `${route} is waived but never captured`).toContain(route);
      expect(Object.keys(waived).length).toBeLessThan(6);
      for (const reason of Object.values(waived))
        expect(reason?.trim(), `${route}: a waiver says why`).toBeTruthy();
    }
  });

  it("names each state once within its route", () => {
    const names = SCREENS.map((s) => `${s.route} · ${s.state}`);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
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

describe("repeatedFigures", () => {
  const shown = (label: string, text: string) => ({
    label,
    text,
    element: `dd[data-figure="${label}"]`,
  });

  it("finds nothing when each figure has one home", () => {
    expect(
      repeatedFigures([
        shown("Credits", "104 of 120"),
        shown("GPA", "3.42"),
        shown("Credits by kind", "98 earned · 6 in progress"),
      ]),
    ).toEqual([]);
  });

  it("names a figure shown twice, agreeing or not", () => {
    const found = repeatedFigures([
      shown("Credits", "104 of 120"),
      shown("GPA", "3.42"),
      shown("Credits", "104 of 120 credits"),
    ]);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ check: "repeat" });
    expect(found[0]?.detail).toContain("Credits shows 2 times");
    expect(found[0]?.element).toContain('"104 of 120 credits"');
  });
});
