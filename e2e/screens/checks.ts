import type { Page } from "@playwright/test";
import type {
  CheckId,
  KnownFailure,
  ScreenState,
  Theme,
  Viewport,
} from "./registry";

// The gate's checks that read the page itself (docs/QUALITY-GATE.md): text
// covered or clipped, filled buttons per view, sideways scroll, the
// level-1 headings, a phone panel's anatomy, a figure shown twice, the
// cursor over what you can press, the focus ring at every Tab stop, and the
// layout shifts since the page started loading.
// Axe runs beside them (../axe.ts). Each returns findings rather than
// asserting, so one capture lists everything wrong with it.

export type Finding = {
  check: CheckId;
  /** The element, as a short selector and its words. */
  element: string;
  /** What's wrong, with the numbers. */
  detail: string;
  /** A frame shift's frames, so it says where the frame it left came from. */
  frames?: ShiftFrames;
};

/** The bar, part by part, in one frame while the page loaded. */
export type BarFrame = {
  /** ms since the page started loading. */
  at: number;
  /** Each frame root, then its `[data-bar-*]` parts: box and first words. */
  parts: string[];
  /** The app bar's HTML, without classes or icons' paths, trimmed. */
  html: string;
};

/** A frame shift's evidence: what moved, and the bar before and after. */
export type ShiftFrames = {
  /** The element that moved, as it is once moved (trimmed HTML). */
  element: string;
  /** The bar at the first frame that drew it. */
  first: BarFrame | null;
  /** The bar in the last frame before the move, where that isn't the first. */
  before?: BarFrame;
  /** The bar in the frame that moved. */
  moved: BarFrame | null;
};

/** One capture's record, under test-results/screens/findings/. */
export type CaptureRecord = {
  name: string;
  route: string;
  state: string;
  kind: ScreenState["kind"];
  viewport: Viewport;
  theme: Theme;
  path: string;
  /** The picture, relative to test-results/screens/. */
  picture: string;
  /** Every finding; a known failure carries its reason. */
  findings: (Finding & { known?: string })[];
  /** The known failures this capture showed. */
  knownSeen: Pick<KnownFailure, "route" | "state" | "check" | "match">[];
};

/** The frame: the top bar and the phone's tab bar. */
export const FRAME = '[data-slot="app-bar"], [data-family-bar], [data-tab-bar]';

/** Total layout shift (without recent input) over which a page fails. */
export const MAX_CLS = 0.02;

/**
 * How long after a press the bar may still change for it: "Start your plan"
 * brings the plan's own controls into the bar, which stays mounted from page
 * to page. Nothing is pressed while a page loads, so loading has no such pass.
 */
export const PRESS_MS = 1_000;

/**
 * Records every layout shift from the first paint: an init script, so it's
 * in place before the page's own code. Read with `layoutShifts`.
 */
