// What a step's probe must satisfy. Pure functions of the probe, so they
// read the same on every engine and are unit tested (checks.test.ts).

import { FRAME_COLUMNS } from "./page-scripts";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
  bottom: number;
  right: number;
}

export interface Scroller {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  rect: Rect | null;
}

export interface LabEvent {
  t: number;
  type: string;
  [key: string]: unknown;
}

/** `[t, ...FRAME_COLUMNS]` */
export type Frame = [number, ...(number | string | null)[]];

/** What `PROBE` returns (page-scripts.ts). */
export interface Probe {
  url: string;
  title: string;
  timeOrigin: number;
  installed: boolean;
  /** The recorder's id for this page load (null: not installed). */
  labId: string | null;
  /** "Update ready" is on the page: a toast, or the drawer's resting row. */
  updateOffered?: boolean;
  innerWidth: number;
  innerHeight: number;
  outerWidth: number;
  outerHeight: number;
  devicePixelRatio: number;
  screen: { width: number; height: number; orientation: string | null };
  visualViewport: {
    width: number;
    height: number;
    offsetTop: number;
    offsetLeft: number;
    pageTop: number;
    scale: number;
  } | null;
  scrollX: number;
  scrollY: number;
  document: {
    scrollWidth: number;
    scrollHeight: number;
    clientWidth: number;
    clientHeight: number;
  };
  drawer: {
    snap: string | null;
    rect: Rect | null;
    /** At peek, what a tap on the resting row's middle reaches ("self"). */
    rowHit?: string | null;
    /** At peek, a message in the row's place (a toast's words and Undo). */
    message?: { text: string; height: number } | null;
    transform: string;
    contentHeight: number | null;
    /** The status bar's inset (`--safe-top`), which full stops under. */
    safeTop?: number;
    /** The home indicator's inset (`--safe-bottom`), which peek sits above. */
    safeBottom?: number;
    /** The tab bar's height (`--tab-bar-height`), which peek rests on. */
    tabBar?: number;
  } | null;
  activeElement: {
    describe: string;
    textEntry: boolean;
    /** Computed, in px. */
    fontSize?: number;
    rect: Rect | null;
    hit: string | null;
    value: string | null;
  } | null;
  panel: {
    heading: string | null;
    body: Scroller | null;
    layer: Scroller | null;
  } | null;
  searchResults: Scroller | null;
  resultCount: number;
  calendar: Scroller | null;
  /** The page's own `<h1>`. */
  pageHeading?: string | null;
  /** The phone's tab bar, and the tabs marked as the current page. */
  tabBar?: { rect: Rect | null; hidden: boolean; current: string[] } | null;
  /** Text fields on the page drawn under 16px, which iOS zooms into. */
  smallFields?: string[];
  /** The desktop layout's rail: tabs past the bottom, and whether it scrolls. */
  rail?: { cut: string[]; scrolls: boolean } | null;
  events: LabEvent[];
  frames: Frame[];
  errors: string[];
}

export interface Check {
  id: string;
  ok: boolean;
  /** A failed "fail" check fails the run; a "warn" is reported only. */
  severity: "fail" | "warn";
  detail: string;
}

export interface StepContext {
  /** The recorder id of the page load the scenario started with. */
  labId: string;
  /** The drawer should be resting (no gesture or animation in flight). */
  settled: boolean;
  /** The page is one that scrolls (Reviews, the marketing page), not a
   * workbench, whose window never moves. */
  pageScrolls?: boolean;
}

/** Allowance for subpixel layout and rounding. */
const SLACK = 2;

/** iOS Safari zooms the page into a focused field whose text is under this. */
const NO_ZOOM_PX = 16;

/** The visible band of the layout viewport: what isn't under a keyboard. */
export function visibleBand(p: Probe): { top: number; bottom: number } {
  const vv = p.visualViewport;
  if (!vv) return { top: 0, bottom: p.innerHeight };
  // Not `offsetTop`, which iOS 26 adds the page's own scroll to (PAN in
  // page-scripts.ts).
  const top = vv.pageTop - p.scrollY;
  return { top, bottom: top + vv.height };
}

