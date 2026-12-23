import { describe, expect, it } from "vitest";
import {
  attemptBroke,
  barDrift,
  biggestStep,
  drawerSlid,
  expectedDrawerTop,
  type Frame,
  isWebkitCompositorCrash,
  type Probe,
  reversals,
  simulatorLoss,
  stepChecks,
  traceChecks,
  visibleBand,
} from "./checks";
import { calibrate, mappingHolds, toScreen, toVisual } from "./device";

function aProbe(overrides: Partial<Probe> = {}): Probe {
  return {
    url: "https://terpsicle.com/",
    title: "Terpsicle",
    timeOrigin: 1000,
    installed: true,
    labId: "a",
    innerWidth: 412,
    innerHeight: 800,
    outerWidth: 412,
    outerHeight: 800,
    devicePixelRatio: 2.625,
    screen: { width: 412, height: 915, orientation: "portrait-primary" },
    visualViewport: {
      width: 412,
      height: 800,
      offsetTop: 0,
      offsetLeft: 0,
      pageTop: 0,
      scale: 1,
    },
    scrollX: 0,
    scrollY: 0,
    document: {
      scrollWidth: 412,
      scrollHeight: 800,
      clientWidth: 412,
      clientHeight: 800,
    },
    drawer: {
      snap: "half",
      rect: { x: 0, y: 400, width: 412, height: 800, bottom: 1200, right: 412 },
      transform: "none",
      contentHeight: 400,
    },
    activeElement: null,
    panel: null,
    searchResults: null,
    resultCount: 0,
    calendar: null,
    events: [],
    frames: [],
    errors: [],
    ...overrides,
  };
}

const failed = (p: Probe, settled = true) =>
  stepChecks(p, { labId: "a", settled })
    .filter((c) => !c.ok)
    .map((c) => c.id);