export function recordLayoutShifts(frame: string): void {
  type Shift = {
    value: number;
    hadRecentInput: boolean;
    startTime: number;
    /** How long after the last press, in ms; null before the first. */
    sincePress: number | null;
    sources: {
      node: string;
      frame: boolean;
      tabBar: boolean;
      barEnd: boolean;
      from: string;
      to: string;
      html: string;
    }[];
  };
  const store: Shift[] = [];
  (window as unknown as { __screensShifts: Shift[] }).__screensShifts = store;
  const presses: number[] = [];
  // The animations' clock: a state with a set clock (`clock`) gets a stand-in
  // for the event's own time and performance.now(), a little off from the
  // browser's, which times the shifts.
  for (const type of ["click", "keydown"])
    addEventListener(
      type,
      () => presses.push(Number(document.timeline.currentTime ?? 0)),
      true,
    );
  const box = (r: DOMRectReadOnly) =>
    `${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}×${Math.round(r.height)}`;
  const name = (node: Node | null): string => {
    const el =
      node instanceof Element ? node : (node?.parentElement ?? undefined);
    if (!el) return "(gone)";
    const slot = el.getAttribute("data-slot");
    const classes =
      typeof el.className === "string"
        ? el.className.split(/\s+/).filter(Boolean).slice(0, 2)
        : [];
    // What a person would call it: its name, else its first words, so a
    // finding says which control moved (sample data only, in these runs).
    const said = (el.getAttribute("aria-label") ?? el.textContent ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 32);
    return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${slot ? `[data-slot=${slot}]` : ""}${classes.map((c) => `.${c}`).join("")}${said ? ` "${said}"` : ""}`;
  };
  // Markup to read, not to render: no classes, no icons' drawing, trimmed.
  const html = (el: Element | null | undefined, max: number): string =>
    el
      ? el.outerHTML
          .replace(/ class="[^"]*"/g, "")
          .replace(/(<svg[^>]*>)[\s\S]*?(<\/svg>)/g, "$1$2")
          .slice(0, max)
      : "";
  // The bar, part by part, each frame it changes while loading: a shift in
  // it then shows the frame it left, and whether the bar still held a
  // loading page's places (`bar-placeholder`). On #510, Chat's
  // context ran to the bar's last pixel in a first frame with no end at
  // all, and nothing said where that frame came from.
  const bars: {
    at: number;
    parts: string[];
    html: string;
  }[] = [];
  (window as unknown as { __screensBars: typeof bars }).__screensBars = bars;
  const barParts = (): string[] => {
    const parts: string[] = [];
    for (const root of new Set(document.querySelectorAll(frame))) {
      const r = root.getBoundingClientRect();
      const loading = root.querySelector('[data-slot="bar-placeholder"]')
        ? " (its page loading)"
        : "";
      parts.push(`${name(root)} ${box(r)}${loading}`);
      for (const part of root.querySelectorAll(
        "[data-bar-start], [data-bar-menu], [data-bar-context], [data-bar-end]",
      )) {
        const which = [...part.attributes]
          .map((a) => a.name)
          .find((a) => a.startsWith("data-bar-"));
        const words = (part.textContent ?? "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 40);
        parts.push(
          `  ${which} ${box(part.getBoundingClientRect())}${words ? ` "${words}"` : ""}`,
        );
      }
    }
    return parts;
  };
  const watchBar = () => {
    const parts = barParts();
    if (parts.length > 0 && bars.at(-1)?.parts.join("\n") !== parts.join("\n"))
      bars.push({
        at: Math.round(performance.now()),
        parts,
        html: html(document.querySelector('[data-slot="app-bar"]'), 2_000),
      });
    if (performance.now() < 8_000) requestAnimationFrame(watchBar);
  };
  requestAnimationFrame(watchBar);
  // A phone zooming out while the page loads, if only for a frame: its
  // browser fits a page wider than the screen, and everything fixed, the
  // tab bar first, jumps. The viewport tag's minimum-scale=1 rules it out
  // (src/routes/__root.tsx); this says if anything brings it back. The
  // first time, with what sticks out (the outermost of each). A page left
  // wider than the screen once loaded is the `hscroll` check's.
  const sideways: { at: number; width: number; nodes: string[] }[] = [];
  (
    window as unknown as { __screensSideways: typeof sideways }
  ).__screensSideways = sideways;
  // The screen's own width, the layout viewport's once the head (and its
  // viewport tag) is read and before anything can zoom it out: after that
  // the root is as wide as the page. (`screen.width` is the host's.)
  let screenWidth = Number.POSITIVE_INFINITY;
  // What sticks out past the screen's edge, the outermost of each. Not
  // what's fixed, or inside it: that follows the viewport, so once a phone
  // has zoomed out it's as wide as the zoom, never the reason for it.
  const pastEdge = () =>
    [...document.body.querySelectorAll("*")].filter((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.right <= screenWidth + 0.01) return false;
      const parent = el.parentElement?.getBoundingClientRect();
      if (parent && parent.right > screenWidth + 0.01) return false;
      for (let at: Element | null = el; at; at = at.parentElement) {
        const style = getComputedStyle(at);
        if (style.position === "fixed") return false;
        // Inside something that scrolls or clips it sideways: the page
        // isn't any wider for it.
        if (
          at !== el &&
          at !== document.body &&
          at !== document.documentElement &&
          style.overflowX !== "visible"
        )
          return false;
      }
      return true;
    });
  // Failing that, what reaches nearest the edge, a ::before or ::after
  // included (a 44px hit area around a smaller button): fixed or not.
  const nearest = () =>
    [...document.body.querySelectorAll("*")]
      .map((el) => {
        const r = el.getBoundingClientRect();
        let right = r.right;
        let what = "";
        for (const part of ["::before", "::after"] as const) {
          const style = getComputedStyle(el, part);
          if (style.content === "none" || style.position !== "absolute")
            continue;
          const width = Number.parseFloat(style.width) || 0;
          const reach = r.left + r.width / 2 + width / 2;
          if (reach > right) {
            right = reach;
            what = ` (its ${part})`;
          }
        }
        return { el, right, what };
      })
      .sort((x, y) => y.right - x.right)
      .slice(0, 3)
      .map(
        (x) =>
          `nearest ${name(x.el)} to ${x.right.toFixed(3)}${x.what} (${getComputedStyle(x.el).position})`,
      );
  const record = (width: number) => {
    const out = pastEdge()
      .slice(0, 3)
      .map((el) => name(el));
    sideways.push({
      at: Math.round(performance.now()),
      width,
      nodes: out.length
        ? out
        : [
            ...nearest(),
            `body ${document.body.scrollWidth}, inner ${innerWidth}`,
          ],
    });
  };
  const watch = () => {
    if (!document.body) {
      requestAnimationFrame(watch);
      return;
    }
    if (screenWidth === Number.POSITIVE_INFINITY) screenWidth = innerWidth;
    // The layout viewport grew past the screen: the page zoomed out.
    if (innerWidth > screenWidth) {
      if (!sideways.length) record(innerWidth);
      return;
    }
    if (performance.now() < 8_000) requestAnimationFrame(watch);
  };
  requestAnimationFrame(watch);
  // The viewport as it changes while loading: a frame that jumps with no
  // shift inside the page moved with the viewport (its height, its zoom).
  const views: { at: number; view: string }[] = [];
  (window as unknown as { __screensViews: typeof views }).__screensViews =
    views;
  const look = () => {
    const vv = window.visualViewport;
    const root = document.documentElement;
    const view = `inner ${window.innerWidth}×${window.innerHeight}, root ${root.clientWidth}×${root.clientHeight} (scroll ${root.scrollWidth}×${root.scrollHeight}), visual ${Math.round(vv?.width ?? 0)}×${Math.round(vv?.height ?? 0)} at ${vv?.scale ?? 1}, scrollY ${Math.round(window.scrollY)}`;
    if (views.at(-1)?.view !== view)
      views.push({ at: Math.round(performance.now()), view });
    if (performance.now() < 8_000) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
  // The bar's end, part by part, as it changes while loading: a shift there
  // names the part that came late, not only the group that moved (Screens,
  // round 14: "/home · long title · dark" grew 103px at 252 ms, once, and
  // Feedback and the account's place are both 103px).
  const ends: { at: number; parts: string }[] = [];
  (window as unknown as { __screensBarEnd: typeof ends }).__screensBarEnd =
    ends;
  const endParts = () => {
    const end = document.querySelector("[data-bar-end]");
    if (!end) return "none";
    return [...end.querySelectorAll("button, a, [data-testid]")]
      .filter((el) => el.getBoundingClientRect().width > 0)
      .map((el) => {
        const label =
          el.getAttribute("data-testid") ??
          el.getAttribute("aria-label") ??
          el.textContent?.trim().slice(0, 16) ??
          el.tagName.toLowerCase();
        return `${label} ${Math.round(el.getBoundingClientRect().width)}`;
      })
      .join(", ");
  };
  const watchEnd = () => {
    const parts = endParts();
    if (ends.at(-1)?.parts !== parts)
      ends.push({ at: Math.round(performance.now()), parts });
    if (performance.now() < 8_000) requestAnimationFrame(watchEnd);
  };
  requestAnimationFrame(watchEnd);
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & {
          value: number;
          hadRecentInput: boolean;
          sources?: {
            node: Node | null;
            previousRect: DOMRectReadOnly;
            currentRect: DOMRectReadOnly;
          }[];
        };
        const pressed = presses.filter((at) => at <= shift.startTime).at(-1);
        store.push({
          value: shift.value,
          hadRecentInput: shift.hadRecentInput,
          startTime: Math.round(shift.startTime),
          sincePress: pressed === undefined ? null : shift.startTime - pressed,
          sources: (shift.sources ?? []).map((s) => {
            const el =
              s.node instanceof Element ? s.node : s.node?.parentElement;
            const inFrame = Boolean(el?.closest(frame));
            return {
              node: name(s.node),
              frame: inFrame,
              tabBar: Boolean(el?.closest("[data-tab-bar]")),
              barEnd: Boolean(el?.closest("[data-bar-end]")),
              from: box(s.previousRect),
              to: box(s.currentRect),
              html: inFrame ? html(el, 600) : "",
            };
          }),
        });
      }
    }).observe({ type: "layout-shift", buffered: true });
  } catch {
    // A browser without the Layout Instability API: nothing to record.
  }
}

/**
 * A frame shift's evidence from the bar's frames: the frame that moved (the
 * last change up to the shift, as each frame is measured before it paints),
 * the one before it, and the first, each once.
 */
export function shiftFrames(
  bars: readonly BarFrame[],
  at: number,
  element: string,
): ShiftFrames {
  const upTo = bars.filter((b) => b.at <= at);
  const moved = upTo.at(-1) ?? null;
  const before = upTo.at(-2);
  const first = bars[0] ?? null;
  return {
    element,
    first,
    ...(before && before !== first ? { before } : {}),
    moved,
  };
}

/** Frame shifts and a total over MAX_CLS, as findings. */
export async function layoutShifts(page: Page): Promise<Finding[]> {
  const shifts = await page.evaluate(
    () =>
      (
        window as unknown as {
          __screensShifts?: {
            value: number;
            hadRecentInput: boolean;
            startTime: number;
            sincePress: number | null;
            sources: {
              node: string;
              frame: boolean;
              tabBar: boolean;
              barEnd: boolean;
              from: string;
              to: string;
              html: string;
            }[];
          }[];
        }
      ).__screensShifts ?? [],
  );
  const bars = await page.evaluate(
    () =>
      (window as unknown as { __screensBars?: BarFrame[] }).__screensBars ?? [],
  );
  const findings: Finding[] = [];
  const sideways = await page.evaluate(
    () =>
      (
        window as unknown as {
          __screensSideways?: { at: number; width: number; nodes: string[] }[];
        }
      ).__screensSideways ?? [],
  );
  for (const wide of sideways)
    findings.push({
      check: "hscroll",
      element: wide.nodes.join(", ") || "(unknown)",
      detail: `zoomed out to ${wide.width}px while loading, at ${wide.at} ms: everything fixed jumps`,
    });
  const views = await page.evaluate(
    () =>
      (
        window as unknown as {
          __screensViews?: { at: number; view: string }[];
        }
      ).__screensViews ?? [],
  );
  // The viewport just before and after a shift, to say what moved the frame.
  const viewAround = (at: number) => {
    const before = views.filter((v) => v.at <= at).at(-1);
    const after = views.find((v) => v.at > at && v.at <= at + 200);
    return after && before
      ? `; viewport ${before.view} → ${after.view} at ${after.at} ms`
      : before
        ? `; viewport ${before.view}`
        : "";
  };
  const ends = await page.evaluate(
    () =>
      (
        window as unknown as {
          __screensBarEnd?: { at: number; parts: string }[];
        }
      ).__screensBarEnd ?? [],
  );
  // The bar's end's parts just before and after a shift there: which came
  // late, or went.
  const endAround = (at: number) => {
    const before = ends.filter((e) => e.at <= at).at(-1);
    const after = ends.find((e) => e.at > at);
    return `; the bar's end ${before ? `at ${before.at} ms: ${before.parts}` : "(not drawn yet)"}${after ? `, then at ${after.at} ms: ${after.parts}` : ""}`;
  };
  for (const shift of shifts)
    for (const source of shift.sources)
      if (
        source.frame &&
        (shift.sincePress === null || shift.sincePress > PRESS_MS)
      )
        findings.push({
          check: "frame-shift",
          element: source.node,
          detail: `moved ${source.from} → ${source.to} at ${shift.startTime} ms, ${shift.sincePress === null ? "before any press" : `${Math.round(shift.sincePress)} ms after a press`}${source.tabBar ? viewAround(shift.startTime) : ""}${source.barEnd ? endAround(shift.startTime) : ""}`,
          frames: shiftFrames(bars, shift.startTime, source.html),
        });
  const counted = shifts.filter((s) => !s.hadRecentInput);
  const total = counted.reduce((sum, s) => sum + s.value, 0);
  if (total > MAX_CLS) {
    const worst = [...counted].sort((a, b) => b.value - a.value).slice(0, 3);
    findings.push({
      check: "cls",
      element: worst
        .flatMap((s) => s.sources.map((source) => source.node))
        .slice(0, 4)
        .join(", "),
      detail: `CLS ${total.toFixed(3)} > ${MAX_CLS}; largest: ${worst
        .map(
          (s) =>
            `${s.value.toFixed(3)} at ${s.startTime} ms (${s.sources
              .map((source) => `${source.node} ${source.from} → ${source.to}`)
              .join("; ")})`,
        )
        .join(" | ")}`,
    });
  }
  return findings;
}