/**
 * The drawer's snap heights, as `snapHeights` in src/lib/drawer-heights.ts
 * computes them (restated: scripts don't import the app).
 */
export function expectedDrawerTop(p: Probe): number | null {
  const snap = p.drawer?.snap;
  const h = p.innerHeight;
  const full = h - 48 - (p.drawer?.safeTop ?? 0);
  const heights: Record<string, number> = {
    // One row, the tool's name and its status (PEEK_HEIGHT), or a message in
    // its place, which makes it as tall as its words.
    peek:
      Math.max(56, p.drawer?.message?.height ?? 0) +
      (p.drawer?.tabBar ?? 0) +
      (p.drawer?.safeBottom ?? 0),
    half: h < 480 ? full : Math.round(h * 0.5),
    full,
  };
  const height = snap ? heights[snap] : undefined;
  return height === undefined ? null : h - height;
}

export function stepChecks(p: Probe, ctx: StepContext): Check[] {
  const checks: Check[] = [];
  const add = (
    id: string,
    ok: boolean,
    severity: Check["severity"],
    detail: string,
  ) => checks.push({ id, ok, severity, detail });

  // A reload loses the recorder installed in the page, and its id.
  const sameLoad = p.installed && p.labId === ctx.labId;
  add(
    "no-reload",
    sameLoad,
    "fail",
    sameLoad
      ? "same page load"
      : "the page reloaded or navigated (the recorder installed at the start is gone)",
  );
  // Every scenario starts from a browser with nothing of ours in it, so its
  // service worker is a first install, never an update to offer.
  add(
    "no-update-on-a-first-visit",
    p.updateOffered !== true,
    "fail",
    p.updateOffered === true
      ? `"Update ready" on a browser the lab had cleared (a deploy landing mid-scenario would be a real one)`
      : "none",
  );
  add(
    "no-page-errors",
    p.errors.length === 0,
    "fail",
    p.errors.length === 0 ? "none" : p.errors.join(" | "),
  );

  const a = p.activeElement;
  if (a?.textEntry && a.rect) {
    const band = visibleBand(p);
    const inside =
      a.rect.y >= band.top - SLACK && a.rect.bottom <= band.bottom + SLACK;
    add(
      "focused-field-visible",
      inside && a.hit === "self",
      "fail",
      `${a.describe} at y ${a.rect.y}–${a.rect.bottom}; visible y ${round(band.top)}–${round(band.bottom)}; on top there: ${a.hit ?? "nothing"}`,
    );
  }
  add(
    "fields-16px",
    (p.smallFields ?? []).length === 0,
    "fail",
    p.smallFields?.length
      ? `under ${NO_ZOOM_PX}px, so iOS zooms in: ${p.smallFields.join(", ")}`
      : a?.textEntry
        ? `${a.describe} at ${a.fontSize}px`
        : "none under 16px",
  );

  add(
    "page-not-scrolled",
    (ctx.pageScrolls || Math.abs(p.scrollY) < 1) && Math.abs(p.scrollX) < 1,
    "warn",
    `window scroll ${p.scrollX},${p.scrollY}`,
  );
  const scale = p.visualViewport?.scale ?? 1;
  add(
    "not-zoomed",
    Math.abs(scale - 1) < 0.01,
    // Nothing here pinches: any zoom is the browser's own, into a field.
    "fail",
    `visual viewport scale ${scale}`,
  );
  add(
    "no-horizontal-overflow",
    p.document.scrollWidth <= p.document.clientWidth + 1,
    "warn",
    `document ${p.document.scrollWidth}px wide in ${p.document.clientWidth}px`,
  );

  // A phone on its side can get the desktop layout: every rail tab must be
  // on screen or scrollable to, since there's no keyboard for its shortcuts.
  if (p.rail && p.rail.cut.length > 0)
    add(
      "rail-tabs-reachable",
      p.rail.scrolls,
      "fail",
      `${p.rail.cut.join(", ")} past the bottom of a ${p.innerHeight}px screen, and the rail ${p.rail.scrolls ? "scrolls" : "doesn't scroll"}`,
    );

  const d = p.drawer;
  if (d?.rect) {
    add(
      "drawer-on-screen",
      d.rect.y >= -SLACK && d.rect.y < p.innerHeight,
      "fail",
      `drawer top ${d.rect.y} in a ${p.innerHeight}px viewport`,
    );
    const expected = expectedDrawerTop(p);
    // Settled, the drawer is where its snap says: anywhere else, its
    // content is laid out for one height and shown at another.
    if (ctx.settled && expected !== null)
      add(
        "drawer-rests-at-snap",
        Math.abs(d.rect.y - expected) <= 4,
        "fail",
        `${d.snap}: top ${d.rect.y}, expected ${expected}`,
      );
    if (ctx.settled && d.rowHit)
      add(
        "resting-row-clear",
        d.rowHit === "self",
        "warn",
        d.rowHit === "self"
          ? "a tap on the resting row reaches it"
          : `a tap on the resting row reaches ${d.rowHit}`,
      );
  }
  return checks;
}

