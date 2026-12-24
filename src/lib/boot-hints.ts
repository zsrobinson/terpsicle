// What this browser last knew, marked on <html> by a head script before the
// first paint (./inline-scripts.ts), so the frame draws in its final shape
// (docs/PRODUCT-MODEL.md §2.2, the frame snapshot). The page's first render is
// anonymous (the server draws the same HTML for everyone, but marks one asked
// for with a session signed in, src/routes/__root.tsx), so these are CSS's to
// read, not React's:
//
// - the account: `:root[data-boot-plan]`, `[data-boot-account="out"]`,
//   `[data-boot-signin="off"]`, `[data-boot-seat-alerts]` and
//   `var(--boot-initials)`;
// - the scheduler: `[data-boot-term]` with `var(--boot-term)`,
//   `[data-boot-term-tag]`, `[data-boot-sidebar="closed"]`,
//   `[data-boot-phone-view="day"]`, `[data-boot-four-year]`;
// - the widths its term and tabs last held: `[data-boot-term-w]` with
//   `var(--boot-w-term)` and `var(--boot-w-plans)`.
//
// Once /api/me answers, `syncBootHints` corrects the account's. The theme and
// the sidebar's width have their own head scripts (./theme.ts,
// ./sidebar-width.ts).
//
// This file is evaluated in Node at build time (scripts/inline-scripts.ts): no
// browser globals at its top level.

import { ACCOUNT_MARK_ATTR, SIGNED_IN_PARAM } from "~/core/schema";

/** The flags /api/me last gave this browser (~/features/auth/account-store). */
export const FLAGS_KEY = "terpsicle:flags";

/** "1" or "0": whether this browser was last signed in. */
export const SIGNED_IN_KEY = "terpsicle:signed-in";

/**
 * The frame snapshot's own record: what the bar and the workbench need to paint
 * at their final widths before the app has read anything. The account's
 * initials (never the name or the address), the scheduler's term as its
 * switcher names it, and whether its sidebar was closed. Written on every
 * change (`rememberFrame`), read by the head script below.
 */
export const FRAME_KEY = "terpsicle:frame";

export type FrameSnapshot = {
  /** The account's initials, while signed in (~/core/auth/initials). */
  initials?: string;
  /**
   * The scheduler's term as its picker draws it: "Spring 2027", "Spring ’27"
   * where the bar folds it, and its Now or Next tag, if it has one. The one
   * picked, not the default. `until` is its last day: past it, Schedule
   * doesn't reopen on it (~/state/persist), so it isn't painted either.
   */
  term?: {
    name: string;
    short: string;
    tag?: "now" | "next";
    until?: string;
  };
  /** This browser has a four-year plan: Plan opens as its workbench. */
  fourYear?: true;
  /** How many courses its lists hold, so its loading cards are their height. */
  semesters?: SemesterCounts;
  /** The scheduler's sidebar, where it was last closed. */
  sidebar?: "closed";
  /**
   * What the scheduler's bar last held, in px, so it paints at those widths
   * from the first frame: the term picker's, long and short
   * (`termWidthKey`), the schedule tabs' (`plans`) and a narrow bar's
   * schedule name.
   */
  widths?: Partial<Record<SlotWidth, number>>;
  /**
   * The week's hours as the open schedule last fitted them, minutes on the
   * hour: the loading week paints at these, so its hour lines are where the
   * loaded week keeps them (docs/RULES.md). `untimed`: it had a section with no
   * set time, so the loading week holds the No set time strip's room too.
   */
  hours?: { start: number; end: number; untimed?: true };
  /** A phone's calendar last opened on a day, not the week (~/features/calendar/phone-view). */
  phoneView?: "day";
  /** The open schedule's id, where it was as the app makes it: "Schedule A", nothing in it. */
  empty?: string;
};

/** How many rows each of a four-year plan's lists holds. */
export interface SemesterCounts {
  /** Before UMD. */
  readonly before: number;
  /** Fall and spring of each year, in order; none where they aren't pairs. */
  readonly courses: readonly number[];
  /**
   * What each of those shows of its grades (~/core/four-year/loading-shape):
   * 1 its rows' grade column, 2 its GPA beside its credits too.
   */
  readonly grades: readonly number[];
}

/** The slots whose widths the snapshot keeps (`FrameSnapshot.widths`). */
export const SLOT_WIDTHS = ["term-s", "term-l", "plans", "plan-name"] as const;
export type SlotWidth = (typeof SLOT_WIDTHS)[number];

/** The window width from which the term picker says its whole name. */
const TERM_WORDS_FROM = 1360;

/** The snapshot's key for the term picker's width in a window `width` wide. */
export function termWidthKey(width: number): SlotWidth {
  return width < TERM_WORDS_FROM ? "term-s" : "term-l";
}

/**
 * Words the head script may put in CSS's `content`: letters, digits, spaces and
 * the apostrophes a term's short name has, so the string can never close
 * itself. Checked going in and out, since anything on this device can write the
 * storage it's read from.
 */