/**
 * The frame's parts that `frame-same` holds still: the bar, its start (the
 * wordmark and product tabs, from 1100px) and the account cluster at its
 * end (docs/PRODUCT-MODEL.md §2.2).
 */
export const FRAME_REGIONS = {
  bar: '[data-slot="app-bar"]',
  start: '[data-frame-region="start"]',
  account: '[data-slot="account-cluster"]',
} as const;
export type FrameRegion = keyof typeof FRAME_REGIONS;

/** A region's box in CSS pixels, whole; null where it isn't drawn. */
export type RegionBox = { x: number; y: number; w: number; h: number };
export type FrameBoxes = Record<FrameRegion, RegionBox | null>;

/** Which of a box's numbers to compare, per region. */
export type FrameProps = Record<FrameRegion, readonly (keyof RegionBox)[]>;

/** Every number of every region: first paint against settled. */
export const ALL_FRAME_PROPS: FrameProps = {
  bar: ["x", "y", "w", "h"],
  start: ["x", "y", "w", "h"],
  account: ["x", "y", "w", "h"],
};

/**
 * Between products, the start's width is the one thing that may change:
 * the current product's tab is a pill, and each name is its own width.
 */
export const ACROSS_PRODUCTS_PROPS: FrameProps = {
  ...ALL_FRAME_PROPS,
  start: ["x", "y", "h"],
};

/** How far a box may differ, in CSS pixels: rounding, not movement. */
export const FRAME_TOLERANCE = 1;

/**
 * Each frame region's box now, in the page: serialized whole, so it uses
 * nothing from outside itself.
 */
export function measureFrame(regions: Record<string, string>): {
  boxes: Record<string, { x: number; y: number; w: number; h: number } | null>;
  scrollY: number;
} {
  const boxes: Record<
    string,
    { x: number; y: number; w: number; h: number } | null
  > = {};
  for (const [region, selector] of Object.entries(regions)) {
    // The first that's drawn: a loading frame and the page's own can both
    // be in the document.
    const r = [...document.querySelectorAll(selector)]
      .map((el) => el.getBoundingClientRect())
      .find((box) => box.width > 0 && box.height > 0);
    boxes[region] =
      r && r.width > 0 && r.height > 0
        ? {
            x: Math.round(r.x),
            y: Math.round(r.y),
            w: Math.round(r.width),
            h: Math.round(r.height),
          }
        : null;
  }
  return { boxes, scrollY: Math.round(window.scrollY) };
}

/**
 * Records the frame's boxes at its first paint: an init script, so it's in
 * place before the page's own code. Each animation frame runs before that
 * frame's paint, so the first one that finds the bar drawn has what the
 * first paint shows. Read with `frameSame`.
 */