describe("stepChecks", () => {
  it("passes a phone at rest", () => {
    expect(failed(aProbe())).toEqual([]);
  });

  it("catches something lying over the resting row", () => {
    const peek = (rowHit: string) =>
      aProbe({
        drawer: {
          snap: "peek",
          rect: {
            x: 0,
            y: 744,
            width: 412,
            height: 56,
            bottom: 800,
            right: 412,
          },
          rowHit,
          transform: "none",
          contentHeight: 56,
        },
      });
    expect(failed(peek("self"))).toEqual([]);
    expect(failed(peek("a toast: Update ready"))).toEqual([
      "resting-row-clear",
    ]);
  });

  it("catches a reload", () => {
    expect(failed(aProbe({ labId: "b" }))).toContain("no-reload");
    expect(failed(aProbe({ installed: false, labId: null }))).toContain(
      "no-reload",
    );
    // timeOrigin drifts within one load in the iOS Simulator: not a reload.
    expect(failed(aProbe({ timeOrigin: 1020 }))).not.toContain("no-reload");
  });

  it("fails a first visit that offers an update", () => {
    expect(failed(aProbe({ updateOffered: true }))).toContain(
      "no-update-on-a-first-visit",
    );
    expect(failed(aProbe())).not.toContain("no-update-on-a-first-visit");
  });

  it("catches a focused field the keyboard or a pan hid", () => {
    const field = (y: number) => ({
      describe: "input",
      textEntry: true,
      rect: { x: 0, y, width: 300, height: 34, bottom: y + 34, right: 300 },
      hit: "self",
      value: "",
    });
    // Keyboard up: only the top 450px show, from the top.
    const keyboard = {
      width: 412,
      height: 450,
      offsetTop: 0,
      offsetLeft: 0,
      pageTop: 0,
      scale: 1,
    };
    expect(
      failed(aProbe({ visualViewport: keyboard, activeElement: field(100) })),
    ).toEqual([]);
    expect(
      failed(aProbe({ visualViewport: keyboard, activeElement: field(600) })),
    ).toContain("focused-field-visible");
    // The browser panned the page 300px up to a field that then moved up.
    expect(
      failed(
        aProbe({
          visualViewport: { ...keyboard, offsetTop: 300, pageTop: 300 },
          activeElement: field(100),
        }),
      ),
    ).toContain("focused-field-visible");
  });

  it("fails a text field iOS would zoom into, and a page that's zoomed", () => {
    expect(failed(aProbe({ smallFields: ["input#q at 14px"] }))).toEqual([
      "fields-16px",
    ]);
    expect(failed(aProbe({ smallFields: [] }))).toEqual([]);
    const zoomed = aProbe();
    if (zoomed.visualViewport) zoomed.visualViewport.scale = 1.14;
    expect(failed(zoomed)).toContain("not-zoomed");
  });

  it("lets a page that scrolls scroll, but never sideways", () => {
    const scrolled = (p: Partial<Probe>, pageScrolls: boolean) =>
      stepChecks(aProbe(p), { labId: "a", settled: false, pageScrolls })
        .filter((c) => !c.ok)
        .map((c) => c.id);
    expect(scrolled({ scrollY: 200 }, true)).toEqual([]);
    expect(scrolled({ scrollY: 200 }, false)).toEqual(["page-not-scrolled"]);
    expect(scrolled({ scrollX: 20 }, true)).toEqual(["page-not-scrolled"]);
  });

  it("needs every rail tab on screen or scrollable to", () => {
    const rail = (scrolls: boolean) => ({
      cut: ["Generate", "Register"],
      scrolls,
    });
    expect(failed(aProbe({ rail: rail(false) }))).toContain(
      "rail-tabs-reachable",
    );
    expect(failed(aProbe({ rail: rail(true) }))).toEqual([]);
    expect(failed(aProbe({ rail: { cut: [], scrolls: false } }))).toEqual([]);
  });

  it("knows where the drawer rests at each snap", () => {
    expect(expectedDrawerTop(aProbe())).toBe(400);
    const full = aProbe();
    if (full.drawer) full.drawer.snap = "full";
    expect(expectedDrawerTop(full)).toBe(48);
    // Under 480px tall, half is full.
    expect(expectedDrawerTop(aProbe({ innerHeight: 400 }))).toBe(48);
    // Peek rests above the home indicator.
    const peek = aProbe();
    if (peek.drawer) peek.drawer.snap = "peek";
    expect(expectedDrawerTop(peek)).toBe(800 - 56);
    if (peek.drawer) peek.drawer.safeBottom = 34;
    expect(expectedDrawerTop(peek)).toBe(800 - 56 - 34);
    // And on the tab bar.
    if (peek.drawer) peek.drawer.tabBar = 50;
    expect(expectedDrawerTop(peek)).toBe(800 - 56 - 50 - 34);
    // Full stops under the family bar, which the status bar's inset pushes
    // down.
    if (full.drawer) full.drawer.safeTop = 47;
    expect(expectedDrawerTop(full)).toBe(48 + 47);
    expect(failed(aProbe())).not.toContain("drawer-rests-at-snap");
    const moved = aProbe();
    if (moved.drawer?.rect) moved.drawer.rect.y = 300;
    expect(failed(moved)).toContain("drawer-rests-at-snap");
    expect(
      stepChecks(moved, { labId: "a", settled: true }).find(
        (c) => c.id === "drawer-rests-at-snap",
      )?.severity,
    ).toBe("fail");
    expect(failed(moved, false)).not.toContain("drawer-rests-at-snap");
  });
});

describe("visibleBand", () => {
  const at = (offsetTop: number, pageTop: number, scrollY: number) =>
    visibleBand(
      aProbe({
        scrollY,
        visualViewport: {
          width: 402,
          height: 404,
          offsetTop,
          offsetLeft: 0,
          pageTop,
          scale: 1,
        },
      }),
    );

  it("follows a panned view", () => {
    expect(at(258, 258, 0)).toEqual({ top: 258, bottom: 662 });
  });

  it("doesn't count the page's scroll twice, as iOS 26's offsetTop does", () => {
    // A Chat room with the keyboard up, from the lab's recording.
    expect(at(310, 310, 310)).toEqual({ top: 0, bottom: 404 });
  });
});

