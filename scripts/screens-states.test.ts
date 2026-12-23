import { describe, expect, it } from "vitest";
import {
  ACROSS_PRODUCTS_PROPS,
  type BarFrame,
  FRAME_REGIONS,
  frameChanges,
  repeatedFigures,
  shiftFrames,
  undersizedFields,
  wrongCursors,
  wrongFocus,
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

describe("wrongCursors", () => {
  it("names what you can press without the pointer, and what's off with it", () => {
    const found = wrongCursors([
      { element: 'button "Add"', cursor: "pointer", off: false },
      { element: 'li "CMSC351"', cursor: "auto", off: false },
      { element: 'button "Save"', cursor: "not-allowed", off: true },
      { element: 'button "Send"', cursor: "pointer", off: true },
      { element: 'button "Join"', cursor: "auto", off: true },
      // Picked on purpose: a drag's grab, the sidebar's edge, a block drawn.
      { element: 'li "MATH140"', cursor: "grab", off: false },
      { element: 'div "Sidebar width"', cursor: "col-resize", off: false },
      { element: 'div "Calendar"', cursor: "crosshair", off: false },
    ]);
    expect(found.map((f) => f.element)).toEqual([
      'li "CMSC351"',
      'button "Send"',
      'button "Join"',
    ]);
    expect(found[0]).toMatchObject({ check: "cursor" });
  });
});

describe("wrongFocus", () => {
  const ring = (on: "self" | "row", contrast = 3.4) => ({
    on,
    kind: "ring" as const,
    detail: "outline 1px",
    contrast,
  });
  const fill = { on: "row" as const, kind: "fill" as const, detail: "gray" };
  const stop = { unseen: false, row: false };

  it("names a stop with no ring or out of sight, and a row ringed round its words", () => {
    const found = wrongFocus([
      { ...stop, element: 'button "Share"', marks: [ring("self")] },
      { ...stop, element: 'button "CMSC351"', row: true, marks: [ring("row")] },
      // A fill alone is a hover's look: it doesn't say where the keyboard is.
      { ...stop, element: 'div "Avg GPA"', marks: [fill] },
      { ...stop, element: 'li "CMSC330"', row: true, marks: [ring("self")] },
      { ...stop, element: "span", unseen: true, marks: [ring("self")] },
    ]);
    expect(found.map((f) => f.element)).toEqual([
      'div "Avg GPA"',
      'li "CMSC330"',
      "span",
    ]);
    expect(found[0]).toMatchObject({ check: "focus" });
  });

  it("names a ring that's there but the color of what it's on", () => {
    const found = wrongFocus([
      { ...stop, element: 'a "Privacy"', marks: [ring("self", 1.02)] },
      // The halo's faint; the line beside it is what's seen.
      {
        ...stop,
        element: 'button "Share"',
        marks: [ring("self", 1.4), ring("self")],
      },
    ]);
    expect(found.map((f) => f.element)).toEqual(['a "Privacy"']);
    expect(found[0]?.detail).toContain("1.0:1");
  });
});

describe("undersizedFields", () => {
  it("names each field iOS would zoom into, and passes 16px ones", () => {
    const found = undersizedFields([
      { tag: "input", type: "search", name: "Search courses", size: 14 },
      { tag: "textarea", name: "Message Everyone", size: 15.5 },
      { tag: "select", name: "Term", size: 12 },
      { tag: "input", type: "text", name: "Schedule name", size: 16 },
    ]);
    expect(found.map((f) => f.element)).toEqual([
      'input "Search courses"',
      'textarea "Message Everyone"',
      'select "Term"',
    ]);
    expect(found[0]).toMatchObject({ check: "field-size" });
    expect(found[0]?.detail).toContain("14px");
  });

  it("leaves out inputs with nothing to type in", () => {
    const types =
      "button submit reset color checkbox radio range file image".split(" ");
    expect(
      undersizedFields(
        types.map((type) => ({ tag: "input", type, name: type, size: 12 })),
      ),
    ).toEqual([]);
  });
});

describe("shiftFrames", () => {
  const bar = (at: number, context: string): BarFrame => ({
    at,
    parts: [
      "header[data-slot=app-bar] 0,0 1440×48",
      `  data-bar-context ${context}`,
    ],
    html: `<header data-slot="app-bar">${at}</header>`,
  });
  const loading = bar(120, "343,14 1085×20");
  const page = bar(383, "343,10 862×28");
  const later = bar(900, '343,10 862×28 "Spring 2027"');

  it("keeps the first frame, the one it left and the one that moved", () => {
    const early = bar(40, "343,14 1085×20");
    expect(
      shiftFrames([early, loading, page, later], 383, "<div>Chat</div>"),
    ).toEqual({
      element: "<div>Chat</div>",
      first: early,
      before: loading,
      moved: page,
    });
  });

  it("says the first frame once when it's the one the bar left", () => {
    expect(shiftFrames([loading, page, later], 383, "")).toEqual({
      element: "",
      first: loading,
      moved: page,
    });
  });

  it("has no frames where the bar was never measured", () => {
    expect(shiftFrames([], 383, "<div></div>")).toEqual({
      element: "<div></div>",
      first: null,
      moved: null,
    });
  });
});