export function recordFirstFrame(regions: Record<string, string>): void {
  type Boxes = Record<
    string,
    { x: number; y: number; w: number; h: number } | null
  >;
  const store = window as unknown as {
    __screensFirstFrame?: { boxes: Boxes; scrollY: number; at: number };
  };
  const measure = (): Boxes => {
    const boxes: Boxes = {};
    for (const [region, selector] of Object.entries(regions)) {
      const r = document.querySelector(selector)?.getBoundingClientRect();
      boxes[region] =
        r && r.width > 0 && r.height > 0
          ? {
              x: Math.round(r.x),
              y: Math.round(r.y),
              w: Math.round(r.width),
              h: Math.round(r.height),
            }
          : null;
    }
    return boxes;
  };
  const bar = Object.values(regions)[0] ?? "";
  /** Whether the parser has passed the element: a node after it, or after an ancestor. */
  const followed = (el: Element): boolean => {
    for (let n: Node | null = el; n && n !== document.body; n = n.parentNode)
      if (n.nextSibling) return true;
    return false;
  };
  const tick = () => {
    const el = document.querySelector(bar);
    const drawn = el?.getBoundingClientRect();
    // The parser can yield, and a frame run, partway through the bar's own
    // HTML: the wordmark drawn and the account cluster not yet parsed. That
    // is the network's chunking, not the page's code, and it read as "account
    // appeared" on a random route about one run in three. So the first frame
    // is the first one after the bar's closing tag: something follows it in
    // the document, or the document is parsed. A cluster the page itself
    // adds later (a Suspense fallback swapped in) still shows as appeared.
    const parsed =
      document.readyState !== "loading" ||
      (el !== null && el !== undefined && followed(el));
    if (drawn && drawn.height > 0 && parsed) {
      store.__screensFirstFrame = {
        boxes: measure(),
        scrollY: Math.round(window.scrollY),
        at: Math.round(performance.now()),
      };
      return;
    }
    // A page without the frame (the sign-in page's own) stops looking.
    if (performance.now() < 30_000) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/**
 * How the frame differs between two measures, as findings: a region that
 * appeared or went away, or moved or changed size by more than
 * FRAME_TOLERANCE in one of the numbers `props` compares. `when` names the
 * two measures ("first paint → settled").
 */
export function frameChanges(
  before: FrameBoxes,
  after: FrameBoxes,
  when: string,
  props: FrameProps = ALL_FRAME_PROPS,
): Finding[] {
  const findings: Finding[] = [];
  const box = (b: RegionBox) => `${b.x},${b.y} ${b.w}×${b.h}`;
  for (const region of Object.keys(FRAME_REGIONS) as FrameRegion[]) {
    const a = before[region];
    const b = after[region];
    if (a === null && b === null) continue;
    if (a === null || b === null) {
      findings.push({
        check: "frame-same",
        element: FRAME_REGIONS[region],
        detail: `${region} ${a === null ? "appeared" : "went away"} (${when}: ${a ? box(a) : "none"} → ${b ? box(b) : "none"})`,
      });
      continue;
    }
    const moved = props[region].filter(
      (p) => Math.abs(a[p] - b[p]) > FRAME_TOLERANCE,
    );
    if (moved.length > 0)
      findings.push({
        check: "frame-same",
        element: FRAME_REGIONS[region],
        detail: `${region} changed ${moved.join(", ")} (${when}: ${box(a)} → ${box(b)})`,
      });
  }
  return findings;
}

/** Boxes as measured in the page, with every region present (null if not). */
export function frameBoxes(
  measured: Record<string, RegionBox | null>,
): FrameBoxes {
  return {
    bar: measured.bar ?? null,
    start: measured.start ?? null,
    account: measured.account ?? null,
  };
}

/** The frame as it stands now, to hand `frameSame` as the settled frame. */
export function settledFrame(page: Page): Promise<SettledFrame> {
  return page.evaluate(measureFrame, FRAME_REGIONS);
}

type SettledFrame = Awaited<ReturnType<typeof measureFrame>>;

/**
 * The frame at its first paint against the frame settled, as findings.
 * Settled is the page loaded, before the state's own steps: a sheet or
 * menu the state opens scales the page behind it on purpose, which isn't
 * the frame moving. Scrolled since, its top isn't compared: a bar that
 * scrolls with the page has moved with it, not under it.
 */
export async function frameSame(
  page: Page,
  settled?: SettledFrame,
): Promise<Finding[]> {
  const first = await page.evaluate(
    () =>
      (
        window as unknown as {
          __screensFirstFrame?: {
            boxes: Record<string, RegionBox | null>;
            scrollY: number;
          };
        }
      ).__screensFirstFrame ?? null,
  );
  if (first === null) return [];
  const now = settled ?? (await settledFrame(page));
  const props: FrameProps =
    now.scrollY === first.scrollY
      ? ALL_FRAME_PROPS
      : {
          bar: ["x", "w", "h"],
          start: ["x", "w", "h"],
          account: ["x", "w", "h"],
        };
  return frameChanges(
    frameBoxes(first.boxes),
    frameBoxes(now.boxes),
    "first paint → settled",
    props,
  );
}

/**
 * The level-1 headings the accessibility tree has: exactly one. A sheet,
 * dialog or menu open over the page takes the page out of the tree, its
 * <h1> with it, as it should: the popup's own name titles it then.
 */
export async function oneH1(page: Page): Promise<Finding[]> {
  const modal = page.locator(
    '[role="dialog"]:visible, [role="alertdialog"]:visible, [role="menu"]:visible',
  );
  if (await modal.count()) return [];
  const h1s = page.getByRole("heading", { level: 1 });
  const names = await h1s.evaluateAll((els) =>
    els.map(
      (el) =>
        `${el.tagName.toLowerCase()} "${(el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 50)}"`,
    ),
  );
  if (names.length === 1) return [];
  return [
    {
      check: "h1",
      element: names.join(", ") || "(none)",
      detail:
        names.length === 0
          ? "no level-1 heading: a page is titled by one <h1>"
          : `${names.length} level-1 headings: a page has one <h1>`,
    },
  ];
}

/**
 * Google's button (docs/PRODUCT-MODEL.md §4.4 rule 12; Google's branding
 * guidelines): its fill is Google's (`--google-fill`) in whatever state the
 * capture caught it in, hovered, focused or pressed, and nothing inside it
 * paints a fill, a picture or a shadow behind the G. The G's own paths are
 * its four colors, so they aren't looked at. Serialized into the page
 * whole, so it uses nothing from outside itself.
 */
export function inspectBrandFill(): {
  check: "brand-fill";
  element: string;
  detail: string;
}[] {
  const out: { check: "brand-fill"; element: string; detail: string }[] = [];
  const buttons = [
    ...document.querySelectorAll<HTMLElement>('[data-slot="google-button"]'),
  ];
  if (buttons.length === 0) return out;
  // The token as this theme resolves it, read off an element that has it.
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:absolute;visibility:hidden;background-color:var(--google-fill)";
  document.body.append(probe);
  const fill = getComputedStyle(probe).backgroundColor;
  probe.remove();
  const clear = (color: string) =>
    color === "transparent" || /^rgba\(.*,\s*0\)$/.test(color);
  for (const button of buttons) {
    // Test mode's stand-in has no G and leads to no Google: it's the kit's
    // own button (src/components/ui/google-button.tsx), not Google's.
    if (!button.querySelector("svg")) continue;
    const element = `a[data-slot=google-button] "${(button.textContent ?? "").trim()}"`;
    const own = getComputedStyle(button).backgroundColor;
    if (own !== fill)
      out.push({
        check: "brand-fill",
        element,
        detail: `its fill is ${own}, not Google's ${fill}`,
      });
    for (const inner of button.querySelectorAll("*")) {
      // Inside the G: its colored paths, which are the mark itself.
      if (inner.parentElement?.closest("svg")) continue;
      const style = getComputedStyle(inner);
      const paints = [
        clear(style.backgroundColor) ? null : `a ${style.backgroundColor} fill`,
        style.backgroundImage === "none" ? null : "a background picture",
        style.boxShadow === "none" ? null : "a shadow",
      ].filter((p): p is string => p !== null);
      if (paints.length > 0)
        out.push({
          check: "brand-fill",
          element: `${element} > ${inner.tagName.toLowerCase()}`,
          detail: `${paints.join(" and ")} inside the button, behind the G`,
        });
    }
  }
  return out;
}

/** A labeled figure on the page: its `data-figure` label and what it reads. */
export type ShownFigure = { label: string; text: string; element: string };

/**
 * The figures shown more than once (docs/PRODUCT-MODEL.md §4.2 rule 5): a
 * figure of the student's (credits, GPA, GenEds) has one home on a screen.
 * Two places with the same label are a repeat whether or not they agree,
 * and two that disagree are worse. Pure, so it's tested on its own
 * (scripts/screens-states.test.ts); `inspectFigures` reads the page.
 */
export function repeatedFigures(
  figures: readonly ShownFigure[],
): { check: "repeat"; element: string; detail: string }[] {
  const byLabel = new Map<string, ShownFigure[]>();
  for (const f of figures)
    byLabel.set(f.label, [...(byLabel.get(f.label) ?? []), f]);
  return [...byLabel]
    .filter(([, shown]) => shown.length > 1)
    .map(([label, shown]) => ({
      check: "repeat" as const,
      element: shown.map((f) => `${f.element} "${f.text}"`).join(" + "),
      detail: `${label} shows ${shown.length} times: a figure has one home on a screen`,
    }));
}

/**
 * The page's labeled figures (`data-figure`) a person can see: not in an
 * open popup, a menu or a sheet (each is its own view, over the page), not
 * hidden or visually hidden. Serialized into the page whole, so it uses
 * nothing from outside itself.
 */
export function inspectFigures(): ShownFigure[] {
  const LAYER =
    "[role=dialog], [role=alertdialog], [role=menu], [role=listbox], [role=tooltip], [data-floating], [data-base-ui-portal], [data-sonner-toaster]";
  const out: ShownFigure[] = [];
  for (const el of document.querySelectorAll<HTMLElement>("[data-figure]")) {
    if (el.closest(LAYER)) continue;
    if (
      !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    )
      continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) continue;
    const cs = getComputedStyle(el);
    if (
      /inset\(50%\)/.test(cs.clipPath) ||
      (cs.clip !== "auto" && cs.clip !== "")
    )
      continue;
    out.push({
      label: el.getAttribute("data-figure") ?? "",
      text: (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40),
      element: `${el.tagName.toLowerCase()}[data-figure="${el.getAttribute("data-figure")}"]`,
    });
  }
  return out;
}

/** A figure shown twice in one capture (rule 5). */
export async function figureRepeats(page: Page): Promise<Finding[]> {
  return repeatedFigures(await page.evaluate(inspectFigures));
}

/** The smallest text a phone's field can have before focus zooms the page. */
export const MIN_FIELD_PX = 16;

/** Inputs with nothing to type in: iOS doesn't zoom into them. */
const NO_TYPING = new Set(
  "button submit reset color checkbox radio range file image hidden".split(" "),
);

export type ShownField = {
  /** "input", "textarea", "select", or a `contenteditable`'s element. */
  tag: string;
  /** An input's type. */
  type?: string;
  name: string;
  /** Its text's size, in px. */
  size: number;
};

/**
 * Fields on a phone whose text is under 16px: iOS Safari zooms the page in
 * when one is focused, and doesn't zoom back. `src/styles.css` sets them all
 * at once; this reads what each one ends up with.
 */
export function undersizedFields(fields: readonly ShownField[]): Finding[] {
  return fields
    .filter(
      (field) =>
        field.size < MIN_FIELD_PX &&
        !(field.tag === "input" && NO_TYPING.has(field.type ?? "text")),
    )
    .map((field) => ({
      check: "field-size",
      element: `${field.tag} "${field.name}"`,
      detail: `its text is ${field.size}px: under ${MIN_FIELD_PX}px, focusing it zooms iOS Safari in`,
    }));
}

/** The visible fields, read in the page. */
export function inspectFields(): ShownField[] {
  return [
    ...document.querySelectorAll<HTMLElement>(
      "input, textarea, select, [contenteditable=true]",
    ),
  ]
    .filter((field) => field.checkVisibility())
    .map((field) => ({
      tag: field.tagName.toLowerCase(),
      ...(field instanceof HTMLInputElement ? { type: field.type } : {}),
      name:
        field.getAttribute("aria-label") ??
        field.getAttribute("placeholder") ??
        field.id,
      size: Number.parseFloat(getComputedStyle(field).fontSize),
    }));
}

export async function smallFields(
  page: Page,
  viewport: Viewport,
): Promise<Finding[]> {
  if (viewport !== "phone") return [];
  return undersizedFields(await page.evaluate(inspectFields));
}

/** A panel header's height (docs/PRODUCT-MODEL.md §4 rule 17). */
export const PANEL_HEADER_HEIGHT = 48;

/**
 * A panel's anatomy (rule 17): one header row of 48px, a phone's drill-in's
 * Back bar in place of the tool strip rather than under it, and one scroll
 * area in a workbench's panel; and in every panel header on the page, the
 * title level with its actions. Search's header is its field, its title for a
 * screen reader alone; a panel the drawer hides at peek has no height and
 * isn't read.
 */
export async function panelAnatomy(page: Page): Promise<Finding[]> {
  const found = await page.evaluate(inspectPanels, PANEL_HEADER_HEIGHT);
  return found.map((f) => ({ check: "panel-anatomy", ...f }));
}

/**
 * `panelAnatomy`'s reading, in the page. Serialized into the page whole, so
 * it uses nothing from outside itself.
 */
export function inspectPanels(
  height: number,
): { element: string; detail: string }[] {
  const out: { element: string; detail: string }[] = [];
  const shown = (el: Element): boolean => {
    const r = el.getBoundingClientRect();
    return (
      r.width > 0 &&
      r.height > 0 &&
      el.checkVisibility({ visibilityProperty: true, opacityProperty: true })
    );
  };
  const words = (el: Element): string =>
    `"${(el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 50)}"`;
  const name = (el: Element): string => {
    const id = el.id ? `#${el.id}` : "";
    const header = el.getAttribute("data-panel-header");
    const attr =
      header === null
        ? ""
        : header
          ? `[data-panel-header=${header}]`
          : "[data-panel-header]";
    return `${el.tagName.toLowerCase()}${id}${attr}`;
  };

  const middle = (el: Element): number => {
    const r = el.getBoundingClientRect();
    return r.top + r.height / 2;
  };
  for (const header of document.querySelectorAll("[data-panel-header]")) {
    const title = header.querySelector("h2, [aria-current=page]");
    if (!title || !shown(header) || header.closest("[inert]")) continue;
    for (const action of header.querySelectorAll("button, a[href]")) {
      if (!shown(action) || title.contains(action)) continue;
      const off = middle(title) - middle(action);
      // A drill-in's name a screen reader alone hears has no line to be on.
      if (title.getBoundingClientRect().height > 1 && Math.abs(off) > 1)
        out.push({
          element: `${name(header)} ${words(header)}`,
          detail: `the title sits ${Math.abs(off).toFixed(1)}px ${off < 0 ? "above" : "below"} ${words(action)}: a panel's header is one line`,
        });
    }
  }

  for (const panel of document.querySelectorAll("[data-workbench-panel]")) {
    if (!shown(panel)) continue;
    // The scheduler keeps each visited view mounted as a layer; only the
    // active one is the panel you see.
    const view =
      panel.querySelector(":scope > [data-layer][data-active]") ?? panel;
    const within = (el: Element) =>
      !el.closest("[data-layer]:not([data-active])") && shown(el);

    const headers = [...view.querySelectorAll("[data-panel-header]")].filter(
      within,
    );
    if (headers.length > 1)
      out.push({
        element: headers.map((h) => `${name(h)} ${words(h)}`).join(", "),
        detail: `${headers.length} header rows: a panel has one (a drill-in's Back bar replaces the header)`,
      });
    for (const h of headers) {
      const px = h.getBoundingClientRect().height;
      if (Math.abs(px - height) > 1)
        out.push({
          element: `${name(h)} ${words(h)}`,
          detail: `the header is ${Math.round(px)}px: a panel's is ${height}px`,
        });
    }

    const scrollers = [view, ...view.querySelectorAll("*")].filter((el) => {
      if (!(el instanceof HTMLElement) || !within(el)) return false;
      const y = getComputedStyle(el).overflowY;
      return (
        (y === "auto" || y === "scroll") &&
        el.scrollHeight > el.clientHeight + 1
      );
    });
    if (scrollers.length > 1)
      out.push({
        element: scrollers.map((el) => `${name(el)} ${words(el)}`).join(", "),
        detail: `${scrollers.length} scroll areas: a panel scrolls in one`,
      });
  }

  // A drill-in's Back bar is the drawer's one header row: the tool strip
  // steps aside for it.
  const drill = [
    ...document.querySelectorAll('[data-panel-header="drill"]'),
  ].find(shown);
  const strip = [...document.querySelectorAll("[data-tool-strip]")].find(shown);
  if (drill && strip)
    out.push({
      element: `${name(drill)} ${words(drill)}`,
      detail: "the tool strip shows over a drill-in's Back bar: one header row",
    });
  return out;
}

/** An element you can press, or a disabled one, and its computed cursor. */
export type ShownCursor = {
  element: string;
  cursor: string;
  off: boolean;
  /** Found by its click handler: not a control by its tag or role. */
  handler?: boolean;
};

/**
 * Cursors a control picks on purpose: a drag's grab, a resize edge's
 * arrows, the calendar's crosshair where a drag draws a block.
 */
const DELIBERATE_CURSOR = /^(?:grab|grabbing|move|crosshair|.*-resize)$/;

/**
 * Everything you can press shows the pointer, and everything disabled shows
 * not-allowed (docs/RULES.md §7). One rule in styles.css's base layer gives it.
 */
export function wrongCursors(shown: readonly ShownCursor[]): Finding[] {
  return shown
    .filter(({ cursor, off }) =>
      off
        ? cursor !== "not-allowed"
        : cursor !== "pointer" && !DELIBERATE_CURSOR.test(cursor),
    )
    .map(({ element, cursor, off }) => ({
      check: "cursor",
      element,
      detail: off
        ? `it's disabled and shows the \`${cursor}\` cursor, not not-allowed`
        : `you can press it and it shows the \`${cursor}\` cursor`,
    }));
}

/**
 * The visible controls by tag and role, and anything else with a click
 * handler of React's own (a row clickable without a button), read in the
 * page. Two kinds have a handler and aren't pressable: a container that hears
 * its items' clicks on their way up (a menu, Base UI's own handler; the
 * calendar's grid, `presentation`, where a click on no class closes the course
 * you're in), and a tooltip's trigger with no press of its own
 * (`data-presses`, ~/ui/tooltip). Only roles seen with a handler are here:
 * one more would hide a card someone made clickable.
 */
export function inspectCursors(): ShownCursor[] {
  const CONTROLS =
    "button, a[href], select, summary, label:has(input[type=checkbox], input[type=radio]), input[type=checkbox], input[type=radio], [role=button], [role=tab], [role^=menuitem], [role=option], [role=radio], [role=checkbox], [role=switch], [role=link]";
  const CONTAINERS = "[role=menu], [role=presentation]";
  const FIELDS = "input, textarea, [contenteditable=true]";
  const ONLY_TOOLTIP = "[data-slot=tooltip-trigger]:not([data-presses])";
  const OFF = ":disabled, [aria-disabled=true], [data-disabled]";
  const clicks = (el: Element): boolean => {
    const key = Object.keys(el).find((k) => k.startsWith("__reactProps$"));
    const props = key
      ? (el as unknown as Record<string, { onClick?: unknown }>)[key]
      : undefined;
    return typeof props?.onClick === "function";
  };
  return [...document.querySelectorAll<HTMLElement>("body *")]
    .filter(
      (el) =>
        el.checkVisibility() &&
        !el.closest("[inert], svg") &&
        (el.matches(CONTROLS) ||
          (clicks(el) &&
            !el.matches(`${FIELDS}, ${CONTAINERS}, ${ONLY_TOOLTIP}`))),
    )
    .map((el) => ({
      element: `${el.tagName.toLowerCase()} "${(
        el.getAttribute("aria-label") ??
        el.textContent ??
        ""
      )
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 60)}"`,
      cursor: getComputedStyle(el).cursor,
      off: el.closest(OFF) !== null,
      handler: !el.matches(CONTROLS),
    }));
}

export async function cursors(page: Page): Promise<Finding[]> {
  return wrongCursors(await page.evaluate(inspectCursors));
}

/** What one Tab stop drew that isn't there once focus has moved on. */
export type FocusStop = {
  element: string;
  /** Not drawn: no size, nothing of it shows (`opacity: 0`), or off an edge. */
  unseen: boolean;
  /** Every outline, ring or fill focus drew, and where. */
  marks: {
    /** "row" is the list row the stop is the main control of. */
    on: "self" | "row" | "around" | "inside";
    kind: "ring" | "fill";
    detail: string;
    /** A ring's strongest line against the surface it's drawn over, 1 to 21. */
    contrast?: number;
  }[];
  /** It's a list row's main control: the ring belongs on the row. */
  row: boolean;
};

/**
 * Starts the Tab walk: a function in the page that names what has focus and
 * what it drew. A mark counts by its difference: what's drawn on the
 * control, around it or in it with focus there and not after, so a card's
 * own edge or a popover's shadow isn't taken for a ring.
 */
export function watchFocus(): void {
  const still = document.createElement("style");
  // Read where a ring ends up, not partway in.
  still.textContent =
    "*, *::before, *::after { transition: none !important; animation: none !important }";
  document.head.append(still);
  type Where = FocusStop["marks"][number]["on"];
  type Drawn = {
    ring: string;
    fill: string;
    colors: string[];
    /** Its border's color: the kit's ring is that line and the halo. */
    border: string;
  };
  type Read = { on: Where; el: Element; pseudo: string | null; was: Drawn };
  const clear = (color: string) => /^rgba\(.*, 0\)$|\/ 0\)$/.test(color);
  // A pixel to lay colors over each other on, in whatever form CSS has them.
  const pixel = Object.assign(document.createElement("canvas"), {
    width: 1,
    height: 1,
  }).getContext("2d", { willReadFrequently: true });
  /** The luminance (WCAG's) of `colors` painted in order, the last on top. */
  const luminance = (colors: readonly string[]): number => {
    if (!pixel) return 0;
    for (const color of colors) {
      pixel.fillStyle = color;
      pixel.fillRect(0, 0, 1, 1);
    }
    const [r = 0, g = 0, b = 0] = [...pixel.getImageData(0, 0, 1, 1).data].map(
      (v) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4),
    );
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  /** The fills under an element's edge, the page's first. */
  const under = (el: Element): string[] => {
    const fills: string[] = [];
    for (let up = el.parentElement; up; up = up.parentElement)
      fills.unshift(getComputedStyle(up).backgroundColor);
    return ["#fff", ...fills];
  };
  /** A line's contrast with the surface it's drawn over. */
  const contrastOn = (el: Element, color: string): number => {
    const surface = under(el);
    const [a = 0, b = 0] = [luminance(surface), luminance([...surface, color])]
      .sort((x, y) => y - x)
      .map((l) => l + 0.05);
    return a / b;
  };
  /** What an element or its pseudo-element draws now. */
  const draws = (el: Element, pseudo: string | null): Drawn => {
    const css = getComputedStyle(el, pseudo);
    if (pseudo && css.content === "none")
      return { ring: "", fill: "", colors: [], border: "" };
    const rings: string[] = [];
    const colors: string[] = [];
    const width = Number.parseFloat(css.outlineWidth);
    if (css.outlineStyle !== "none" && width > 0 && !clear(css.outlineColor)) {
      rings.push(`outline ${css.outlineWidth} ${css.outlineColor}`);
      colors.push(css.outlineColor);
    }
    // Layers apart: a comma outside a color's own parentheses.
    for (const layer of css.boxShadow.split(/,(?![^(]*\))/)) {
      const color = layer.match(/[a-z-]+\([^)]*\)|#[0-9a-f]+/i)?.[0];
      const lengths = layer.replace(color ?? "", "").match(/-?[\d.]+px/g);
      const spread = Number.parseFloat(lengths?.[3] ?? "0");
      if (color && !clear(color) && spread > 0) {
        rings.push(`shadow ${spread}px ${color}`);
        colors.push(color);
      }
    }
    const fill = clear(css.backgroundColor) ? "" : css.backgroundColor;
    return {
      ring: rings.join(" + "),
      fill: `${fill}${css.textDecorationLine === "none" ? "" : css.textDecorationColor}`,
      colors,
      border:
        Number.parseFloat(css.borderTopWidth) > 0 && !clear(css.borderTopColor)
          ? css.borderTopColor
          : "",
    };
  };
  /**
   * The row a stop is the main control of: a press on the row's own space
   * lands on it (it, or its pseudo-element, covers the row), or it fills
   * most of the row. A row's ⋯ or copy button isn't one, and rings itself.
   */
  const rowOf = (el: HTMLElement): Element | null => {
    const row = el.parentElement?.closest("[data-glide-item]");
    if (!row) return null;
    const covers = ["::before", "::after"].some((pseudo) => {
      const css = getComputedStyle(el, pseudo);
      return (
        css.content !== "none" &&
        css.position === "absolute" &&
        [css.top, css.right, css.bottom, css.left].every((at) => at === "0px")
      );
    });
    if (covers && el.offsetParent === row) return row;
    const area = (of: Element) => {
      const box = of.getBoundingClientRect();
      return box.width * box.height;
    };
    return area(el) > area(row) * 0.6 ? row : null;
  };
  let last: { el: Element; stop: FocusStop; reads: Read[] } | null = null;
  const seen = new Set<Element>();
  const settle = (): FocusStop | null => {
    if (!last) return null;
    for (const { on, el, pseudo, was } of last.reads) {
      const now = draws(el, pseudo);
      if (was.ring !== "" && was.ring !== now.ring) {
        const lines =
          was.border !== "" && was.border !== now.border
            ? [...was.colors, was.border]
            : was.colors;
        last.stop.marks.push({
          on,
          kind: "ring",
          detail: was.ring,
          contrast: Math.max(...lines.map((line) => contrastOn(el, line))),
        });
      }
      if (was.fill !== "" && was.fill !== now.fill)
        last.stop.marks.push({ on, kind: "fill", detail: was.fill });
    }
    const { stop } = last;
    last = null;
    return stop;
  };
  (
    window as unknown as {
      __focusStop: () => { left: FocusStop | null; done: boolean };
    }
  ).__focusStop = () => {
    const el = document.activeElement;
    // Round to the same stop (a dialog's only control): it's read at rest by
    // taking focus off it, since Tab never does.
    if (last && last.el === el && el instanceof HTMLElement) el.blur();
    const left = settle();
    if (!el || el === document.body || seen.has(el))
      return { left, done: true };
    seen.add(el);
    // A dialog's edge (Base UI's), which hands focus on round its inside.
    if (el.hasAttribute("data-base-ui-focus-guard"))
      return { left, done: false };
    const row = el instanceof HTMLElement ? rowOf(el) : null;
    const reads: Read[] = [];
    const read = (on: Where, of: Element) => {
      for (const pseudo of [null, "::before", "::after"])
        reads.push({ on, el: of, pseudo, was: draws(of, pseudo) });
    };
    read("self", el);
    if (row) read("row", row);
    for (let up = el.parentElement, n = 0; up && n < 4; n++) {
      if (up !== row) read("around", up);
      up = up.parentElement;
    }
    for (const part of el.querySelectorAll("*")) read("inside", part);
    // A field drawn by what's beside it (a file's drop area).
    if (el.nextElementSibling) read("around", el.nextElementSibling);
    // A file field is drawn by its label, the box you press.
    const face =
      el instanceof HTMLInputElement && el.type === "file"
        ? (el.labels?.[0] ?? el)
        : el;
    const box = face.getBoundingClientRect();
    let opacity = 1;
    for (let up: Element | null = face; up; up = up.parentElement)
      opacity *= Number.parseFloat(getComputedStyle(up).opacity);
    last = {
      el,
      reads,
      stop: {
        element: `${el.tagName.toLowerCase()} "${(
          el.getAttribute("aria-label") ??
          el.textContent ??
          ""
        )
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 60)}"`,
        unseen:
          box.width < 2 ||
          box.height < 2 ||
          opacity === 0 ||
          // Off any edge, where focus should have brought it on screen.
          box.right <= 0 ||
          box.bottom <= 0 ||
          box.left >= window.innerWidth ||
          box.top >= window.innerHeight,
        marks: [],
        row: row !== null,
      },
    };
    return { left, done: false };
  };
}

