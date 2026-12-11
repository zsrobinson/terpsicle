import { type RefObject, useLayoutEffect, useReducer } from "react";
import {
  BAR_CROWD_ATTR,
  barBandOf,
  crowdLevel,
  crowdTokens,
  readFrame,
  rememberFrame,
  rememberWidth,
  type SlotWidth,
} from "~/lib/boot-hints";

// The scheduler's bar gives its schedule tabs the room first (the owner,
// review round 7: "a wider window must never show fewer tabs"; review
// round 8: a tab's name is the last thing cut). Everything else gives way,
// in turn, before any tab is cut or goes behind "N more": from 1680px the
// Early access chip and the credits (level 1), from 1360px the product
// tabs' names (level 2), from 1100px the product marks themselves, for the
// product menu narrower bars have (level 3), then Feedback's word (level
// 4), the term's Now or Next tag (level 5), then the product menu's names
// one at a time, the wordmark's (level 6) before the product's (level 7),
// leaving its marks: the product you're in keeps its name longest. The level is `data-bar-crowd` on <html>, as
// every level up to it ("1 2 3"), which the CSS reads as
// `[data-bar-crowd~='3']` (./top-bar, ./term-switcher,
// ~/components/app-bar, ~/components/product-tabs,
// ~/components/product-menu, ~/features/feedback/feedback-button), so
// every bar draws the same while it's set and nothing moves between
// products.
//
// It's decided from widths that don't depend on it: the room the strip
// would have with everything collapsed (what's shown now, added back) and
// every schedule's whole tab, measured or, for one behind "N more", set in
// its font. So collapsing never brings itself back. It's decided only once
// the schedules are in (`paused` until then: a strip with no tabs yet
// would call for no level, review round 8), changes only while the
// pointer is off the bar (docs/RULES.md, R-A), and the window widths it
// changes at are kept in the frame snapshot (~/lib/boot-hints), so the
// next first paint draws the level it settles on.

/** Where the marks, the names, and the chip and the credits show (CSS's). */
const MARKS_FROM = 1100;
const NAMES_FROM = 1360;
const EXTRAS_FROM = 1680;
/** The bar's gap between parts (docs/RULES.md, L6). */
const PART_GAP = 8;
/**
 * The tabs' gap, and the room a tab's padding takes beside its name: 10px
 * each side, and nothing more (./plan-tabs; review round 13 took out the
 * 32px every tab kept for a … of its own).
 */
const TAB_GAP = 4;
const TAB_PAD = 20;
/** Less than this short of a fit still fits: measuring's noise. */
const FIT_GIVE = 0.1;
/** The open schedule's one …, after the tabs (./plan-tabs). */
const SCHEDULE_MENU = 28;
/** The term picker's gap before its tag (./term-slot, `TERM_TRIGGER`). */
const TERM_GAP = 4;
/** The parts whose widths are kept to weigh them while they're folded. */
const PART_KEYS = [
  "bar-chip",
  "bar-credits",
  "bar-marks",
  "bar-menu",
  "bar-menu-names",
  "bar-menu-here",
  "bar-feedback",
] as const;
/** Feedback as an icon (docs/RULES.md, L6's 28px). */
const ICON_BUTTON = 28;
/**
 * Widths before they've been seen to measure (the wordmark and marks; the
 * product menu; the chip; the credits; Feedback's word; the product menu's
 * names).
 */
const MARKS_FALLBACK = 293;
const MENU_FALLBACK = 231;
const CHIP_FALLBACK = 71;
const CREDITS_FALLBACK = 96;
const FEEDBACK_WORD_FALLBACK = 75;
const MENU_NAMES_FALLBACK = 150;
/** The product's own name in the menu ("Schedule") and the gap before it. */
const HERE_NAME_FALLBACK = 70;

export type BarCrowd = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

/**
 * The level for `room` (the strip's room with everything collapsed) and
 * `need` (every tab whole, their gaps and +), given what each level gives
 * back at this width (`grows[i]`, level i + 1's). The least level the tabs
 * fit at; past every one, the last that gives anything. `now` is the
 * level shown, for a pixel's hysteresis on the way back.
 */
