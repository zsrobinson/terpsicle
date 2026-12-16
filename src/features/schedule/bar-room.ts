import { type RefObject, useLayoutEffect, useReducer, useState } from "react";
import {
  BACK_ROOM,
  memoByFolds,
  monotoneFolds,
  restoreFolds,
} from "~/lib/bar-folds";
import {
  BAR_CROWD_ATTR,
  BAR_LEVELS,
  BAR_TERM_ATTR,
  barPageHere,
  crowdFolds,
  crowdLevel,
  rememberBar,
  setCrowd,
  setTermFold,
  TERM_FOLDS,
} from "~/lib/boot-hints";

// The scheduler's bar is a pure function of the window's width and the
// schedules (the owner, review round 15). Every bar folds by its own room,
// never a fixed breakpoint (round 16): what doesn't fit gives way in turn,
// by level, `data-bar-crowd` on <html> as every level up to it ("1 2 3"),
// which the CSS reads as `[:root[data-bar-crowd~='3']_&]`: the scheduler's
// credits (1), the Early access chip and the problem count's words (2), the
// product tabs for the product menu (3), Feedback's word (4), a signed-out
// "Sign in"'s word below 1024px only (6: from there it keeps it, review
// round 18) and the wordmark's (7); 5 is unused. A bar without schedule tabs takes the least level
// at which all of it shows whole (~/components/app-bar); a tablet's
// scheduler, its plans control's order (./plans-menu). Here, from 1024px,
// the schedule tabs get the room first: everything else gives way before a
// tab goes behind "N more", "Sign in" and the wordmark only for the open
// schedule's own tab (round 15). A tab is its whole name or is in "N more".
//
// The term folds apart from that, in one order that never shows less as
// the window grows (round 16): "Spring 2027 Next", "Spring ’27 Next",
// "Spring ’27" (`data-bar-term`), only for the open schedule's own tab
// (`TERM_LADDER`), so a tab more or fewer never changes it.
//
// How: the strip's room at each level is measured by drawing the bar at
// that level within one layout pass (nothing paints), and each schedule's
// tab by an unseen copy of every tab (./plan-tabs). It's decided again when
// the room, the schedules or the fonts change, and the window widths it
// changes at are kept in the frame snapshot per page (~/lib/boot-hints), so
// the next first paint draws the level it settles on.

/** The strip's gap between its tabs and controls (docs/RULES.md, L6). */
export const TAB_GAP = 4;

export { restoreFolds } from "~/lib/bar-folds";

/** The open schedule's …, and New schedule: the bar's 28px. */
const ICON = 28;
/** The first level that folds only for the open schedule's tab. */
const OPEN_TAB_LEVEL = 6;
/** Less than this short of a fit still fits: measuring's noise. */
const FIT_GIVE = 0.1;

export type BarCrowd = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

/**
 * What the strip needs to show the first `k` schedules' tabs, each its own
 * name's width (review round 17: a place held at the widest name left a
 * 234px pill around 71px of name), then the open schedule's …, New
 * schedule and, where some are behind it, the overflow control (`over`
 * wide), last: it names the open schedule where that's behind it, so a
 * switch changes only the strip's last control and moves nothing before
 * it (the owner, review rounds 15 and 16).
 */
export function stripSlots(
  widths: readonly number[],
  k: number,
): { slots: number[]; need: (over: number) => number } {
  const n = widths.length;
  const shown = Math.max(0, Math.min(k, n));
  const slots = widths.slice(0, shown);
  const tabs = slots.reduce((sum, w) => sum + w, 0);
  return {
    slots,
    need: (over) => {
      const behind = shown < n;
      const items = shown + 2 + (behind ? 1 : 0);
      return tabs + 2 * ICON + (behind ? over : 0) + TAB_GAP * (items - 1);
    },
  };
}

/** The overflow control's width with `shown` tabs: a number, or by count. */
export type OverWidth = number | ((shown: number) => number);

const overAt = (more: OverWidth, shown: number) =>
  typeof more === "number" ? more : more(shown);

