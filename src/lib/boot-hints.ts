// What this browser last knew, marked on <html> by a head script before the
// first paint (./inline-scripts.ts), so the frame draws in its final shape
// (docs/PRODUCT-MODEL.md §2.2, the frame snapshot): the tab bar's Plan
// where Plan is on, the account's "Sign in" or initials where each will go,
// the initials themselves, the scheduler's term and whether its sidebar was
// closed. The page's first render is anonymous (the server draws the same
// HTML for everyone), so these are CSS's to read, not React's:
// `:root[data-boot-plan]`, `:root[data-boot-account="out"]`,
// `:root[data-boot-signin="off"]`, `:root[data-boot-seat-alerts]`,
// `:root[data-boot-term]` with
// `var(--boot-term)` and `:root[data-boot-term-tag]`,
// `:root[data-boot-sidebar="closed"]` and
// `var(--boot-initials)`; and the scheduler's bar, at the level it last
// settled on at this width (`:root[data-bar-crowd~='3']`), its slots at the
// widths they last held (`:root[data-boot-term-w]` with
// `var(--boot-w-term)`, `:root[data-boot-problems]`,
// `:root[data-boot-credits]`). Once /api/me answers, `syncBootHints` keeps the
// account's to its own answer. The theme and the sidebar's width are the
// snapshot's too, in their own head scripts (./theme.ts, ./sidebar-width.ts).
//
// This file is evaluated in Node at build time (scripts/inline-scripts.ts):
// no browser globals at its top level.

import { SIGNED_IN_PARAM } from "~/core/schema";

/** The flags /api/me last gave this browser (~/features/auth/account-store). */
export const FLAGS_KEY = "terpsicle:flags";

/** "1" or "0": whether this browser was last signed in. */
export const SIGNED_IN_KEY = "terpsicle:signed-in";

/**
 * The frame snapshot's own record (docs/PRODUCT-MODEL.md §2.2): what the
 * bar and the workbench need to paint at their final widths before the app
 * has read anything. The account's initials (never the name or the
 * address), the scheduler's term as its switcher names it, and whether its
 * sidebar was closed. Written on every change (`rememberFrame`), read by
 * the head script below.
 */
export const FRAME_KEY = "terpsicle:frame";

export type FrameSnapshot = {
  /** The account's initials, while signed in (~/core/auth/initials). */
  initials?: string;
  /**
   * The scheduler's term as its picker draws it: "Spring 2027", "Spring
   * ’27" where the bar folds it, and its Now or Next tag, if it has one. The one
   * picked, not the default, so a browser on another term paints that one
   * from the first frame (review round 9).
   */
  term?: { name: string; short: string; tag?: "now" | "next" };
  /** The scheduler's sidebar, where it was last closed. */
  sidebar?: "closed";
  /**
   * Each page's bar, per band of window widths (`barKey`: the page, the
   * first step of its address, and the band, `barBandOf`): for each of its
   * levels (~/features/schedule/bar-room, `BAR_LEVELS`), then each of the
   * scheduler's term's folds (`TERM_FOLDS`), the window width below which
   * the bar takes it. 0 for one that gives nothing back there. Every page's
   * own, as each bar has its own room (the owner, review round 16: "Fold
   * level must come from the room the current page's bar actually has").
   */
  bar?: Partial<Record<string, number[]>>;
  /**
   * What the bar's slots last held, in px, so they paint at those widths
   * from the first frame and never leave a hole (docs/RULES.md, L6): the
   * term picker's in each of its folds (`termWidthKey`), the problem count's (`problems-s`, glyph and
   * number; `problems-l`, words; `problems-c`, a phone's), the credits'
   * and the schedule tabs' (`plans`, for their placeholder). 0 where it held nothing.
   * And the widths of the bar's parts that give way (`bar-…`), for the
   * bar to weigh one it can't measure while it's folded away
   * (~/features/schedule/bar-room).
   */
  widths?: Partial<Record<SlotWidth, number>>;
  /**
   * The week's hours as the open schedule last fitted them, minutes on the
   * hour: the loading week paints at these when the schedule isn't read
   * yet, so its hour lines are where the loaded week keeps them
   * (docs/RULES.md, L2; review r11: 8am–5pm, then the plan's 8am–6pm).
   * `untimed`: it had a section with no set time, so the loading week
   * holds the No set time strip's room too (review round 18).
   */
  hours?: { start: number; end: number; untimed?: true };
};