export function barCrowd(input: {
  room: number;
  need: number;
  grows: readonly number[];
  now: number;
}): BarCrowd {
  const { room, need, grows, now } = input;
  for (let level = 0; level <= grows.length; level++) {
    // Collapsed: every stage up to `level`; shown: the rest.
    const shown = grows.slice(level).reduce((sum, g) => sum + g, 0);
    // A hair's give: a part measured at 77.953px one pass and kept as
    // 77.95 the next put an exact fit 0.05px short, and the pixel of
    // hysteresis then held the deeper level until a reload (review round
    // 13, 1024px: level 7 before a reload, 6 after).
    if (room - shown + FIT_GIVE >= need + (level < now ? 1 : 0))
      return level as BarCrowd;
  }
  return lastGiving(grows);
}

/** The last level that gives anything back: none past it is worth taking. */
function lastGiving(grows: readonly number[]): BarCrowd {
  for (let level = grows.length; level > 0; level--)
    if ((grows[level - 1] ?? 0) > 0) return level as BarCrowd;
  return 0;
}

/**
 * The window widths below which the bar takes each level, for the frame
 * snapshot: the strip's room grows with the window, one for one, so level
 * i + 1 is needed below `fixed` (the window's width less the strip's room,
 * plus what the tabs need) and what the levels from it give back. 0 past
 * the last level that gives anything, as `barCrowd` never takes those.
 */
export function crowdThresholds(
  fixed: number,
  grows: readonly number[],
): number[] {
  const last = lastGiving(grows);
  return grows.map((_, i) =>
    i < last
      ? Math.ceil(fixed + grows.slice(i).reduce((sum, g) => sum + g, 0))
      : 0,
  );
}

let canvas: CanvasRenderingContext2D | null = null;

/** A name's width in the tabs' type, for a tab that isn't drawn. */
function textWidth(text: string, font: string): number {
  if (typeof document === "undefined") return 0;
  canvas ??= document.createElement("canvas").getContext("2d");
  if (!canvas) return 0;
  canvas.font = font;
  return canvas.measureText(text).width;
}

/** The level on <html>, the one the CSS reads. */
function shownCrowd(): number {
  return crowdLevel(document.documentElement.getAttribute(BAR_CROWD_ATTR));
}

/**
 * The window width the pointer last moved over the bar at, where the
 * level holds while the pointer's on it (R-A). A window resized since has
 * moved every target anyway, so its level is decided for the new width
 * at once, pointer or not, until the pointer moves on the bar again
 * (review round 11: a bar resized from 1440 to 1100px with the pointer on
 * it kept 1440's level, cut "Engineering heavy option", and drew another
 * level than the same schedules after a reload). The load's own width to
 * start: its first frame's level is the head script's (~/lib/boot-hints),
 * held as any other.
 */
let pointerAt = typeof window === "undefined" ? 0 : window.innerWidth;
let watching = false;
/**
 * Whether this load has decided the level from the bar it measured. Till
 * then the level is the frame snapshot's, which may be stale (the
 * schedules, their names or the bar's parts changed since it was kept),
 * and its correction is the load's own, made at once, the pointer on the
 * bar or not: held for the pointer, a cut name and the product marks
 * stayed until the pointer left the bar (review round 12: a pointer
 * resting on the bar at load kept a stale level 2 at 1280, "Engineering
 * heavy opti…", until Feedback's popup took it off the bar 40s later).
 */
let decided = false;
/** The window width the bar last unfolded at to measure its parts. */
let probedAt = 0;

function watchPointer() {
  if (watching) return;
  watching = true;
  document.addEventListener(
    "pointermove",
    (event) => {
      if (
        event.target instanceof Element &&
        event.target.closest("[data-slot=app-bar]")
      )
        pointerAt = window.innerWidth;
    },
    { passive: true, capture: true },
  );
}

function setCrowd(level: BarCrowd) {
  const root = document.documentElement;
  if (level === 0) root.removeAttribute(BAR_CROWD_ATTR);
  else root.setAttribute(BAR_CROWD_ATTR, crowdTokens(level));
}

/**
 * A part's width: as measured now (kept in the frame snapshot), else as it
 * was last measured, on this visit or one before, else a guess. So a part
 * folded away weighs what it did when it was drawn, and the level doesn't
 * swing as the bar measures what it unfolds.
 */
function part(key: SlotWidth, now: number | null, guess: number): number {
  if (now !== null && now > 0) {
    rememberWidth(key, now);
    return now;
  }
  return readFrame().widths?.[key] ?? guess;
}

/**
 * What a schedule tab's name (./plan-tabs) lacks to be whole: the room its medium width (the
 * name's reservation, `data-name-reserve`) needs past what it has.
 */
export function nameLacks(li: Element): number {
  const name = li.querySelector<HTMLElement>(".truncate");
  const reserve = li.querySelector<HTMLElement>("[data-name-reserve]");
  if (!name) return 0;
  const whole = Math.max(name.scrollWidth, reserve?.scrollWidth ?? 0);
  return Math.max(0, whole - name.clientWidth);
}