/**
 * The bar's level and how many tabs it shows, from `rooms` (the strip's
 * room at each level, 0 to 7), every schedule's whole tab, and the
 * overflow control's width at each count (`more`): the most tabs that fit
 * whole, at the least level that fits them. "Sign in"'s word and the
 * wordmark give way for the first tab alone, never for one more (the
 * owner, review round 15), nor so that every schedule shows (round 17's
 * exception, dropped in round 19: it folded them at one width and not at
 * a narrower one). Where not even one fits, none: every schedule behind
 * the overflow.
 */
export function decideBar(input: {
  rooms: readonly number[];
  widths: readonly number[];
  more: OverWidth;
}): { level: BarCrowd; shown: number } {
  const { rooms, widths, more } = input;
  const n = widths.length;
  for (let shown = n; shown >= 0; shown--) {
    const need = stripSlots(widths, shown).need(overAt(more, shown));
    // "Sign in"'s word and the wordmark give way for the open schedule's
    // own tab alone: never for a tab more, nor so that every schedule
    // shows (round 17's exception), or the bar folded them at one width
    // and not narrower (the coordinator, review round 19: a wider window
    // never shows less).
    const deepest = shown >= 2 ? OPEN_TAB_LEVEL - 1 : rooms.length - 1;
    for (let level = 0; level <= Math.min(deepest, rooms.length - 1); level++)
      if ((rooms[level] ?? 0) + FIT_GIVE >= need)
        return { level: level as BarCrowd, shown };
  }
  // Not even the overflow fits: every schedule behind it, all folded.
  return { level: (rooms.length - 1) as BarCrowd, shown: 0 };
}

/**
 * The scheduler's term's fold and the bar's level that come with it, in
 * the one order the term folds in, nested so a wider window never shows
 * less of it (the owner, review round 16: "'Spring 2027 Next' -> 'Spring
 * ’27 Next' -> 'Spring ’27' ... monotonic in width"): the credits, the
 * chip, then the term's long form, the product tabs, Feedback's word, the
 * term's tag, "Sign in"'s word and the wordmark's.
 */
export const TERM_LADDER: readonly (readonly [BarCrowd, number])[] = [
  [0, 0],
  [1, 0],
  [2, 0],
  [2, 1],
  [3, 1],
  [4, 1],
  [4, 2],
  [6, 2],
  [7, 2],
];

/**
 * The term's fold: the first step of `TERM_LADDER` whose room (`rooms`,
 * one per step) fits `need`, the open schedule's own tab and the strip's
 * controls. Only the open schedule's tab folds the term, never one more
 * tab beside it, so the term is a function of the window's width alone
 * for given schedules, and never shows less as the window grows.
 */
export function decideTerm(rooms: readonly number[], need: number): number {
  const step = TERM_LADDER.findIndex(
    (_, i) => (rooms[i] ?? 0) + FIT_GIVE >= need,
  );
  return TERM_LADDER[step < 0 ? TERM_LADDER.length - 1 : step]?.[1] ?? 0;
}

/**
 * The window widths below which the term takes each fold, for the frame
 * snapshot: below where the step before its first falls `need` short.
 */
export function termThresholds(
  width: number,
  rooms: readonly number[],
  need: number,
): number[] {
  return Array.from({ length: TERM_FOLDS }, (_, i) => {
    const first = TERM_LADDER.findIndex(([, fold]) => fold > i);
    const room = rooms[first - 1] ?? 0;
    return Math.round((width + need - room - FIT_GIVE) * 100) / 100;
  });
}

/** The level on <html>, the one the CSS reads. */
function shownCrowd(): number {
  return crowdLevel(document.documentElement.getAttribute(BAR_CROWD_ATTR));
}

/** The term's fold on <html>. */
function shownTerm(): number {
  return crowdLevel(document.documentElement.getAttribute(BAR_TERM_ATTR));
}

/** Whole pixels up, as every control in the bar is drawn (L6). */
const whole = (n: number) => Math.ceil(n - 0.01);