/** The slots whose widths the snapshot keeps (`FrameSnapshot.widths`). */
export const SLOT_WIDTHS = [
  "term-s",
  "term-s5",
  "term-l",
  "problems-c",
  "problems-s",
  "problems-l",
  "credits",
  "plans",
  "plan-name",
  "bar-chip",
  "bar-credits",
  "bar-tabs",
  "bar-menu",
  "bar-feedback",
  "bar-tag",
] as const;
export type SlotWidth = (typeof SLOT_WIDTHS)[number];

/**
 * How many parts of a bar fold (~/lib/bar-folds), each its own token on
 * <html>: the scheduler's credits (1), the Early access chip and the
 * problem count's words, a quiet "No problems"'s too (2), the product tabs
 * for the product menu (3), Feedback's word (4), Plan's Undo and Redo (5),
 * "Sign in"'s word below 1024px (6) and the wordmark's (7).
 */
export const BAR_PARTS = 7;
/** The levels a tablet's scheduler folds in (~/features/schedule/plans-menu). */
export const BAR_LEVELS = 7;
/**
 * How many folds the scheduler's term has, in its one order (the owner,
 * review round 16): "Spring 2027 Next", then "Spring ’27 Next" (1), then
 * "Spring ’27" (2).
 */
export const TERM_FOLDS = 2;

/**
 * The bands where the bar's parts differ by CSS's breakpoints: a phone's;
 * from 768px, a tablet's (the scheduler's plans control); from 1024px,
 * where the plan tabs show; then the widths FIRST_BAR is measured at.
 */
export type BarBand = "p" | "t" | "s" | "m" | "l" | "n" | "w" | "x";
const BANDS: readonly BarBand[] = ["p", "t", "s", "m", "l", "n", "w", "x"];

/**
 * Which band `width` is in: a phone's, a tablet's from 768px, the plan
 * tabs from 1024, then 1100, 1280 ("No problems"'s words), 1360, 1536
 * and 1680.
 */
export function barBandOf(width: number): BarBand {
  if (width < 768) return "p";
  if (width < 1024) return "t";
  if (width < 1100) return "s";
  if (width < 1280) return "m";
  if (width < 1360) return "l";
  if (width < 1536) return "n";
  return width < 1680 ? "w" : "x";
}

/**
 * The bar's level on <html> (~/features/schedule/bar-room), as every level
 * up to it: "1 2 3" at 3, so CSS reads "at least 3" as
 * `[data-bar-crowd~='3']`.
 */
export const BAR_CROWD_ATTR = "data-bar-crowd";

/**
 * The scheduler's term's fold on <html> (~/features/schedule/bar-room), as
 * every fold up to it: "1 2" at 2.
 */
export const BAR_TERM_ATTR = "data-bar-term";

/**
 * Which page's bar `pathname` draws, for its levels in the snapshot: the
 * first step of the address ("schedule" for /schedule/courses), "home" at
 * the root. The head script works it out the same way.
 */
export function barPageOf(pathname: string, search = ""): string {
  const [, step = "", next = ""] = pathname.split("/");
  // An address under the scheduler's that no route has draws the missing
  // page's bar, not the scheduler's (review round 16, Screens).
  if (step === "schedule" && !SCHEDULE_STEP.test(next)) return "missing";
  const params = new URLSearchParams(search);
  // The demo's and a shared plan's bars hold other schedules: their own.
  if (step === "schedule" && params.has("plan")) return "shared";
  if (step === "schedule" && params.has("demo")) return "demo";
  return /^[a-z-]{1,24}$/.test(step) ? step : "home";
}

/** The scheduler's routes' second steps (src/routes/schedule.*). */
const SCHEDULE_STEP =
  /^(|block|blocks|connection|course|courses|export|generate|problems|register|result|search|travel|walk-settings)$/;

/**
 * Which page's bar this window shows (`barPageOf`), signed in its own
 * (".in"): a signed-in bar holds more (Sync, the bell), so a signed-out
 * visit's levels drew it wrong first and it folded after (review round
 * 17: /todo's Early access chip went and the bar moved 81px at 0.84s).
 */
export function barPageHere(): string {
  const page = barPageOf(window.location.pathname, window.location.search);
  return document.documentElement.getAttribute(BOOT_ATTRS.account) === "in"
    ? `${page}.in`
    : page;
}

