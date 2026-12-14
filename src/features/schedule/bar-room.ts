import { type RefObject, useLayoutEffect, useReducer, useState } from "react";
import {
  BAR_CROWD_ATTR,
  BAR_LEVELS,
  barBandOf,
  crowdLevel,
  crowdTokens,
  readFrame,
  rememberFrame,
} from "~/lib/boot-hints";

// The scheduler's bar is a pure function of the window's width and the
// schedules (the owner, review round 15: "the bar is a pure function of
// width + data, measured after fonts load"). It gives its schedule tabs the
// room first: everything else gives way, in turn, before a tab goes behind
// "N more": from 1680px the Early access chip and the credits (level 1),
// level 2 unused (it folded "No problems"'s words, which the problem
// count's slot now decides by the window's width alone, before the first
// paint: the owner, round 15), from 1360px the product
// tabs, for the product menu, "terpsicle / Schedule ⌄" (level 3), Feedback's
// word (level 4), the term's Now or Next tag (level 5), then a signed-out
// "Sign in"'s word (level 6), and the product menu's wordmark to its mark
// (level 7), where the open schedule's tab has no room otherwise (the
// owner, review round 15). A tab is its
// whole name or is in "N more": no name is ever cut (round 15). The menu's
// names never give way, and the products are never five marks with no
// names (round 14). The level is `data-bar-crowd` on <html>, as every level
// up to it ("1 2 3"), which the scheduler's bar's CSS reads as
// `[:root[data-bar-crowd~='3']_[data-bar=schedule]_&]` (./top-bar,
// ./term-switcher, ./term-slot, ~/components/app-bar,
// ~/components/workbench/status, ~/features/feedback/feedback-button):
// other products' bars draw their own room, names and Feedback's word
// whenever they fit (round 15).
//
// How: the strip's room at each level is measured by drawing the bar at
// that level within one layout pass (nothing paints), and each schedule's
// tab by an unseen copy of every tab (./plan-tabs), so nothing depends on
// what's drawn now, the pointer, or a width kept from before. The most tabs
// that fit whole, at the least level that fits them, wins. It's decided
// again when the room, the schedules or the fonts change, and the window
// widths it changes at are kept in the frame snapshot (~/lib/boot-hints),
// so the next first paint draws the level it settles on.

/** The strip's gap between its tabs and controls (docs/RULES.md, L6). */
export const TAB_GAP = 4;
/** The open schedule's …, and New schedule: the bar's 28px. */
const ICON = 28;
/** The first level that folds only for the open schedule's tab. */
const OPEN_TAB_LEVEL = 6;
/** Less than this short of a fit still fits: measuring's noise. */
const FIT_GIVE = 0.1;

export type BarCrowd = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

/**
 * What the strip needs to show the first `k` slots of `widths` (every
 * schedule's whole tab, in order), the last of them held at the widest it
 * may hold: the k-th tab, or one from "N more" pulled into its place when
 * it's opened, so opening any schedule moves nothing after the tabs (the
 * owner, review round 15; docs/RULES.md, R-A). Then the open schedule's …,
 * "N more" (`more` wide) where some are behind it, and New schedule.
 */
export function stripSlots(
  widths: readonly number[],
  k: number,
): { slots: number[]; need: (more: number) => number } {
  const n = widths.length;
  const shown = Math.max(0, Math.min(k, n));
  const slots = widths.slice(0, Math.max(0, shown - 1));
  if (shown > 0) slots.push(Math.max(...widths.slice(shown - 1)));
  const tabs = slots.reduce((sum, w) => sum + w, 0);
  return {
    slots,
    need: (more) => {
      const behind = shown < n;
      const items = shown + 2 + (behind ? 1 : 0);
      return tabs + 2 * ICON + (behind ? more : 0) + TAB_GAP * (items - 1);
    },
  };
}

/**
 * The bar's level and how many tabs it shows, from `rooms` (the strip's
 * room at each level, 0 to 7), every schedule's whole tab, and "N more"'s
 * width: the most tabs that fit whole, at the least level that fits them.
 * Where not even one does, none: every schedule in "N more".
 */
export function decideBar(input: {
  rooms: readonly number[];
  widths: readonly number[];
  more: number;
}): { level: BarCrowd; shown: number } {
  const { rooms, widths, more } = input;
  const n = widths.length;
  for (let shown = n; shown >= 0; shown--) {
    const need = stripSlots(widths, shown).need(more);
    // "Sign in"'s word and the wordmark give way only so the open
    // schedule's own tab shows, never for one more beside it (the owner,
    // review round 15: "Nothing else folds for this").
    const deepest = shown >= 2 ? OPEN_TAB_LEVEL - 1 : rooms.length - 1;
    for (let level = 0; level <= Math.min(deepest, rooms.length - 1); level++)
      if ((rooms[level] ?? 0) + FIT_GIVE >= need)
        return { level: level as BarCrowd, shown };
  }
  // Not even "N more" fits: every schedule behind it, all folded.
  return { level: (rooms.length - 1) as BarCrowd, shown: 0 };
}