/** The least a ring stands out from its surface (WCAG 1.4.11). */
const RING_CONTRAST = 3;

/** What's wrong with where focus shows, stop by stop (docs/RULES.md §8). */
export function wrongFocus(stops: readonly FocusStop[]): Finding[] {
  return stops.flatMap(({ element, unseen, marks, row }): Finding[] => {
    const rings = marks.filter((m) => m.kind === "ring");
    const bad = (detail: string) => [
      { check: "focus" as const, element, detail },
    ];
    if (unseen) return bad("Tab stops on it and it isn't drawn");
    if (rings.length === 0) return bad("Tab stops on it and it draws no ring");
    if (row && !rings.some((m) => m.on === "row"))
      return bad(
        `a row's ring is on ${rings.map((m) => m.on).join(", ")}, not on the row`,
      );
    const strongest = Math.max(...rings.map((m) => m.contrast ?? 0));
    if (strongest < RING_CONTRAST)
      return bad(
        `its ring is ${strongest.toFixed(1)}:1 against what it's on, under ${RING_CONTRAST}:1 (${rings.map((m) => m.detail).join("; ")})`,
      );
    return [];
  });
}

/** The most Tab stops a walk takes: past this, they repeat a list's rows. */
const MAX_STOPS = 70;

/** Tabs through the page and checks every stop. Last: it moves focus. */
export async function focusRings(page: Page): Promise<Finding[]> {
  return wrongFocus(await focusStops(page));
}