/**
 * A first visit's bar, per page and band, where this browser has kept none
 * (`FrameSnapshot.bar`): what a new browser's bar settles on at 1440px,
 * then narrowed to a tablet's and a phone's (review round 20), so its
 * first paint draws the parts it keeps folded (docs/RULES.md, L6). A wrong guess costs a first visit a move,
 * never a later one.
 */
export const FIRST_BAR: Readonly<Record<string, number[]>> = {
  // "page:*": the page's from 1024px, where its bar is the same in every
  // band (~/lib/bar-folds); a tablet's and a phone's where they differ.
  // A shared plan's is for any shared link (two sections).
  "schedule:*": [894, 1136, 1532, 971, 0, 0, 1049, 831, 816],
  "schedule:t": [835.5, 1024, 1024, 772.5, 651.5, 651.5, 1024, 695.5, 0],
  "schedule:p": [768, 768, 768, 768, 364.5, 364.5, 768, 364.5, 0],
  "demo:*": [938, 1310, 1706, 1110, 0, 0, 1188, 866, 851],
  "demo:t": [800.5, 1024, 1024, 1024, 684.5, 684.5, 1024, 728.5, 0],
  "demo:p": [768, 768, 768, 768, 395.5, 395.5, 768, 395.5, 0],
  "shared:*": [0, 1231, 1627, 1031, 0, 0, 1109, 0, 0],
  "shared:t": [0, 1024, 1421, 1024, 0, 748, 1024, 0, 0],
  "shared:p": [0, 768, 768, 768, 0, 0, 768, 0, 0],
  "home:*": [0, 0, 974, 401, 0, 0, 479, 0, 0],
  "home:t": [0, 0, 974, 401, 0, 324, 479, 0, 0],
  "home:p": [0, 0, 768, 0, 0, 0, 0, 0, 0],
  "todo:*": [0, 0, 919, 415, 0, 0, 493, 0, 0],
  "todo:t": [0, 0, 919, 415, 0, 338, 493, 0, 0],
  "todo:p": [0, 0, 768, 0, 0, 0, 0, 0, 0],
  "chat:*": [0, 0, 919, 414, 0, 0, 492, 0, 0],
  "chat:t": [0, 0, 919, 414, 0, 337, 492, 0, 0],
  "chat:p": [0, 0, 768, 0, 0, 0, 0, 0, 0],
  "plan:*": [0, 0, 919, 412, 0, 0, 490, 0, 0],
  "plan:t": [0, 0, 919, 412, 0, 335, 490, 0, 0],
  "plan:p": [0, 0, 768, 0, 0, 0, 0, 0, 0],
  "reviews:*": [0, 0, 919, 441, 0, 0, 519, 0, 0],
  "reviews:t": [0, 0, 919, 441, 0, 364, 519, 0, 0],
  "reviews:p": [0, 0, 768, 0, 0, 0, 0, 0, 0],
  "settings:*": [0, 0, 993, 420, 0, 0, 498, 0, 0],
  "settings:t": [0, 0, 993, 420, 0, 343, 498, 0, 0],
  "settings:p": [0, 0, 768, 0, 0, 0, 0, 0, 0],
  "signin:*": [0, 0, 981, 408, 0, 0, 486, 0, 0],
  "signin:t": [0, 0, 981, 408, 0, 331, 486, 0, 0],
  "signin:p": [0, 0, 768, 0, 0, 0, 0, 0, 0],
  // Signed in, each page's own (`barPageHere`): the bell, Sync and the
  // account take more than "Sign in" (review round 17).
  "home.in:*": [0, 0, 941, 368, 0, 0, 446, 0, 0],
  "home.in:p": [0, 0, 768, 0, 0, 0, 0, 0, 0],
  "todo.in:*": [0, 0, 1216.77, 712.77, 0, 0, 790.77, 0, 0],
  "todo.in:p": [0, 0, 768, 0, 0, 0, 768, 0, 0],
  "chat.in:*": [0, 0, 1032, 527, 0, 0, 605, 0, 0],
  "chat.in:p": [0, 0, 768, 0, 0, 0, 0, 0, 0],
  "plan.in:*": [0, 0, 886, 379, 0, 0, 457, 0, 0],
  "plan.in:p": [0, 0, 768, 0, 0, 0, 0, 0, 0],
  "reviews.in:*": [0, 0, 886, 408, 0, 0, 486, 0, 0],
  "reviews.in:p": [0, 0, 768, 0, 0, 0, 0, 0, 0],
  "settings.in:*": [0, 0, 960, 387, 0, 0, 465, 0, 0],
  "settings.in:p": [0, 0, 768, 0, 0, 0, 0, 0, 0],
  "missing:*": [862, 911, 830, 402, 0, 0, 325, 0, 0],
};

