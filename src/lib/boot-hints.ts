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
   * ’27" below 1536px, and its Now or Next tag, if it has one. The one
   * picked, not the default, so a browser on another term paints that one
   * from the first frame (review round 9).
   */
  term?: { name: string; short: string; tag?: "now" | "next" };
  /** The scheduler's sidebar, where it was last closed. */
  sidebar?: "closed";
  /**
   * The scheduler's bar, per band of window widths (`barBandOf`): for each
   * of its levels (~/features/schedule/bar-room, `BAR_LEVELS`), the window
   * width below which the bar takes that level. 0 for a level that gives
   * nothing back in that band.
   */
  bar?: Partial<Record<BarBand, number[]>>;
  /**
   * What the bar's slots last held, in px, so they paint at those widths
   * from the first frame and never leave a hole (docs/RULES.md, L6): the
   * term picker's (`term-s` below 1536px, `term-l` from it, `5` where the
   * bar had hidden its tag), the problem count's (`problems-s`, glyph and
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
   */
  hours?: { start: number; end: number };
};

/** The slots whose widths the snapshot keeps (`FrameSnapshot.widths`). */
export const SLOT_WIDTHS = [
  "term-s",
  "term-s5",
  "term-l",
  "term-l5",
  "problems-c",
  "problems-s",
  "problems-l",
  "credits",
  "plans",
  "bar-chip",
  "bar-credits",
  "bar-tabs",
  "bar-menu",
  "bar-feedback",
  "bar-tag",
] as const;
export type SlotWidth = (typeof SLOT_WIDTHS)[number];

/** How many levels the scheduler's bar has (~/features/schedule/bar-room). */
export const BAR_LEVELS = 4;

/**
 * The bands where the bar's growing parts differ (CSS's breakpoints):
 * from 1024px, where the plan tabs show, then the marks, the names, the
 * long term and the chip.
 */
export type BarBand = "s" | "m" | "n" | "w" | "x";
const BANDS: readonly BarBand[] = ["s", "m", "n", "w", "x"];

/**
 * Which band `width` is in: the plan tabs from 1024px, the marks from
 * 1100, names from 1360, the problem count's words and the long term from
 * 1536, the chip and the credits from 1680. None below 1024, where a
 * plans menu stands for the tabs.
 */
export function barBandOf(width: number): BarBand | null {
  if (width < 1024) return null;
  if (width < 1100) return "s";
  if (width < 1360) return "m";
  if (width < 1536) return "n";
  return width < 1680 ? "w" : "x";
}

/**
 * The bar's level on <html> (~/features/schedule/bar-room), as every level
 * up to it: "1 2 3" at 3, so CSS reads "at least 3" as
 * `[data-bar-crowd~='3']`.
 */
export const BAR_CROWD_ATTR = "data-bar-crowd";

/** The attribute's value for `level`: "" for none. */
export function crowdTokens(level: number): string {
  return Array.from({ length: level }, (_, i) => i + 1).join(" ");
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
  /** The term picker's, the problem count's and the credits' first widths. */
  termWidth: "data-boot-term-w",
  termWidthVar: "--boot-w-term",
  problems: "data-boot-problems",
  problemsVar: "--boot-w-problems",
  credits: "data-boot-credits",
  creditsVar: "--boot-w-credits",
  /** The schedule tabs' width, for their placeholder's. */
  plansVar: "--boot-w-plans",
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
    // The scheduler's bar, collapsed as far as it last settled at this
    // width (barBandOf's bands, written out: this runs on its own), each
    // level up to it named ("1 2 3").
    const width = window.innerWidth;
    const band =
      width < 1024
        ? null
        : width < 1100
          ? "s"
          : width < 1360
            ? "m"
            : width < 1536
              ? "n"
              : width < 1680
                ? "w"
                : "x";
    const at = band && frame.bar ? frame.bar[band] : null;
    let level = 0;
    if (Array.isArray(at))
      at.forEach((from: unknown, i: number) => {
        if (typeof from === "number" && width < from) level = i + 1;
      });
    if (level > 0) {
      const tokens: number[] = [];
      for (let i = 1; i <= level; i++) tokens.push(i);
      root.setAttribute(attrs.crowd, tokens.join(" "));
    }
    // The slots' widths as they last settled, for this width and level:
    // a slot that held nothing last time draws nothing (no hole).
    const widths = frame.widths ?? {};
    const px = (key: string) => {
      const value = widths[key];
      return typeof value === "number" && value >= 0 && value <= 600
        ? value
        : null;
    };
    const long = width >= 1536;
    const picker = px(`term-${long ? "l" : "s"}${level >= 4 ? "5" : ""}`);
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
    const credits = px("credits");
    if (credits !== null) {
      root.setAttribute(attrs.credits, credits > 0 ? "w" : "none");
      root.style.setProperty(attrs.creditsVar, `${credits}px`);
    }
  } catch {
    // Storage blocked: the frame waits for /api/me, as it always has.
  }
}

export const bootHintsInitScript = `(${applyBootHints.toString()})(${JSON.stringify(FLAGS_KEY)},${JSON.stringify(SIGNED_IN_KEY)},${JSON.stringify(FRAME_KEY)},${JSON.stringify(SIGNED_IN_PARAM)},${JSON.stringify(BOOT_ATTRS)},${JSON.stringify(SNAPSHOT_TEXT.source)});`;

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
    const kept: Partial<Record<BarBand, number[]>> = {};
    for (const band of BANDS) {
      const at = bar[band];
      if (Array.isArray(at) && at.length === BAR_LEVELS && at.every(number))
        kept[band] = [...at];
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
    out.hours = { start: hours.start, end: hours.end };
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