/** An element's drawn width: 0 where it isn't drawn. */
const widthOf = (el: Element | null | undefined) =>
  el ? el.getBoundingClientRect().width : 0;

/**
 * Keeps the bar's level for the schedule tabs in `strip` (the Schedules
 * nav): every schedule's name, in tab order. `paused` while the strip is
 * held under the pointer or a name is being edited.
 */
export function useBarRoom(
  strip: RefObject<HTMLElement | null>,
  names: readonly string[],
  paused: boolean,
) {
  const [tick, again] = useReducer((n: number) => n + 1, 0);
  useLayoutEffect(() => {
    const nav = strip.current;
    const parent = nav?.parentElement;
    const bar = nav?.closest<HTMLElement>("[data-slot=app-bar]");
    const width = window.innerWidth;
    // Below 1024px a plans menu stands for the tabs and no level applies,
    // as the head script draws it there: a level kept from a wider window
    // folded a 768px bar's names until the next reload (review round 10).
    if (barBandOf(width) === null) {
      if (shownCrowd() !== 0) setCrowd(0);
      return;
    }
    // Not before the schedules are in.
    if (!nav || !parent || !bar || paused || nav.offsetWidth === 0) return;
    watchPointer();

    // What's shown now of the parts that grow, added back to the strip's
    // room, and what each level gives back at this width.
    const weigh = () => {
      // What's shown now of what grows, to add back.
      let shown = 0;
      let nameWidth = 0;
      let namesShown = 0;
      for (const tab of bar.querySelectorAll<HTMLElement>("[data-tab-name]")) {
        const inner = tab.firstElementChild;
        nameWidth += widthOf(inner);
        if (getComputedStyle(tab).position !== "absolute")
          namesShown += widthOf(tab);
      }
      shown += namesShown;
      const level0 = shownCrowd();
      // The chip, then the credits, each with the gap before it.
      const chipBox = widthOf(bar.querySelector("[data-testid=early-access]"));
      const chip = part("bar-chip", chipBox || null, CHIP_FALLBACK);
      if (chipBox > 0) shown += chip + PART_GAP;
      const creditsBox = widthOf(bar.querySelector("[data-credits-slot]"));
      const credits = part("bar-credits", creditsBox || null, CREDITS_FALLBACK);
      if (creditsBox > 0) shown += credits + PART_GAP;
      // The product menu's names (the wordmark's, the product's), each with
      // the gap before it, the menu drawn or not (the marks, while they're
      // drawn, stand for the menu with its names). They give way one at a
      // time: the wordmark's at level 6, the product's at 7, so a bar with
      // room for one keeps the product you're in named (review round 11:
      // both went at 1100px beside 104px free).
      const menuBox = widthOf(bar.querySelector("[data-bar-menu]"));
      const wordmarkBox = widthOf(
        bar.querySelector("[data-bar-menu] [data-menu-name=wordmark]"),
      );
      const hereBox = widthOf(
        bar.querySelector("[data-bar-menu] [data-menu-name=here]"),
      );
      const namesDrawn = menuBox > 0 && wordmarkBox > 1 && hereBox > 1;
      const menuNames = part(
        "bar-menu-names",
        namesDrawn ? wordmarkBox + hereBox + 2 * PART_GAP : null,
        MENU_NAMES_FALLBACK,
      );
      const hereName = Math.min(
        menuNames,
        part(
          "bar-menu-here",
          namesDrawn ? hereBox + PART_GAP : null,
          HERE_NAME_FALLBACK,
        ),
      );
      const wordmarkName = menuNames - hereName;
      if (level0 < 6) shown += wordmarkName;
      if (level0 < 7) shown += hereName;
      // The menu with its names, and the wordmark and marks in its place.
      // Its whole width with both names, whichever are folded now.
      const menu = part(
        "bar-menu",
        menuBox > 0
          ? menuBox +
              (wordmarkBox > 1 ? 0 : wordmarkName) +
              (hereBox > 1 ? 0 : hereName)
          : null,
        MENU_FALLBACK,
      );
      const marksBox = widthOf(bar.querySelector("[data-frame-region=start]"));
      const marks = part(
        "bar-marks",
        marksBox > 0
          ? marksBox - namesShown - (chipBox > 0 ? chipBox + PART_GAP : 0)
          : null,
        MARKS_FALLBACK,
      );
      if (marksBox > 0) shown += marks - menu;
      // Feedback's word.
      const wordBox = widthOf(bar.querySelector("[data-feedback-word]"));
      const feedbackWord = part(
        "bar-feedback",
        wordBox > 1
          ? widthOf(bar.querySelector("[data-testid=feedback-button]")) -
              ICON_BUTTON
          : null,
        FEEDBACK_WORD_FALLBACK,
      );
      if (wordBox > 1) shown += feedbackWord;
      // The term's tag and the gap before it, which give their room back
      // once the picker is in (its slot then fits what it holds,
      // ./term-slot). Its chevron stays at every width (docs/RULES.md, L6).
      const tagEl = bar.querySelector("[data-term-tag]");
      const tagBox = widthOf(tagEl);
      const tag = part("bar-tag", tagBox || null, 0);
      const fits = bar.querySelector("[data-term-slot][data-filled]") !== null;
      const tagGives = tagEl && fits ? tag + TERM_GAP : 0;
      if (tagBox > 0) shown += tagGives;

      // Every schedule's whole tab: the drawn ones measured, the rest set in
      // the drawn ones' type.
      const tabs = [...nav.querySelectorAll<HTMLElement>("li[data-plan-id]")];
      // Each takes the room of its name in medium whether it's open or
      // not (./plan-tabs), so `whole` is what it takes open.
      const drawn = tabs.map((li) => ({
        text: li.querySelector(".truncate")?.textContent ?? "",
        whole: li.getBoundingClientRect().width + nameLacks(li),
      }));
      const sample = tabs[0]?.querySelector("[data-name-reserve]");
      const font = sample ? getComputedStyle(sample).font : "";
      const left = [...names];
      let need = 0;
      for (const tab of drawn) {
        need += tab.whole;
        const at = left.indexOf(tab.text);
        if (at >= 0) left.splice(at, 1);
      }
      for (const name of left) need += textWidth(name, font) + TAB_PAD;
      const plus =
        nav
          .querySelector<HTMLElement>("[aria-label='New schedule']")
          ?.getBoundingClientRect().width ?? 28;
      // And the open schedule's one … after the tabs, with its gap.
      const options =
        nav
          .querySelector<HTMLElement>("[data-schedule-menu]")
          ?.getBoundingClientRect().width ?? SCHEDULE_MENU;
      need += plus + options + TAB_GAP * (names.length + 1);

      const room = parent.clientWidth + shown;
      const grows = [
        width >= EXTRAS_FROM ? chip + credits + 2 * PART_GAP : 0,
        width >= NAMES_FROM ? nameWidth : 0,
        width >= MARKS_FROM ? Math.max(0, marks - menu) : 0,
        width >= MARKS_FROM ? feedbackWord : 0,
        tagGives,
        wordmarkName,
        hereName,
      ];
      return { room, need, grows };
    };
    const now = shownCrowd();
    // A part folded away that this browser has never seen drawn would be
    // weighed by a guess (review round 11: guesses for the chip and the
    // credits, never drawn below 1680px, kept them folded beside 145px
    // free at 1680, and a reload drew the same guess). Drawn for a moment, unfolded, it's
    // measured instead, all within this layout pass, so nothing paints.
    const kept = readFrame().widths ?? {};
    const unseen = PART_KEYS.some((key) => kept[key] === undefined);
    // Once a width a load, as a part may have nothing to draw there.
    if (unseen && now > 0 && probedAt !== width) {
      probedAt = width;
      setCrowd(0);
      weigh();
      setCrowd(3);
      weigh();
      setCrowd(now as BarCrowd);
    }
    const { room, need, grows } = weigh();
    const level = barCrowd({ room, need, grows, now });

    // The window widths this band changes level at, for the next first
    // paint.
    const band = barBandOf(width);
    if (band) {
      const at = crowdThresholds(width - room + need, grows);
      const kept = readFrame().bar?.[band];
      if (!kept || kept.some((n, i) => n !== at[i]))
        rememberFrame({ bar: { ...readFrame().bar, [band]: at } });
    }

    const first = !decided;
    decided = true;
    if (level === now) return;
    // Never under the pointer (R-A): once it leaves the bar. Unless the
    // window's been resized since it moved there (`pointerAt`), or this is
    // the load's first decision (`decided`).
    if (!first && bar.matches(":hover") && width === pointerAt) {
      bar.addEventListener("pointerleave", again, { once: true });
      return () => bar.removeEventListener("pointerleave", again);
    }
    setCrowd(level);
  });
  return tick;
}