/**
 * The snapshot's key for the term picker's width in `fold`: in full with
 * its tag (`term-l`), short with it (`term-s`), short alone (`term-s5`).
 */
export function termWidthKey(fold: number): SlotWidth {
  return fold >= 2 ? "term-s5" : fold === 1 ? "term-s" : "term-l";
}

/** The snapshot's key for a page's bar in a band. */
export function barKey(page: string, band: BarBand): string {
  return `${page}:${band}`;
}

/** The attribute's value for `level`: "" for none. */
export function crowdTokens(level: number): string {
  return Array.from({ length: level }, (_, i) => i + 1).join(" ");
}

/**
 * Puts what folds in a bar on <html>, for the CSS: a level, every part up
 * to it (`crowdTokens`), or the parts themselves (~/lib/bar-folds).
 */
export function setCrowd(folds: number | readonly number[]): void {
  const root = document.documentElement;
  const value =
    typeof folds === "number" ? crowdTokens(folds) : folds.join(" ");
  if (value === "") root.removeAttribute(BAR_CROWD_ATTR);
  else root.setAttribute(BAR_CROWD_ATTR, value);
}

/** The parts folded on <html> now, as `setCrowd` put them. */
export function crowdFolds(): number[] {
  return (document.documentElement.getAttribute(BAR_CROWD_ATTR) ?? "")
    .split(" ")
    .map(Number)
    .filter((n) => n > 0);
}

/** Puts the scheduler's term's fold on <html>, for the CSS. */
export function setTermFold(fold: number): void {
  const root = document.documentElement;
  if (fold === 0) root.removeAttribute(BAR_TERM_ATTR);
  else root.setAttribute(BAR_TERM_ATTR, crowdTokens(fold));
}

/**
 * Keeps a page's bar's thresholds at this width's band (`FrameSnapshot.bar`)
 * for the next first paint, where they changed.
 */
export function rememberBar(page: string, width: number, at: number[]): void {
  const key = barKey(page, barBandOf(width));
  const kept = readFrame().bar?.[key];
  if (kept && kept.length === at.length && kept.every((n, i) => n === at[i]))
    return;
  rememberFrame({ bar: { ...readFrame().bar, [key]: at } });
}

/**
 * What a page's bar folds at `width` by the thresholds kept for its band
 * (this browser's, or a first visit's), as the head script draws it: the
 * parts, and the term's fold. For a narrower band's floor: what folds where
 * the wider band starts (~/lib/bar-folds, `withFloor`).
 */
export function keptFolds(
  page: string,
  width: number,
): { parts: number[]; term: number } {
  const band = barBandOf(width);
  const at =
    readFrame().bar?.[barKey(page, band)] ??
    FIRST_BAR[barKey(page, band)] ??
    FIRST_BAR[`${page}:*`] ??
    FIRST_BAR[barKey(page.replace(/\.in$/, ""), band)] ??
    FIRST_BAR[`${page.replace(/\.in$/, "")}:*`] ??
    [];
  const parts: number[] = [];
  let term = 0;
  at.forEach((from, i) => {
    if (width >= from) return;
    if (i < BAR_PARTS) parts.push(i + 1);
    else term = i - BAR_PARTS + 1;
  });
  return { parts, term };
}

/**
 * What a narrower band's bar folds at least (~/lib/bar-folds,
 * `withFloor`): what the next band's folds where it starts, so a wider
 * window never shows less (review round 20: the wordmark, the term's Next
 * and Feedback's word at 1001px and not at 1024; Plan's Undo at 390 and
 * not at 768). A phone's, the tablet's at 768px (which holds its own floor,
 * `floorThresholds`); a tablet's, the bar's at 1024. From 1024px, none.
 */
export function bandFloor(
  page: string,
  width: number,
): { parts: number[]; term: number; edge: number } {
  if (width >= 1024) return { parts: [], term: 0, edge: 0 };
  const edge = width < 768 ? 768 : 1024;
  return { ...keptFolds(page, edge), edge };
}

/**
 * A narrower band's thresholds with its floor (`bandFloor`) in: what the
 * next band folds where it starts folds across this whole band, below its
 * edge, for the head script.
 */