describe("traceChecks", () => {
  // [t, drawerTop, snap, innerHeight, vvHeight, vvOffsetTop, vvScale, scrollY, focusedTop, watchedTop, vvPan]
  it("fails when the focused field left the panned view, even for a frame", () => {
    // Android Chrome on production: the keyboard opened with the field low
    // at half, Chrome panned 258px, and the drawer carried the field to 133.
    const frames: Frame[] = [
      [13522, 391, "half", 783, 783, 0, 1, 0, 476, null, 0],
      [15290, 391, "full", 783, 471, 0, 1, 0, 476, null, 0],
      [17991, 391, "full", 783, 471, 32, 1, 0, 476, null, 32],
      [18121, 48, "full", 783, 471, 32, 1, 0, 133, null, 32],
      [18394, 48, "full", 783, 471, 258, 1, 0, 133, null, 258],
    ];
    const check = traceChecks(frames).find(
      (c) => c.id === "focused-field-never-above-view",
    );
    expect(check).toMatchObject({ ok: false, severity: "fail" });
  });

  it("passes a field that stays in view", () => {
    const frames: Frame[] = [
      [100, 48, "full", 783, 783, 0, 1, 0, 133, null, 0],
      [300, 48, "full", 783, 471, 0, 1, 0, 133, null, 0],
    ];
    expect(traceChecks(frames).filter((c) => !c.ok)).toEqual([]);
  });
});

describe("the watched element", () => {
  // The tab bar as Safari's toolbar collapses, then a frame off its place.
  const row = (t: number, innerHeight: number, watchedTop: number | null) =>
    [
      t,
      null,
      null,
      innerHeight,
      innerHeight,
      0,
      1,
      0,
      null,
      watchedTop,
    ] as Frame;

  it("measures the tab bar from the bottom, which the toolbar moves", () => {
    expect(barDrift([row(1, 659, 609), row(2, 739, 689)])).toBe(0);
    expect(barDrift([row(1, 659, 609), row(2, 659, 629)])).toBe(20);
    // Stepped aside isn't a jump: no frame has it.
    expect(barDrift([row(1, 659, null), row(2, 659, 609)])).toBe(0);
    // Safari's rubber-band: the rect goes up as the viewport's offset grows,
    // and the bar holds still on the screen.
    const pulled = row(2, 714, 516).map((v, i) => (i === 5 ? 148 : v)) as Frame;
    expect(barDrift([row(1, 714, 664), pulled])).toBe(0);
    expect(barDrift([])).toBe(0);
  });

  it("finds the biggest move from one frame to the next", () => {
    expect(
      biggestStep([row(1, 659, 0), row(2, 659, 12), row(3, 659, 0)]),
    ).toEqual({ t: 2, px: 12 });
    expect(biggestStep([row(1, 659, 0)])).toEqual({ t: 0, px: 0 });
  });
});

describe("reversals", () => {
  it("counts changes of direction past a threshold", () => {
    expect(reversals([400, 300, 200, 48])).toBe(0);
    expect(reversals([400, 48, 400])).toBe(1);
    expect(reversals([400, 48, 400, 48])).toBe(2);
    // Jitter under the threshold isn't a reversal.
    expect(reversals([400, 390, 400, 395, 48])).toBe(0);
  });
});

describe("screen mapping", () => {
  it("finds the page's origin from one tap", () => {
    // Chrome's toolbar is 56 CSS px (147 device px) tall at 2.625×.
    const mapping = calibrate(
      { x: 540, y: 1080 },
      {
        x: 540 / 2.625,
        y: (1080 - 147) / 2.625,
        offsetTop: 0,
        offsetLeft: 0,
        scale: 1,
      },
      2.625,
    );
    expect(mapping.origin.y).toBeCloseTo(147);
    expect(toScreen({ x: 100, y: 100 }, mapping)).toEqual({ x: 263, y: 410 });
  });

  it("accounts for a panned or zoomed visual viewport", () => {
    expect(
      toVisual({ x: 100, y: 500 }, { offsetTop: 200, offsetLeft: 0, scale: 1 }),
    ).toEqual({ x: 100, y: 300 });
    expect(
      toVisual(
        { x: 100, y: 500 },
        { offsetTop: 200, offsetLeft: 50, scale: 2 },
      ),
    ).toEqual({ x: 100, y: 600 });
  });
});