/** One column of the frame trace, with its timestamps. */
export function frameSeries(
  frames: Frame[],
  column: (typeof FRAME_COLUMNS)[number],
): { t: number; v: number }[] {
  const i = FRAME_COLUMNS.indexOf(column) + 1;
  return frames.flatMap((f) => {
    const v = f[i];
    return typeof v === "number" ? [{ t: f[0], v }] : [];
  });
}

/**
 * Times the drawer changed direction by more than `min` px within a step:
 * a drawer that goes up, down and up again flashed or jumped.
 */
export function reversals(values: number[], min = 24): number {
  let count = 0;
  let direction = 0;
  let anchor = values[0];
  if (anchor === undefined) return 0;
  for (const v of values) {
    const delta = v - anchor;
    if (Math.abs(delta) < min) continue;
    const d = Math.sign(delta);
    if (direction !== 0 && d !== direction) count++;
    direction = d;
    anchor = v;
  }
  return count;
}

/** Checks over the frames recorded during a step (motion, not a moment). */
export function traceChecks(frames: Frame[]): Check[] {
  const checks: Check[] = [];
  const drawer = frameSeries(frames, "drawerTop").map((s) => s.v);
  if (drawer.length > 1) {
    const n = reversals(drawer);
    checks.push({
      id: "drawer-moves-one-way",
      ok: n <= 1,
      severity: "warn",
      detail: `${n} reversal(s) over ${drawer.length} frames (${Math.min(...drawer)}–${Math.max(...drawer)})`,
    });
  }
  // The focused field above the visible band at any frame: the page panned
  // it out of sight, even if only for a moment. That's the owner's "you're
  // no longer able to see where you're typing" (the drawer slid the field
  // up out of a view the phone had panned down for the keyboard).
  const i = {
    top: FRAME_COLUMNS.indexOf("focusedTop") + 1,
    vvTop: FRAME_COLUMNS.indexOf("vvPan") + 1,
  };
  const hidden = frames.filter((f) => {
    const top = f[i.top];
    const vvTop = f[i.vvTop];
    return typeof top === "number" && typeof vvTop === "number"
      ? top < vvTop - SLACK
      : false;
  });
  if (hidden.length > 0)
    checks.push({
      id: "focused-field-never-above-view",
      ok: false,
      severity: "fail",
      detail: `in ${hidden.length} frame(s) the focused field was above the visible area`,
    });
  const zoom = frameSeries(frames, "vvScale").filter(
    (s) => Math.abs(s.v - 1) >= 0.01,
  );
  if (zoom.length > 0)
    checks.push({
      id: "never-zoomed",
      ok: false,
      severity: "fail",
      detail: `the page was zoomed in ${zoom.length} frame(s), to ×${Math.max(...zoom.map((s) => s.v))}`,
    });
  return checks;
}