export function floorThresholds(
  at: readonly number[],
  floor: { parts: readonly number[]; term: number; edge: number },
): number[] {
  return at.map((from, i) =>
    (i < BAR_PARTS && floor.parts.includes(i + 1)) ||
    (i >= BAR_PARTS && floor.term >= i - BAR_PARTS + 1)
      ? Math.max(from, floor.edge)
      : from,
  );
}

/**
 * Keeps a bar's thresholds (`rememberBar`) from 1024px for every band from
 * there up: nothing in a bar changes by CSS across them, so each is right
 * for all, and a tablet's floor reads them at 1024 whatever width they were
 * decided at. Narrower, for `width`'s band alone.
 */
export function rememberBands(page: string, width: number, at: number[]): void {
  const here = BANDS.indexOf(barBandOf(width));
  const wide = BANDS.indexOf("s");
  const bands = here >= wide ? BANDS.slice(wide) : [BANDS[here] ?? "p"];
  const bar = { ...readFrame().bar };
  let changed = false;
  for (const band of bands) {
    const key = barKey(page, band);
    const kept = bar[key];
    if (kept && kept.length === at.length && kept.every((n, i) => n === at[i]))
      continue;
    bar[key] = at;
    changed = true;
  }
  if (changed) rememberFrame({ bar });
}

/** The scheduler's term's fold on <html> now, as `setTermFold` put it. */
export function shownTermFold(): number {
  return crowdLevel(document.documentElement.getAttribute(BAR_TERM_ATTR));
}

/** The level an attribute's value names: its highest level. */
export function crowdLevel(value: string | null): number {
  return Math.max(0, ...(value ?? "").split(" ").map((t) => Number(t) || 0));
}

/**
 * Words the head script may put in CSS's `content`: letters, digits,
 * spaces and the apostrophes a term's short name has, so the string can
 * never close itself. The snapshot is read back from storage, which
 * anything on this device can write, so it's checked going in and out.
 */