/**
 * How many tabs show at `room` with the tab at `active` open: the most that
 * fit whole, filling from the left, the open one in the last place where
 * it's further on (the owner, review round 15). Never fewer than the level
 * was decided for (`decideBar`), as the last place held the widest.
 */
export function shownFor(input: {
  room: number;
  widths: readonly number[];
  more: number;
  active: number;
}): number {
  const { room, widths, more, active } = input;
  const n = widths.length;
  for (let shown = n; shown >= 1; shown--) {
    const tabs = widths.slice(0, shown - 1);
    tabs.push(widths[active >= shown - 1 ? active : shown - 1] ?? 0);

    const behind = shown < n;
    const items = shown + 2 + (behind ? 1 : 0);
    const need =
      tabs.reduce((sum, w) => sum + w, 0) +
      2 * ICON +
      (behind ? more : 0) +
      TAB_GAP * (items - 1);
    if (room + FIT_GIVE >= need) return shown;
  }
  // Where not even one whole tab fits, every schedule is in "N more" and
  // the … still names the open one (the owner's rule, review round 15: a
  // tab that doesn't fit whole goes into "more").
  return 0;
}

/**
 * The window widths below which the bar takes each level, for the frame
 * snapshot: the strip's room grows with the window, one for one, so level
 * i + 1 is needed below the width where level i's room is `need` short.
 */
export function crowdThresholds(
  width: number,
  rooms: readonly number[],
  need: number,
): number[] {
  return rooms
    .slice(0, BAR_LEVELS)
    .map((room) => Math.round((width + need - room - FIT_GIVE) * 100) / 100);
}

/** The level on <html>, the one the CSS reads. */
function shownCrowd(): number {
  return crowdLevel(document.documentElement.getAttribute(BAR_CROWD_ATTR));
}

function setCrowd(level: number) {
  const root = document.documentElement;
  if (level === 0) root.removeAttribute(BAR_CROWD_ATTR);
  else root.setAttribute(BAR_CROWD_ATTR, crowdTokens(level));
}

/** Whole pixels up, as every control in the bar is drawn (L6). */
const whole = (n: number) => Math.ceil(n - 0.01);

/**
 * The strip's layout for the Schedules nav `strip`: how many tabs show and
 * the width of each slot, and the bar's level, decided before the paint.
 * `measure` is the unseen list of every schedule's tab and "N more", in
 * order (./plan-tabs); `key` changes with whatever they say (the names,
 * the main schedule). Not while `paused` (a name being edited, or the
 * schedules not read yet).
 */
export function useStripLayout(
  strip: RefObject<HTMLElement | null>,
  measure: RefObject<HTMLElement | null>,
  key: string,
  active: number,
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
    // Below 1024px a plans menu stands for the tabs and no level applies,
    // as the head script draws it there.
    const band = barBandOf(width);
    if (band === null) {
      if (shownCrowd() !== 0) setCrowd(0);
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
    const moreEl = list.querySelector<HTMLElement>("[data-measure-more]");
    const more = whole(moreEl?.getBoundingClientRect().width ?? 0);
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
    // The strip's room at every level, the bar drawn at each in turn
    // within this layout pass: nothing paints.
    const was = shownCrowd();
    const rooms: number[] = [];
    for (let l = 0; l <= BAR_LEVELS; l++) {
      setCrowd(l);
      rooms.push(parent.clientWidth);
    }
    // The level from the schedules alone, whichever is open, so opening one
    // moves nothing else in the bar; then as many tabs as fit beside the
    // open one. While the problem count's slot holds the width the frame
    // snapshot kept for a count still coming, its room doesn't answer the
    // level, so the snapshot's level stands, with the tabs that fit at it;
    // it's decided again once the count is in (`data-fill`).
    const held =
      document.documentElement.getAttribute("data-boot-problems") === "w" &&
      bar?.querySelector("[data-problems-slot][data-fill=loading]") != null;
    const decided = decideBar({ rooms, widths, more });
    const level = held ? (was as BarCrowd) : decided.level;
    const least = held
      ? decideBar({ rooms: [rooms[level] ?? 0], widths, more }).shown
      : decided.shown;
    setCrowd(level);
    const shown = Math.max(
      least,
      shownFor({ room: rooms[level] ?? 0, widths, more, active }),
    );
    const at = crowdThresholds(
      width,
      rooms,
      stripSlots(widths, least).need(more),
    );
    const kept = readFrame().bar?.[band];
    if (!held && (!kept || kept.some((n, i) => n !== at[i])))
      rememberFrame({ bar: { ...readFrame().bar, [band]: at } });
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
  }, [key, active, paused, tick]);
  return layout;
}