/**
 * How far the tab bar's top strayed from the screen's bottom during a step,
 * in px: 0 for a bar that never moved. Measured from the bottom, since the
 * browser's toolbar changes how tall the page is.
 */
export function barDrift(frames: Frame[]): number {
  const top = FRAME_COLUMNS.indexOf("watchedTop") + 1;
  const height = FRAME_COLUMNS.indexOf("innerHeight") + 1;
  const pan = FRAME_COLUMNS.indexOf("vvOffsetTop") + 1;
  const fromBottom = frames.flatMap((f) => {
    const t = f[top];
    const h = f[height];
    // While Safari's page rubber-bands past its end, a fixed element's rect
    // goes up by what the visual viewport's offset goes down: on the screen
    // it holds still (the recordings of 2026-12-21, iOS 26.2).
    const over = Number(f[pan] ?? 0);
    return typeof t === "number" && typeof h === "number" ? [h - t - over] : [];
  });
  return fromBottom.length === 0
    ? 0
    : Math.max(...fromBottom) - Math.min(...fromBottom);
}

/** The biggest move of the watched element from one frame to the next, px. */
export function biggestStep(frames: Frame[]): { t: number; px: number } {
  const series = frameSeries(frames, "watchedTop");
  let worst = { t: 0, px: 0 };
  for (let i = 1; i < series.length; i++) {
    const a = series[i - 1];
    const b = series[i];
    if (!a || !b) continue;
    if (Math.abs(b.v - a.v) > worst.px)
      worst = { t: b.t, px: Math.abs(b.v - a.v) };
  }
  return worst;
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Whether an attempt at a scenario went wrong in a way a crashed page
 * process could explain, so run.ts reads the kernel's log for WPE's
 * compositor crash (isWebkitCompositorCrash). Playwright names the crash
 * only sometimes: a screenshot inside a step says "Target crashed", and the
 * step records it and the scenario goes on; a call mid-scenario says
 * "Target page, context or browser has been closed".
 */
export function attemptBroke(attempt: {
  error: string | null;
  steps: readonly { error?: string }[];
}): boolean {
  return (
    attempt.error !== null ||
    attempt.steps.some((step) => step.error !== undefined)
  );
}

/**
 * Playwright's WebKit on Linux (the WPE port) now and then crashes its
 * page process in the compositor thread: a null dereference in
 * libWPEWebKit's ThreadedCompositor, logged by the kernel at the same
 * address every time (docs/MOBILE-TESTING.md, "Known issue:
 * WebKit's compositor crash"). Safari on iOS composites differently and
 * never runs that code. run.ts runs such a scenario again; any other crash
 * fails.
 */
export function isWebkitCompositorCrash(kernel: string): boolean {
  // One report can span lines; read it as one.
  return /Compositor\[\d+\]: segfault at 0 .* in libWPEWebKit/.test(
    kernel.replace(/\s*\n\s*/g, " "),
  );
}

/**
 * An iOS attempt the Simulator lost, not the page, from the error it ended
 * with: Safari's remote debugger stopped answering for 120 s (twice in
 * three repeat=3 runs on 2026-12-22, on `/robots.txt` and mid-scenario), or
 * the app shell never came, asked twice. run.ts runs such a scenario once
 * more; a page that does it every time still fails.
 */
export function simulatorLoss(engine: string, error: string | null): boolean {
  if (engine !== "ios" || error === null) return false;
  return (
    /remote Safari debugger did not respond/.test(error) ||
    /^the app didn't load/.test(error)
  );
}

/** The drawer slid: it passed through places between its first and last. */
export function drawerSlid(tops: readonly number[]): boolean {
  const first = tops[0];
  const last = tops.at(-1);
  if (first === undefined || last === undefined || first === last) return false;
  const [low, high] = first < last ? [first, last] : [last, first];
  return tops.some((top) => top > low && top < high);
}