export const SNAPSHOT_TEXT = /^[\p{L}\p{N} \u2019']{1,24}$/u;

/** The marks' names on <html>, and the custom properties the CSS reads. */
export const BOOT_ATTRS = {
  plan: "data-boot-plan",
  account: "data-boot-account",
  signIn: "data-boot-signin",
  seatAlerts: "data-boot-seat-alerts",
  initials: "--boot-initials",
  term: "data-boot-term",
  termName: "--boot-term",
  termShort: "--boot-term-short",
  termTag: "data-boot-term-tag",
  sidebar: "data-boot-sidebar",
  crowd: BAR_CROWD_ATTR,
  termFold: BAR_TERM_ATTR,
  /** The term picker's, the problem count's and the credits' first widths. */
  termWidth: "data-boot-term-w",
  termWidthVar: "--boot-w-term",
  problems: "data-boot-problems",
  problemsVar: "--boot-w-problems",
  credits: "data-boot-credits",
  creditsVar: "--boot-w-credits",
  /** The schedule tabs' width, for their placeholder's. */
  plansVar: "--boot-w-plans",
  /** A tablet's plans control's schedule name, for its hold's width. */
  planName: "data-boot-plan-name",
  planNameVar: "--boot-w-plan-name",
  /** A shared link's visit: its term is read-only, with no chevron. */
  shared: "data-boot-shared",
} as const;

/**
 * Whether this browser was signed in last time, as the head script marked
 * it before the first paint. A page that renders only in the browser reads
 * it on its first render, to draw a signed-in bar's shape while the account
 * answers rather than change it when it does (Todo's, Chat's).
 */
export function bootSignedIn(): boolean {
  return (
    typeof document !== "undefined" &&
    document.documentElement.getAttribute(BOOT_ATTRS.account) === "in"
  );
}

// Stringified into the document head, so it must be self-contained.
function applyBootHints(
  flagsKey: string,
  signedInKey: string,
  frameKey: string,
  signedInParam: string,
  attrs: typeof BOOT_ATTRS,
  text: string,
  firstBar: Record<string, number[]>,
) {
  const root = document.documentElement;
  try {
    // Back from signing in (V2.md §4.2): signed in now, whatever this
    // browser last saw, so the account's place never offers "Sign in"
    // while /api/me answers.
    if (new URL(window.location.href).searchParams.has(signedInParam))
      window.localStorage.setItem(signedInKey, "1");
    // A first visit, with nothing kept yet, draws what most first visits
    // get: Plan on (as PLAN_ENABLED is in production) and signed out, so
    // the tab bar and the account's place don't move as /api/me answers
    // (docs/QUALITY-GATE.md, "frame shift").
    const flags = JSON.parse(window.localStorage.getItem(flagsKey) ?? "null");
    if (flags === null || flags.plan === true)
      root.setAttribute(attrs.plan, "");
    // Where signing in is off, a signed-out bar ends at More alone.
    if (flags !== null && flags.signIn === false)
      root.setAttribute(attrs.signIn, "off");
    // Seat alerts' row in Settings, where they were last on.
    if (flags !== null && flags.seatAlerts === true)
      root.setAttribute(attrs.seatAlerts, "");
    const signedIn = window.localStorage.getItem(signedInKey);
    root.setAttribute(attrs.account, signedIn === "1" ? "in" : "out");
    // The scheduler's problem count is never blank: a schedule with
    // courses has its count, an empty one its quiet "No problems" (the
    // owner, review round 14). So its slot holds a room from the first
    // paint on a first visit too: a count's (its sizer's, "first") where
    // the address brings a plan (the demo, a shared link), else the quiet
    // check's (`empty`), as a new browser's plan is new and empty. The
    // snapshot's width, below, wins where there is one.
    const params = new URL(window.location.href).searchParams;
    root.setAttribute(
      attrs.problems,
      params.has("demo") || params.has("plan") ? "first" : "empty",
    );
    // A shared link's term is read-only, drawn without the picker's
    // chevron or its room (review round 13: a 34px gap before the slash),
    // so its slot isn't held at the picker's width (below), nor at the
    // snapshot's term, which is this browser's own and not the link's
    // (~/features/schedule/term-slot).
    const shared = params.has("plan");
    if (shared) root.setAttribute(attrs.shared, "");
    // The snapshot's words go into CSS's `content`, quoted: only what
    // SNAPSHOT_TEXT allows, so a string can't close itself.
    const safe = new RegExp(text, "u");
    const quoted = (value: unknown) =>
      typeof value === "string" && safe.test(value) ? `"${value}"` : null;
    const frame = JSON.parse(window.localStorage.getItem(frameKey) ?? "null");
    // This page's bar, collapsed as far as it last settled at this width
    // (barBandOf's bands and barPageOf's page, written out: this runs on
    // its own), each level up to it named ("1 2 3"), and the scheduler's
    // term's fold the same way.
    const width = window.innerWidth;
    const band =
      width < 768
        ? "p"
        : width < 1024
          ? "t"
          : width < 1100
            ? "s"
            : width < 1280
              ? "m"
              : width < 1360
                ? "l"
                : width < 1536
                  ? "n"
                  : width < 1680
                    ? "w"
                    : "x";
    // barPageOf's page: the address's first step, the scheduler's demo
    // its own.
    const steps = window.location.pathname.split("/");
    const step = steps[1] ?? "";
    const page =
      step === "schedule" &&
      !/^(|block|blocks|connection|course|courses|export|generate|problems|register|result|search|travel|walk-settings)$/.test(
        steps[2] ?? "",
      )
        ? "missing"
        : step === "schedule" && params.has("plan")
          ? "shared"
          : step === "schedule" && params.has("demo")
            ? "demo"
            : /^[a-z-]{1,24}$/.test(step)
              ? step
              : "home";
    // Signed in, its own (`barPageHere`); where this browser has none
    // kept, a first visit's (`FIRST_BAR`).
    const mine = signedIn === "1" ? `${page}.in` : page;
    const own = `${mine}:${band}`;
    // A page's "every band" is a wide bar's: a phone's has no level.
    const first = (p: string) =>
      firstBar[`${p}:${band}`] ??
      (band === "p" ? undefined : firstBar[`${p}:*`]);
    const at =
      frame !== null && typeof frame === "object" && frame.bar?.[own]
        ? frame.bar[own]
        : (first(mine) ?? first(page));
    // Each part folds below its own width (~/lib/bar-folds, `settle`).
    const folded: number[] = [];
    let fold = 0;
    if (Array.isArray(at))
      at.forEach((from: unknown, i: number) => {
        if (typeof from !== "number" || width >= from) return;
        // BAR_PARTS parts, then the term's folds.
        if (i < 7) folded.push(i + 1);
        else fold = i - 6;
      });
    const named = (n: number) => {
      const tokens: number[] = [];
      for (let i = 1; i <= n; i++) tokens.push(i);
      return tokens.join(" ");
    };
    if (folded.length > 0) root.setAttribute(attrs.crowd, folded.join(" "));
    if (fold > 0) root.setAttribute(attrs.termFold, named(fold));
    if (frame === null || typeof frame !== "object") return;
    const initials = quoted(frame.initials);
    if (signedIn === "1" && initials !== null && frame.initials.length <= 3)
      root.style.setProperty(attrs.initials, initials);
    const term = frame.term;
    const name = quoted(term?.name);
    const short = quoted(term?.short);
    if (name !== null && short !== null) {
      root.setAttribute(attrs.term, "");
      root.style.setProperty(attrs.termName, name);
      root.style.setProperty(attrs.termShort, short);
      if (term.tag === "now" || term.tag === "next")
        root.setAttribute(attrs.termTag, term.tag);
    }
    if (frame.sidebar === "closed") root.setAttribute(attrs.sidebar, "closed");
    // The slots' widths as they last settled, for this width and level:
    // a slot that held nothing last time draws nothing (no hole).
    const widths = frame.widths ?? {};
    const px = (key: string) => {
      const value = widths[key];
      return typeof value === "number" && value >= 0 && value <= 600
        ? value
        : null;
    };
    // The problem count's words where the bar keeps its level 2 (review
    // round 18), as `problemsKey` (~/features/schedule/top-bar).
    const long = !folded.includes(2);
    // The picker's width in the term's fold (`termWidthKey`).
    const picker = px(fold >= 2 ? "term-s5" : fold === 1 ? "term-s" : "term-l");
    if (picker !== null && picker > 0 && !shared) {
      root.setAttribute(attrs.termWidth, "");
      root.style.setProperty(attrs.termWidthVar, `${picker}px`);
    }
    const problems = px(
      width < 768 ? "problems-c" : `problems-${long ? "l" : "s"}`,
    );
    // A width of 0 is an older visit's, from when an empty schedule's slot
    // held nothing: a first visit's room then.
    if (problems !== null && problems > 0) {
      root.setAttribute(attrs.problems, "w");
      root.style.setProperty(attrs.problemsVar, `${problems}px`);
    }
    const plans = px("plans");
    if (plans !== null && plans > 0)
      root.style.setProperty(attrs.plansVar, `${plans}px`);
    const planName = px("plan-name");
    if (planName !== null && planName > 0) {
      root.setAttribute(attrs.planName, "");
      root.style.setProperty(attrs.planNameVar, `${planName}px`);
    }
    const credits = px("credits");
    if (credits !== null) {
      root.setAttribute(attrs.credits, credits > 0 ? "w" : "none");
      root.style.setProperty(attrs.creditsVar, `${credits}px`);
    }
  } catch {
    // Storage blocked: the frame waits for /api/me, as it always has.
  }
}

export const bootHintsInitScript = `(${applyBootHints.toString()})(${JSON.stringify(FLAGS_KEY)},${JSON.stringify(SIGNED_IN_KEY)},${JSON.stringify(FRAME_KEY)},${JSON.stringify(SIGNED_IN_PARAM)},${JSON.stringify(BOOT_ATTRS)},${JSON.stringify(SNAPSHOT_TEXT.source)},${JSON.stringify(FIRST_BAR)});`;

/**
 * The account's answer, on <html> for the frame's CSS: Plan on or off,
 * signing in on or off, seat alerts on or off, signed in or out, and the
 * initials. The head script
 * set them from the last visit; this corrects them once /api/me answers,
 * and so does the next visit's.
 */
export function syncBootHints(answer: {
  plan: boolean;
  signIn: boolean;
  seatAlerts: boolean;
  signedIn: boolean;
  initials: string | null;
}): void {
  const root = document.documentElement;
  root.toggleAttribute(BOOT_ATTRS.plan, answer.plan);
  if (answer.signIn) root.removeAttribute(BOOT_ATTRS.signIn);
  else root.setAttribute(BOOT_ATTRS.signIn, "off");
  root.toggleAttribute(BOOT_ATTRS.seatAlerts, answer.seatAlerts);
  root.setAttribute(BOOT_ATTRS.account, answer.signedIn ? "in" : "out");
  if (answer.signedIn && answer.initials)
    root.style.setProperty(BOOT_ATTRS.initials, `"${answer.initials}"`);
  else root.style.removeProperty(BOOT_ATTRS.initials);
}

/** The snapshot as stored, checked: what isn't safe to paint is dropped. */
export function readFrame(): FrameSnapshot {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(FRAME_KEY) ?? "null");
    return frameSnapshotOf(raw);
  } catch {
    return {};
  }
}