export async function focusStops(page: Page): Promise<FocusStop[]> {
  await page.evaluate(watchFocus);
  const stops: FocusStop[] = [];
  for (let n = 0; n < MAX_STOPS; n++) {
    await page.keyboard.press("Tab");
    const { left, done } = await page.evaluate(() =>
      (
        window as unknown as {
          __focusStop: () => { left: FocusStop | null; done: boolean };
        }
      ).__focusStop(),
    );
    if (left) stops.push(left);
    if (done) break;
  }
  return stops;
}

/**
 * Covered and clipped text, filled buttons per view and sideways scroll,
 * read in the page. Serialized into the page whole, so it uses nothing
 * from outside itself.
 */
export function inspectPage(): {
  check: "covered" | "clipped" | "primary" | "hscroll";
  element: string;
  detail: string;
}[] {
  type Box = { l: number; t: number; r: number; b: number };
  type Out = {
    check: "covered" | "clipped" | "primary" | "hscroll";
    element: string;
    detail: string;
  };
  const out: Out[] = [];
  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;

  const short = (el: Element | null): string => {
    if (!el) return "?";
    const tag = el.tagName.toLowerCase();
    const id = el.id ? `#${el.id}` : "";
    const slot = el.getAttribute("data-slot");
    const testid = el.getAttribute("data-testid");
    const attr = slot
      ? `[data-slot=${slot}]`
      : testid
        ? `[data-testid=${testid}]`
        : "";
    const classes =
      typeof el.className === "string"
        ? el.className
            .split(/\s+/)
            .filter((c) => c && !c.includes(":"))
            .slice(0, 3)
        : [];
    return `${tag}${id}${attr}${classes.map((c) => `.${c}`).join("")}`;
  };
  const words = (el: Element): string => {
    const t = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    const label = el.getAttribute("aria-label");
    return t ? ` "${t.slice(0, 60)}"` : label ? ` [${label.slice(0, 60)}]` : "";
  };
  const describe = (el: Element): string =>
    `${el.parentElement ? `${short(el.parentElement)} > ` : ""}${short(el)}${words(el)}`;

  const positioned = (el: Element, kinds: string[]): Element | null => {
    for (let a: Element | null = el; a; a = a.parentElement)
      if (kinds.includes(getComputedStyle(a).position)) return a;
    return null;
  };

  /**
   * What of `rect` shows through its ancestors' overflow: scroll
   * containers just narrow it (you can scroll to the rest), and the first
   * ancestor that hides overflow and cuts it off by more than the
   * tolerance is reported. Null when nothing shows (scrolled away, or
   * hidden on purpose, as a closed panel's contents are).
   */
  const through = (
    rect: Box,
    from: Element,
    tolerance: { x: number; y: number },
  ): { box: Box | null; cut?: { by: Element; axis: string; lost: number } } => {
    const box = { ...rect };
    let cut: { by: Element; axis: string; lost: number } | undefined;
    for (
      let a: Element | null = from;
      a && a !== document.body && a !== document.documentElement;
      a = a.parentElement
    ) {
      const cs = getComputedStyle(a);
      const fixed = cs.position === "fixed";
      if (cs.overflowX !== "visible" || cs.overflowY !== "visible") {
        const r = a.getBoundingClientRect();
        const inner = {
          l: r.left + a.clientLeft,
          t: r.top + a.clientTop,
          r: r.left + a.clientLeft + a.clientWidth,
          b: r.top + a.clientTop + a.clientHeight,
        };
        for (const axis of ["x", "y"] as const) {
          const overflow = axis === "x" ? cs.overflowX : cs.overflowY;
          if (overflow === "visible") continue;
          const [lo, hi] =
            axis === "x" ? (["l", "r"] as const) : (["t", "b"] as const);
          const lost =
            Math.max(0, inner[lo] - box[lo]) + Math.max(0, box[hi] - inner[hi]);
          const hides = overflow === "hidden" || overflow === "clip";
          const size = box[hi] - box[lo];
          if (
            hides &&
            !cut &&
            lost >
              (axis === "x"
                ? tolerance.x
                : Math.max(tolerance.y, size * 0.35)) &&
            box[hi] > inner[lo] &&
            box[lo] < inner[hi]
          )
            cut = { by: a, axis, lost: Math.round(lost) };
          box[lo] = Math.max(box[lo], inner[lo]);
          box[hi] = Math.min(box[hi], inner[hi]);
        }
        if (box.l >= box.r || box.t >= box.b) return { box: null };
      }
      // A fixed element escapes its ancestors' overflow.
      if (fixed) break;
    }
    return { box, cut };
  };

  /** Truncated on purpose: the kit's `truncate` or `line-clamp-*`. */
  const truncates = (el: Element, upTo: Element): boolean => {
    for (let a: Element | null = el; a; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (
        cs.textOverflow === "ellipsis" ||
        (cs.getPropertyValue("-webkit-line-clamp") || "none") !== "none"
      )
        return true;
      if (a === upTo) break;
    }
    return false;
  };

  /** Hidden from sight on purpose: `sr-only` and the like. */
  const visuallyHidden = (el: Element): boolean => {
    for (
      let a: Element | null = el, i = 0;
      a && i < 4;
      a = a.parentElement, i++
    ) {
      const cs = getComputedStyle(a);
      const r = a.getBoundingClientRect();
      if (cs.clip !== "auto" && cs.clip !== "") return true;
      if (/inset\(50%\)/.test(cs.clipPath)) return true;
      if (r.width <= 1 && r.height <= 1) return true;
    }
    return false;
  };

  const seen = (el: Element) =>
    el.checkVisibility({ opacityProperty: true, visibilityProperty: true });

  const alpha = (color: string): number => {
    const m = /rgba?\(([^)]+)\)/.exec(color);
    if (!m?.[1]) return color === "transparent" ? 0 : 1;
    const parts = m[1].split(/[\s,/]+/).filter(Boolean);
    return parts.length > 3 ? Number.parseFloat(parts[3] ?? "1") : 1;
  };

  /** Whether `el` paints something at (x, y) that would hide text under it. */
  const paints = (el: Element, x: number, y: number): boolean => {
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || Number(cs.opacity) < 0.1) return false;
    // Hit outside its own box: only its ::before or ::after is there (a
    // row's stretched click area), and an element's fill stays in its box.
    const own = el.getBoundingClientRect();
    if (x < own.left || x > own.right || y < own.top || y > own.bottom)
      return (["::before", "::after"] as const).some((pseudo) => {
        const ps = getComputedStyle(el, pseudo);
        return (
          ps.content !== "none" &&
          ps.visibility !== "hidden" &&
          (alpha(ps.backgroundColor) >= 0.5 || ps.backgroundImage !== "none")
        );
      });
    if (alpha(cs.backgroundColor) >= 0.5) return true;
    if (cs.backgroundImage !== "none") return true;
    if (["IMG", "VIDEO", "CANVAS", "IFRAME"].includes(el.tagName)) return true;
    if (el instanceof SVGGraphicsElement && el.tagName !== "svg")
      return cs.fill !== "none" || cs.stroke !== "none";
    // Its own words over the point: text over text.
    for (const child of el.childNodes) {
      if (child.nodeType !== Node.TEXT_NODE || !child.textContent?.trim())
        continue;
      const range = document.createRange();
      range.selectNodeContents(child);
      for (const r of range.getClientRects())
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)
          return true;
    }
    return false;
  };

  // A popup, a dialog or a toast covers the page on purpose.
  const LAYER =
    "[role=dialog], [role=alertdialog], [role=menu], [role=listbox], [data-floating], [data-base-ui-portal], [data-sonner-toaster]";
  const TOOLTIP = '[role=tooltip], [data-slot="tooltip-content"]';

  /**
   * What hides the text of `owner` at (x, y), if anything: the first
   * element above it that paints, skipping what covers the page by design
   * (an open popup over page content, the fixed frame or a sheet over
   * content that scrolls under it, a sticky header in its own scroller).
   */
  const coverAt = (owner: Element, x: number, y: number): Element | null => {
    const ownerFixed = positioned(owner, ["fixed", "sticky"]);
    for (const el of document.elementsFromPoint(x, y)) {
      if (el === owner || owner.contains(el)) return null;
      if (el.contains(owner)) return null;
      if (el.closest(TOOLTIP)) continue;
      const layer = el.closest(LAYER);
      if (layer && !layer.contains(owner)) continue;
      const fixed = positioned(el, ["fixed", "sticky"]);
      if (fixed && !fixed.contains(owner) && !ownerFixed) continue;
      if (
        fixed &&
        fixed !== ownerFixed &&
        getComputedStyle(fixed).position === "sticky" &&
        !fixed.contains(owner)
      )
        continue;
      if (paints(el, x, y)) return el;
    }
    return null;
  };

  // Hit-test by what's painted, not by what takes the pointer: text with
  // pointer-events: none, or under something that has it, still counts.
  const style = document.createElement("style");
  style.textContent =
    "*, *::before, *::after { pointer-events: auto !important; }";
  document.head.append(style);
  try {
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    const reported = new Set<Element>();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const owner = node.parentElement;
      if (!owner || reported.has(owner) || !node.textContent?.trim()) continue;
      if (owner.closest("script, style, noscript, template, title")) continue;
      if (owner.closest(TOOLTIP)) continue;
      if (!seen(owner) || visuallyHidden(owner)) continue;
      if (alpha(getComputedStyle(owner).color) === 0) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      let points = 0;
      let covered = 0;
      let coveredBy: Element | null = null;
      // Where it was hit, for the finding: what of it shows, and the cover's top.
      let where = "";
      for (const r of range.getClientRects()) {
        if (r.width < 2 || r.height < 2) continue;
        const rect = { l: r.left, t: r.top, r: r.right, b: r.bottom };
        const { box, cut } = through(rect, owner, { x: 3, y: 4 });
        if (!box) continue;
        if (cut && !truncates(owner, cut.by)) {
          reported.add(owner);
          out.push({
            check: "clipped",
            element: describe(owner),
            detail: `${cut.lost}px of its ${cut.axis === "x" ? "width" : "height"} cut off by ${short(cut.by)} (overflow hidden, and no truncate or line-clamp)`,
          });
          break;
        }
        // Only what's on screen can be hit-tested.
        const l = Math.max(box.l, 0);
        const rr = Math.min(box.r, vw);
        const t = Math.max(box.t, 0);
        const b = Math.min(box.b, vh);
        // A line scrolled nearly out of its list shows a sliver at the
        // list's edge: you scroll to read it, and a point a pixel from that
        // edge hit-tests whatever borders it (the tab bar under a drawer).
        // Under a third of its height showing, it's scrolled away, not
        // covered.
        if (rr - l < 4 || b - t < Math.max(2, (r.bottom - r.top) / 3)) continue;
        for (const fy of [0.3, 0.7])
          for (const fx of [0.1, 0.3, 0.5, 0.7, 0.9]) {
            const x = l + (rr - l) * fx;
            const y = t + (b - t) * fy;
            points++;
            const cover = coverAt(owner, x, y);
            if (cover) {
              covered++;
              if (!coveredBy)
                where = ` (it shows from y ${t.toFixed(1)} to ${b.toFixed(1)}; the cover starts at ${cover.getBoundingClientRect().top.toFixed(1)})`;
              coveredBy ??= cover;
            }
          }
      }
      if (reported.has(owner)) continue;
      if (points > 0 && coveredBy && covered / points >= 0.3) {
        reported.add(owner);
        out.push({
          check: "covered",
          element: describe(owner),
          detail: `${Math.round((covered / points) * 100)}% of it is under ${describe(coveredBy)}${where}`,
        });
      }
    }
  } finally {
    style.remove();
  }

  // Filled buttons: the kit's Button marks its look; a filled link or
  // button painted outside the kit is caught by its class. Counted per
  // view: the page, and each open dialog, menu or popup on its own.
  const filled = [
    ...document.querySelectorAll(
      '[data-slot="button"][data-variant="default"], a.bg-primary, button.bg-primary',
    ),
  ].filter((el) => {
    if (!seen(el)) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    return (
      through({ l: r.left, t: r.top, r: r.right, b: r.bottom }, el, {
        x: Number.POSITIVE_INFINITY,
        y: Number.POSITIVE_INFINITY,
      }).box !== null
    );
  });
  const views = new Map<Element | null, Element[]>();
  for (const el of filled) {
    const view = el.closest(LAYER);
    views.set(view, [...(views.get(view) ?? []), el]);
  }
  for (const [view, buttons] of views)
    if (buttons.length > 1)
      out.push({
        check: "primary",
        element: buttons.map((b) => `${short(b)}${words(b)}`).join(" + "),
        detail: `${buttons.length} filled buttons in ${view ? short(view) : "the page"}: a view has one primary action; the rest are outline buttons or links`,
      });

  // Sideways scroll, and what sticks out.
  const page = document.scrollingElement ?? document.documentElement;
  if (page.scrollWidth > page.clientWidth + 1) {
    const wide = [...document.body.querySelectorAll("*")]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        if (r.right <= page.clientWidth + 1 || r.width === 0) return false;
        // The outermost one: its parent fits.
        const parent = el.parentElement?.getBoundingClientRect();
        return !parent || parent.right <= page.clientWidth + 1;
      })
      .slice(0, 3);
    out.push({
      check: "hscroll",
      element: wide.map(describe).join(" | ") || short(document.body),
      detail: `the page is ${page.scrollWidth}px wide in a ${page.clientWidth}px window`,
    });
  }
  return out;
}