export const SNAPSHOT_TEXT = /^[\p{L}\p{N} \u2019']{1,24}$/u;

/** The marks' names on <html>, and the custom properties the CSS reads. */
export const BOOT_ATTRS = {
  plan: "data-boot-plan",
  account: ACCOUNT_MARK_ATTR,
  signIn: "data-boot-signin",
  seatAlerts: "data-boot-seat-alerts",
  initials: "--boot-initials",
  term: "data-boot-term",
  termName: "--boot-term",
  termShort: "--boot-term-short",
  termTag: "data-boot-term-tag",
  sidebar: "data-boot-sidebar",
  phoneView: "data-boot-phone-view",
  fourYear: "data-boot-four-year",
  /** Schedule opens empty: as it was left, or this browser's first visit. */
  empty: "data-boot-empty",
  /** The term picker's first width. */
  termWidth: "data-boot-term-w",
  termWidthVar: "--boot-w-term",
  /** The schedule tabs' width, for their placeholder's. */
  plansVar: "--boot-w-plans",
  /** A tablet's plans control's schedule name, for its hold's width. */
  planName: "data-boot-plan-name",
  planNameVar: "--boot-w-plan-name",
  /** A shared link's visit: its term is read-only, with no chevron. */
  shared: "data-boot-shared",
  /** Before UMD's rows, one to a line and two to a line. */
  beforeVar: "--boot-before",
  beforePairsVar: "--boot-before-pairs",
  /** Then a semester's place: `--boot-semester-0`. */
  semesterVar: "--boot-semester-",
  /** What it shows of its grades: `--boot-grades-0`. */
  gradesVar: "--boot-grades-",
} as const;

/**
 * Whether this browser was signed in last time, as the head script marked it. A
 * page that renders only in the browser (Todo, Chat) reads it on its first
 * render, to draw a signed-in bar's shape while the account answers.
 */
export function bootSignedIn(): boolean {
  return (
    typeof document !== "undefined" &&
    document.documentElement.getAttribute(BOOT_ATTRS.account) === "in"
  );
}

/** Whether this browser had a four-year plan last time. */
export function bootFourYear(): boolean {
  return (
    typeof document !== "undefined" &&
    document.documentElement.hasAttribute(BOOT_ATTRS.fourYear)
  );
}

/**
 * Whether this browser was signed out last time, or has never been here, and
 * asked for the page without a session: what it gets is the signed-out page.
 */
export function bootSignedOut(): boolean {
  return (
    typeof document !== "undefined" &&
    document.documentElement.getAttribute(BOOT_ATTRS.account) === "out"
  );
}

/**
 * Whether Schedule opened on the empty schedule the Worker drew
 * (~/features/site/first-visit): signed out, with none left here and no
 * four-year plan. Its CSS asks the same. A four-year plan made since then is
 * in the snapshot, not in the marks.
 */
export function bootEmpty(): boolean {
  return (
    bootSignedOut() &&
    !bootFourYear() &&
    readFrame().fourYear !== true &&
    document.documentElement.hasAttribute(BOOT_ATTRS.empty)
  );
}

// Stringified into the document head with the script below, so it must be
// self-contained.
/** A four-year plan's counts as the custom properties its loading cards read. */
function markSemesters(
  root: HTMLElement,
  semesters: SemesterCounts | undefined,
  attrs: typeof BOOT_ATTRS,
) {
  const mark = (name: string, count: unknown) => {
    if (typeof count === "number" && count >= 0 && count < 100)
      root.style.setProperty(name, String(Math.ceil(count)));
    else root.style.removeProperty(name);
  };
  const before = semesters?.before;
  mark(attrs.beforeVar, before);
  mark(attrs.beforePairsVar, before === undefined ? before : before / 2);
  for (let i = 0; i < 8; i++) {
    mark(attrs.semesterVar + i, semesters?.courses?.[i]);
    mark(attrs.gradesVar + i, semesters?.grades?.[i]);
  }
}

// Stringified into the document head, so it must be self-contained.
function applyBootHints(
  flagsKey: string,
  signedInKey: string,
  frameKey: string,
  signedInParam: string,
  attrs: typeof BOOT_ATTRS,
  text: string,
  wordsFrom: number,
  semesters: typeof markSemesters,
) {
  const root = document.documentElement;
  try {
    // Signed in now, whatever this browser last saw, so the account's place
    // never offers "Sign in" while /api/me answers: the page's request had
    // a session (the server marked it, src/routes/__root.tsx), or this is
    // the way back from signing in (V2.md §4.2).
    const session = root.getAttribute(attrs.account) === "in";
    // A browser with a session and nothing kept yet, not even that it's
    // signed out, is someone's other device: Plan loads as the plan it most
    // likely has, till the account says (~/features/four-year/plan-page).
    if (session && window.localStorage.getItem(signedInKey) === null)
      root.setAttribute(attrs.fourYear, "");
    if (
      session ||
      new URL(window.location.href).searchParams.has(signedInParam)
    )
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
    const params = new URL(window.location.href).searchParams;
    // A shared link's term is read-only, drawn without the picker's
    // chevron or its room, so its slot isn't held at the picker's width (below), nor at the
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
    // Nothing kept at all: there's no schedule here yet either.
    if (flags === null && signedIn === null && frame === null)
      root.setAttribute(attrs.empty, "");
    if (frame === null || typeof frame !== "object") return;
    const initials = quoted(frame.initials);
    if (signedIn === "1" && initials !== null && frame.initials.length <= 3)
      root.style.setProperty(attrs.initials, initials);
    // Over since the last visit, and not asked for by the address.
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const over =
      typeof frame.term?.until === "string" &&
      today > frame.term.until &&
      !params.has("term");
    const term = over ? undefined : frame.term;
    const name = quoted(term?.name);
    const short = quoted(term?.short);
    if (name !== null && short !== null) {
      root.setAttribute(attrs.term, "");
      root.style.setProperty(attrs.termName, name);
      root.style.setProperty(attrs.termShort, short);
      if (term.tag === "now" || term.tag === "next")
        root.setAttribute(attrs.termTag, term.tag);
    }
    if (frame.fourYear === true) root.setAttribute(attrs.fourYear, "");
    semesters(root, frame.semesters, attrs);
    if (frame.sidebar === "closed") root.setAttribute(attrs.sidebar, "closed");
    if (frame.phoneView === "day") root.setAttribute(attrs.phoneView, "day");
    // Not past its term: the next one can have a schedule with classes.
    // Nor for a link to another schedule, or to another term.
    const asked = params.get("planId");
    if (
      typeof frame.empty === "string" &&
      !over &&
      (asked === null ? !params.has("term") : asked === frame.empty)
    )
      root.setAttribute(attrs.empty, "");
    // The slots' widths as they last settled.
    const widths = frame.widths ?? {};
    const px = (key: string) => {
      const value = widths[key];
      return typeof value === "number" && value >= 0 && value <= 600
        ? value
        : null;
    };
    const picker = px(window.innerWidth < wordsFrom ? "term-s" : "term-l");
    if (picker !== null && picker > 0 && !shared && !over) {
      root.setAttribute(attrs.termWidth, "");
      root.style.setProperty(attrs.termWidthVar, `${picker}px`);
    }
    const plans = px("plans");
    if (plans !== null && plans > 0)
      root.style.setProperty(attrs.plansVar, `${plans}px`);
    const planName = px("plan-name");
    if (planName !== null && planName > 0) {
      root.setAttribute(attrs.planName, "");
      root.style.setProperty(attrs.planNameVar, `${planName}px`);
    }
  } catch {
    // Storage blocked: the frame waits for /api/me, as it always has.
  }
}

export const bootHintsInitScript = `(${applyBootHints.toString()})(${JSON.stringify(FLAGS_KEY)},${JSON.stringify(SIGNED_IN_KEY)},${JSON.stringify(FRAME_KEY)},${JSON.stringify(SIGNED_IN_PARAM)},${JSON.stringify(BOOT_ATTRS)},${JSON.stringify(SNAPSHOT_TEXT.source)},${TERM_WORDS_FROM},${markSemesters.toString()});`;

/**
 * The account's answer, on <html> for the frame's CSS: Plan, signing in and
 * seat alerts on or off, signed in or out, and the initials. The head script
 * set them from the last visit; this corrects them once /api/me answers.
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
  if (term && text(term.name) && text(term.short)) {
    out.term = { name: term.name, short: term.short };
    if (term.tag === "now" || term.tag === "next") out.term.tag = term.tag;
    if (
      typeof term.until === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(term.until)
    )
      out.term.until = term.until;
  }
  if (record.fourYear === true) out.fourYear = true;
  if (record.sidebar === "closed") out.sidebar = "closed";
  if (record.phoneView === "day") out.phoneView = "day";
  if (typeof record.empty === "string" && /^[\w-]{1,64}$/.test(record.empty))
    out.empty = record.empty;
  const number = (n: unknown): n is number =>
    typeof n === "number" && Number.isFinite(n);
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
  const semesters = record.semesters as Record<string, unknown> | undefined;
  const count = (n: unknown): n is number =>
    number(n) && Number.isInteger(n) && n >= 0 && n < 100;
  if (semesters && typeof semesters === "object" && count(semesters.before)) {
    const counts = (list: unknown) =>
      Array.isArray(list) && list.every(count) ? list.slice(0, 8) : [];
    out.semesters = {
      before: semesters.before,
      courses: counts(semesters.courses),
      grades: counts(semesters.grades),
    };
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
 * Whether this browser has a four-year plan (its counts, or null for none), for
 * Plan's loading frame: its cards as tall as the plan's
 * (~/components/workbench/semesters-skeleton). Marked on this page too, for the
 * next time Plan opens in it.
 */
export function rememberFourYear(plan: SemesterCounts | null): void {
  const root = document.documentElement;
  root.toggleAttribute(BOOT_ATTRS.fourYear, plan !== null);
  markSemesters(root, plan ?? undefined, BOOT_ATTRS);
  const kept = readFrame();
  if (
    (kept.fourYear ?? false) !== (plan !== null) ||
    JSON.stringify(kept.semesters) !== JSON.stringify(plan ?? undefined)
  )
    rememberFrame({
      fourYear: plan ? true : undefined,
      semesters: plan ?? undefined,
    });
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