describe("isWebkitCompositorCrash", () => {
  it("knows WPE's compositor segfault, and nothing else", () => {
    // From the runner's kernel log (run 2026-09-26T1419-webkit-36248050878).
    expect(
      isWebkitCompositorCrash(
        "[Sat Sep 26 14:20:04 2026] eadedCompositor[6411]: segfault at 0 ip 00007f2c4aca0f8a sp 00007f2bbaff98f0 error 4 in libWPEWebKit-2.0.so.1.12.0[60a0f8a,7f2c45408000+5edd000] likely on CPU 3 (core 1, socket 0)",
      ),
    ).toBe(true);
    // The same report, split over two lines as raw dmesg can print it.
    expect(
      isWebkitCompositorCrash(
        "[  312.4] eadedCompositor[6411]: segfault at 0 ip 00007f2c4aca0f8a sp 00007f2bbaff98f0 error 4\n[  312.4]  in libWPEWebKit-2.0.so.1.12.0[60a0f8a,7f2c45408000+5edd000] likely on CPU 3",
      ),
    ).toBe(true);
    // A crash anywhere else in the page process is the page's problem.
    expect(
      isWebkitCompositorCrash(
        "WebKitWebProces[7001]: segfault at 18 ip 00007f00 sp 00007f00 error 4 in libWPEWebKit-2.0.so.1.12.0[1234,7f00+5edd000]",
      ),
    ).toBe(false);
    expect(
      isWebkitCompositorCrash(
        "Out of memory: Killed process 7001 (WPEWebProcess)",
      ),
    ).toBe(false);
  });
});

describe("simulatorLoss", () => {
  const quiet =
    "POST /execute/sync: timeout: The remote Safari debugger did not respond to the requested command after 120007.74875ms. However, the debugger still responds to JavaScript commands";
  it("is Safari's debugger gone quiet, or no app shell, on iOS", () => {
    expect(simulatorLoss("ios", quiet)).toBe(true);
    expect(simulatorLoss("ios", "the app didn't load")).toBe(true);
    expect(simulatorLoss("ios", "the app didn't load, asked twice")).toBe(true);
  });
  it("is never the page's own error, nor another engine's", () => {
    expect(simulatorLoss("ios", null)).toBe(false);
    expect(
      simulatorLoss("ios", "no element matches [data-workbench-drawer]"),
    ).toBe(false);
    expect(simulatorLoss("android", "the app didn't load")).toBe(false);
    expect(simulatorLoss("webkit", quiet)).toBe(false);
  });
});

describe("attemptBroke", () => {
  // Whether to read the kernel's log for WPE's compositor crash.
  it("is true when the scenario threw", () => {
    expect(
      attemptBroke({
        error: "page.evaluate: Target page, context or browser has been closed",
        steps: [{}],
      }),
    ).toBe(true);
  });

  it("is true when a step's screenshot or probe failed, though the scenario went on", () => {
    // Run 2026-09-28T0830-webkit-36397291845, scroll-list-back's last step.
    expect(
      attemptBroke({
        error: null,
        steps: [{}, { error: "page.screenshot: Target crashed" }],
      }),
    ).toBe(true);
  });

  it("is false for a scenario that ran clean, warnings and all", () => {
    expect(attemptBroke({ error: null, steps: [{}, {}] })).toBe(false);
  });
});

describe("mappingHolds", () => {
  it("measures again when the browser's toolbar has slid away, not for a keyboard", () => {
    // Android Chrome 145: 806px with its toolbar, 862 without, 782 with the
    // keyboard up (the home indicator's 24px go).
    expect(mappingHolds(806, 862)).toBe(false);
    expect(mappingHolds(806, 782)).toBe(true);
  });

  it("passes a field on a page iOS scrolled for the keyboard", () => {
    // iOS 26 on the marketing page: `offsetTop` counts the page's scroll,
    // and the field was in plain view at 180 of 404.
    const frames: Frame[] = [
      [100, null, null, 714, 404, 139, 1, 1489, 180, null, 0],
      [200, null, null, 714, 404, 310, 1, 310, 180, null, 0],
    ];
    expect(traceChecks(frames).filter((c) => !c.ok)).toEqual([]);
  });
});

describe("drawerSlid", () => {
  it("is a slide when the drawer passed through places on its way", () => {
    expect(drawerSlid([357, 300, 180, 90, 48])).toBe(true);
  });

  it("isn't when it landed at once, or didn't move", () => {
    expect(drawerSlid([357, 48])).toBe(false);
    expect(drawerSlid([357])).toBe(false);
    expect(drawerSlid([])).toBe(false);
  });
});