/** Only the parts of `raw` the head script would paint. */
export function frameSnapshotOf(raw: unknown): FrameSnapshot {
  if (raw === null || typeof raw !== "object") return {};
  const record = raw as Record<string, unknown>;
  const out: FrameSnapshot = {};
  const text = (v: unknown): v is string =>
    typeof v === "string" && SNAPSHOT_TEXT.test(v);
  if (text(record.initials) && record.initials.length <= 3)
    out.initials = record.initials;
  const term = record.term as Record<string, unknown> | undefined;
  if (term && text(term.name) && text(term.short))
    out.term =
      term.tag === "now" || term.tag === "next"
        ? { name: term.name, short: term.short, tag: term.tag }
        : { name: term.name, short: term.short };
  if (record.sidebar === "closed") out.sidebar = "closed";
  const bar = record.bar as Record<string, unknown> | undefined;
  const number = (n: unknown): n is number =>
    typeof n === "number" && Number.isFinite(n);
  if (bar && typeof bar === "object") {
    const kept: Partial<Record<string, number[]>> = {};
    for (const [key, at] of Object.entries(bar)) {
      const [page = "", band = ""] = key.split(":");
      if (
        /^[a-z-]{1,24}(\.in)?$/.test(page) &&
        (BANDS as readonly string[]).includes(band) &&
        Array.isArray(at) &&
        at.length === BAR_PARTS + TERM_FOLDS &&
        at.every(number)
      )
        kept[key] = [...at];
    }
    if (Object.keys(kept).length > 0) out.bar = kept;
  }
  const widths = record.widths as Record<string, unknown> | undefined;
  if (widths && typeof widths === "object") {
    const kept: Partial<Record<SlotWidth, number>> = {};
    for (const key of SLOT_WIDTHS) {
      const w = widths[key];
      if (number(w) && w >= 0 && w <= 600)
        kept[key] = Math.round(w * 100) / 100;
    }
    if (Object.keys(kept).length > 0) out.widths = kept;
  }
  const hours = record.hours as Record<string, unknown> | undefined;
  const onTheHour = (n: unknown): n is number =>
    number(n) && n >= 0 && n <= 24 * 60 && n % 60 === 0;
  if (
    hours &&
    typeof hours === "object" &&
    onTheHour(hours.start) &&
    onTheHour(hours.end) &&
    hours.start < hours.end
  )
    out.hours =
      hours.untimed === true
        ? { start: hours.start, end: hours.end, untimed: true }
        : { start: hours.start, end: hours.end };
  return out;
}