/**
 * The strip's layout for the Schedules nav `strip`: how many tabs show and
 * the width of each slot, and the bar's level and the term's fold, decided
 * before the paint. `measure` is the unseen list of every schedule's tab
 * and "N more", in order (./plan-tabs); `key` changes with whatever they
 * say (the names, the main schedule). Not while `paused` (a name being
 * edited, or the schedules not read yet). How many show is the same
 * whichever is open, and the last place is as wide as the widest name that
 * can stand in it (`stripSlots`), so opening another moves nothing after
 * the tabs (the owner, review round 16).
 */
export function useStripLayout(
  strip: RefObject<HTMLElement | null>,
  measure: RefObject<HTMLElement | null>,
  key: string,
  paused: boolean,
): { shown: number; slots: number[]; widths: number[] } | null {
  const [layout, setLayout] = useState<{
    shown: number;
    slots: number[];
    widths: number[];
  } | null>(null);
  // Fonts arriving and the strip's room changing decide it again.
  const [tick, again] = useReducer((n: number) => n + 1, 0);
  useLayoutEffect(() => {
    const parent = strip.current?.parentElement;
    if (!parent || typeof ResizeObserver === "undefined") return;
    // The problem count's slot taking its own room decides it again.
    const slot = strip.current
      ?.closest("[data-slot=app-bar]")
      ?.querySelector("[data-problems-slot]");
    const fill = new MutationObserver(again);
    if (slot) fill.observe(slot, { attributeFilter: ["data-fill"] });
    let last = parent.clientWidth;
    const observer = new ResizeObserver(() => {
      if (Math.abs(parent.clientWidth - last) < 0.5) return;
      last = parent.clientWidth;
      again();
    });
    observer.observe(parent);
    window.addEventListener("resize", again);
    document.fonts?.addEventListener("loadingdone", again);
    return () => {
      observer.disconnect();
      fill.disconnect();
      window.removeEventListener("resize", again);
      document.fonts?.removeEventListener("loadingdone", again);
    };
  }, [strip]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: decided again when the schedules, the room or the fonts change
  useLayoutEffect(() => {
    const nav = strip.current;
    const parent = nav?.parentElement;
    const bar = nav?.closest("[data-slot=app-bar]");
    const list = measure.current;
    const width = window.innerWidth;
    // Below 1024px a plans menu stands for the tabs and decides the level
    // (./plans-menu).
    if (width < 1024) {
      // Its tabs unseen there, every one, as a wider window would start.
      const n = measure.current?.querySelectorAll("[data-measure-tab]").length;
      if (n !== undefined)
        setLayout((was) =>
          was?.shown === n && was.slots.length === 0
            ? was
            : { shown: n, slots: [], widths: [] },
        );
      return;
    }
    if (!nav || !parent || !list || paused) return;
    const tabs = [...list.querySelectorAll<HTMLElement>("[data-measure-tab]")];
    const widths = tabs.map((el) => whole(el.getBoundingClientRect().width));
    const span = (selector: string) =>
      whole(list.querySelector(selector)?.getBoundingClientRect().width ?? 0);
    const moreWidth = span("[data-measure-more]");
    // The overflow control's room with `k` tabs shown: the widest it can
    // say, "N more" or any schedule behind it by name (with "+N" for the
    // others), whichever is open, so a switch changes nothing in the bar
    // (the owner, rounds 15 and 16) and nothing holds room inside a tab or
    // between controls (round 17): what's spare is after the last.
    const pills = tabs.map((el) =>
      span(
        `[data-measure-pill="${CSS.escape(el.getAttribute("data-measure-tab") ?? "")}"]`,
      ),
    );
    const plus = span("[data-measure-plus]");
    const more = (k: number) =>
      Math.max(
        moreWidth,
        ...pills
          .slice(k)
          .map((w) => w + (widths.length - k - 1 > 0 ? TAB_GAP + plus : 0)),
      );
    // Nothing laid out to measure yet: again next frame, where the page
    // lays out at all; in a test's DOM, every tab, unsized.
    if (widths.length === 0 || widths.some((w) => w === 0)) {
      if (nav.offsetWidth > 0) {
        const frame = requestAnimationFrame(again);
        return () => cancelAnimationFrame(frame);
      }
      setLayout((was) =>
        was?.shown === widths.length && was.slots.length === 0
          ? was
          : { shown: widths.length, slots: [], widths: [] },
      );
      return;
    }
    // While the problem count's slot holds the width the frame snapshot
    // kept for a count still coming, its room doesn't answer the level, so
    // the snapshot's level and term stand, with the tabs that fit at them;
    // it's decided again once the count is in (`data-fill`).
    // And while the page's face is still coming: the bar is measured in it
    // (the owner, review round 15), and a level decided in the fallback
    // face moved it again as the face came.
    const held =
      document.fonts?.status === "loading" ||
      (document.documentElement.getAttribute("data-boot-problems") === "w" &&
        bar?.querySelector("[data-problems-slot][data-fill=loading]") != null);
    const wasLevel = shownCrowd();
    const wasFolds = crowdFolds();
    const wasTerm = shownTerm();
    // The open schedule's own tab and the strip's controls: what the term
    // folds for, and nothing more.
    const own = stripSlots(widths, 1).need(more(1));
    // The strip's room at every step of the term's order, then at every
    // level with the term's fold, the bar drawn at each in turn within
    // this layout pass: nothing paints.
    // The problem count's slot as one control, 28px, whatever its words: a
    // count's come and go with the level (its words fold at 2, review round
    // 18), "No problems"'s by the window's width (from 1280px), and the
    // term mustn't give way to them, or a wider window would show less of
    // it (the owner, review round 16).
    const problems = bar?.querySelector<HTMLElement>("[data-problems-slot]");
    const words = () =>
      Math.max(0, (problems?.getBoundingClientRect().width ?? 0) - ICON);
    const ladder = TERM_LADDER.map(([level, fold]) => {
      setCrowd(level);
      setTermFold(fold);
      return parent.clientWidth + words();
    });
    const fold = held ? wasTerm : decideTerm(ladder, own);
    setTermFold(fold);
    const rooms: number[] = [];
    for (let l = 0; l <= BAR_LEVELS; l++) {
      setCrowd(l);
      rooms.push(parent.clientWidth);
    }
    // The bar `delta`px wider: its room grows one for one with the window.
    const at = (delta: number) => {
      const d = decideBar({
        rooms: rooms.map((room) => room + delta),
        widths,
        more,
      });
      return { ...d, need: stripSlots(widths, d.shown).need(more(d.shown)) };
    };
    const decided = at(0);
    const level = held ? (wasLevel as BarCrowd) : decided.level;
    // Held, the tabs that fit at the level that stands, by decideBar's own
    // rule: a tab more never takes Sign in's word or the wordmark (3 tabs
    // drawn at level 7 at 1100px went to one as the count came, round 19).
    const shown = held
      ? decideBar({ rooms: rooms.slice(0, level + 1), widths, more }).shown
      : decided.shown;
    // What folds: every part up to the level, then each earlier one back
    // wherever it fits whole beside the tabs (review round 17), and every
    // part that a wider window folds too, so a wider one never shows less
    // (the coordinator, review round 19: Feedback a word at 1440 and an
    // icon at 1280 and 1536, as a tab more showed at each).
    const roomWith = memoByFolds((folded) => {
      setCrowd(folded);
      return parent.clientWidth;
    });
    const settled = held
      ? null
      : monotoneFolds(width, (delta) => {
          const d = at(delta);
          return restoreFolds(
            d.level,
            (f) => roomWith(f) + delta + FIT_GIVE >= d.need + BACK_ROOM,
          );
        });
    const folds = settled ? settled.folds : wasFolds;
    setCrowd(folds);
    if (settled)
      rememberBar(barPageHere(), width, [
        ...settled.thresholds,
        ...termThresholds(width, ladder, own),
      ]);
    setCrowd(folds);
    const slots = stripSlots(widths, shown).slots;
    setLayout((was) =>
      was &&
      was.shown === shown &&
      was.slots.length === slots.length &&
      was.slots.every((w, i) => w === slots[i]) &&
      was.widths.join() === widths.join()
        ? was
        : { shown, slots, widths },
    );
  }, [key, paused, tick]);
  return layout;
}