/**
 * Changes the frame snapshot for the next first paint: each key given is
 * set, or removed where it's undefined. What `frameSnapshotOf` wouldn't
 * keep is never written.
 */
export function rememberFrame(patch: Partial<FrameSnapshot>): void {
  try {
    const next: Record<string, unknown> = { ...readFrame() };
    for (const [key, value] of Object.entries(patch))
      if (value === undefined) delete next[key];
      else next[key] = value;
    const kept = frameSnapshotOf(next);
    if (Object.keys(kept).length === 0) localStorage.removeItem(FRAME_KEY);
    else localStorage.setItem(FRAME_KEY, JSON.stringify(kept));
  } catch {
    // Storage blocked: the next visit waits for the app.
  }
}

/**
 * Keeps what a bar slot holds now (`FrameSnapshot.widths`), for the next
 * first paint; a write only when it changed.
 */
export function rememberWidth(key: SlotWidth, width: number): void {
  const widths = readFrame().widths ?? {};
  const next = Math.round(width * 100) / 100;
  if (widths[key] === next) return;
  rememberFrame({ widths: { ...widths, [key]: next } });
}

/**
 * Whether the scheduler's sidebar should draw open before its saved prefs
 * are read: the head script's mark, from the last visit. On the server,
 * open, as most visits are.
 */
export function bootSidebarOpen(): boolean {
  if (typeof document === "undefined") return true;
  return document.documentElement.getAttribute(BOOT_ATTRS.sidebar) !== "closed";
}
