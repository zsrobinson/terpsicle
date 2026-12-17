import { type RefObject, useLayoutEffect, useReducer, useState } from "react";
import { comeOrder, settle } from "~/lib/bar-folds";
import {
  BAR_PARTS,
  barPageHere,
  crowdFolds,
  rememberBands,
  setCrowd,
  setTermFold,
  shownTermFold,
} from "~/lib/boot-hints";

// The scheduler's bar is a pure function of the window's width and the
// schedules (the owner, review round 15). Every bar folds by its own room,
// never a fixed breakpoint (round 16): each part that folds is a token of
// `data-bar-crowd` on <html> ("1 3 4"), which the CSS reads as
// `[:root[data-bar-crowd~='3']_&]`: the scheduler's credits (1), the Early
// access chip and the problem count's words (2), the product tabs for the
// product menu (3), Feedback's word (4), a signed-out "Sign in"'s word
// below 1024px only (6) and the wordmark's (7); 5 is Plan's. The term folds
// beside them (`data-bar-term`): "Spring 2027 Next", "Spring ’27 Next",
// "Spring ’27". A tablet's scheduler folds in its plans control's order
// (./plans-menu), every other bar as this one (~/components/app-bar).
//
// From 1024px the parts, the term's two steps and the schedule tabs come
// back in one order as the room grows, the cheapest first
// (~/lib/bar-folds, `comeOrder`), and as many show as leave 8px to spare
// (review round 20): nothing folded would fit, and a wider window never
// shows less. A tab is its whole name or is behind the overflow control,
// which holds the room of the widest it can say, so opening another
// schedule moves nothing (R-A); the parts and the tabs are decided as
// though the widest of those were open.
//
// How: the strip's room with each set of parts folded is measured by
// drawing the bar so within one layout pass (nothing paints), and each
// schedule's tab by an unseen copy of every tab (./plan-tabs). The order
// and the window widths each thing shows from are decided again when the
// schedules, the fonts or the bar's other parts change; as the window
// alone changes, they stand, and the widths are kept in the frame snapshot
// per page (~/lib/boot-hints), so the next first paint draws them.

/** The strip's gap between its tabs and controls (docs/RULES.md, L6). */
export const TAB_GAP = 4;

/** The open schedule's …, and New schedule: the bar's 28px. */
const ICON = 28;
/** Less than this short of a fit still fits: measuring's noise. */
const FIT_GIVE = 0.1;

export type BarCrowd = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

/**
 * What the strip needs to show the first `k` schedules' tabs, each its own
 * name's width (review round 17: a place held at the widest name left a
 * 234px pill around 71px of name), then New schedule and, where some are
 * behind it, the overflow control (`over` wide), last: it names the open
 * schedule where that's behind it and holds the open schedule's actions
 * too, so a switch changes only the strip's last control and moves nothing
 * before it (the owner, review rounds 15 and 16). Where every tab shows,
 * the open schedule's … sits after them instead (review round 20: one
 * after the tabs while the open schedule was behind the overflow sat
 * beside another schedule's name).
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
      // The tabs, then the … or the overflow control, and New schedule.
      const items = shown + 2;
      return tabs + ICON + (behind ? over : ICON) + TAB_GAP * (items - 1);
    },
  };
}

/** The overflow control's width with `shown` tabs: a number, or by count. */
export type OverWidth = number | ((shown: number) => number);

const overAt = (more: OverWidth, shown: number) =>
  typeof more === "number" ? more : more(shown);

/** Whole pixels up, as every control in the bar is drawn (L6). */
const whole = (n: number) => Math.ceil(n - 0.01);

/** The bar's folds: its parts' tokens and the term's fold. */
type Folds = { parts: number[]; term: number };

/**
 * What the strip's bar folds and how many tabs show with `shown` (the ids
 * of `comeOrder`, ~/lib/bar-folds) whole: "p3" a part, "tag" and "long"
 * the term's steps, "s2" the second schedule's tab.
 */
export function foldsOf(shown: readonly string[]): Folds & { tabs: number } {
  const parts = Array.from({ length: BAR_PARTS }, (_, i) => i + 1).filter(
    (part) => !shown.includes(`p${part}`),
  );
  const term = !shown.includes("tag") ? 2 : !shown.includes("long") ? 1 : 0;
  const tabs = shown.filter((id) => id.startsWith("s")).length;
  return { parts, term, tabs };
}

/**
 * Everything that comes back as the scheduler's bar grows: its parts, the
 * term's tag and then its long form, and the `n` schedules' tabs in order.
 * Among equally costly ones, a tab first, then the term, then the parts
 * from the last to fold in the bar's old order (the wordmark) to the first
 * (the credits).
 */
export function stripComers(n: number) {
  return [
    ...Array.from({ length: n }, (_, i) => ({
      id: `s${i + 1}`,
      rank: i,
      ...(i > 0 ? { after: `s${i}` } : {}),
    })),
    { id: "tag", rank: 100 },
    { id: "long", rank: 101, after: "tag" },
    ...Array.from({ length: BAR_PARTS }, (_, i) => ({
      id: `p${BAR_PARTS - i}`,
      rank: 200 + i,
    })),
  ];
}

/**
 * The bar's order and the widths each thing shows from (`decideStrip`),
 * where the strip's room with each set of folds is `room(folds)` at
 * `width`, the tabs are `widths` wide and the overflow control `more`: as
 * many of the order as leave 8px to spare (~/lib/bar-folds).
 */
export function decideStrip(input: {
  width: number;
  room: (folds: Folds) => number;
  widths: readonly number[];
  more: OverWidth;
}): {
  order: string[];
  from: number[];
  idle: string[];
} {
  const { width, room, widths, more } = input;
  const short = (shown: readonly string[]) => {
    const { tabs, ...folds } = foldsOf(shown);
    return stripSlots(widths, tabs).need(overAt(more, tabs)) - room(folds);
  };
  const {
    order,
    short: shorts,
    idle,
  } = comeOrder(stripComers(widths.length), short);
  return { order, from: settle(width, shorts).from, idle };
}

/**
 * The thresholds the frame snapshot keeps for the bar (~/lib/boot-hints):
 * for each part, then each of the term's folds, the window width below
 * which it folds; 0 where it never does.
 */
export function stripThresholds(
  order: readonly string[],
  from: readonly number[],
  idle: readonly string[] = [],
): number[] {
  const at = (id: string) => {
    // Not this bar's here: it never folds (a narrower band's floor would
    // fold "Sign in"'s word for it, review round 20).
    if (idle.includes(id)) return 0;
    const i = order.indexOf(id);
    return i < 0 ? Number.POSITIVE_INFINITY : (from[i] ?? 0);
  };
  return [
    ...Array.from({ length: BAR_PARTS }, (_, i) => at(`p${i + 1}`)),
    at("long"),
    at("tag"),
  ].map((n) => (Number.isFinite(n) ? n : 4096));
}

/**
 * The strip's room in the bar: the bar's width less the whole width of
 * everything else in it, the strip's place at none. Negative where the
 * rest doesn't fit: the place's own width stops at 0 there, which read a
 * part that overflowed the bar as costing only the room it took from the
 * strip, so the same bar decided other folds at 1024px than at 1440 (review
 * round 20: the demo's product tabs from 1299px, decided at 1024, and from
 * 1706px, decided at 1440).
 */
export function stripRoom(place: HTMLElement, bar: Element | null): number {
  if (!(bar instanceof HTMLElement)) return place.clientWidth;
  // A size container's own content gives it no width of its own: measured
  // as any other box for this (~/components/app-bar, `barOverflow`).
  const containers = [
    ...bar.querySelectorAll<HTMLElement>("[class*='@container']"),
  ];
  const own = { flex: place.style.flex, width: place.style.width };
  const was = bar.style.width;
  place.style.flex = "0 0 0px";
  place.style.width = "0px";
  for (const el of containers) el.style.containerType = "normal";
  const room = bar.getBoundingClientRect().width;
  bar.style.width = "max-content";
  const need = bar.getBoundingClientRect().width;
  bar.style.width = was;
  for (const el of containers) el.style.containerType = "";
  place.style.flex = own.flex;
  place.style.width = own.width;
  return room - need;
}

/**
 * The strip's layout for the Schedules nav `strip`: how many tabs show and
 * the width of each slot, and the bar's folds, decided before the paint.
 * `measure` is the unseen list of every schedule's tab and the overflow
 * control's forms, in order (./plan-tabs); `key` changes with whatever
 * they say (the names, the main schedule). Not while `paused` (a name
 * being edited, or the schedules not read yet). How many show is the same
 * whichever is open (R-A).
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
  // The last decision: the order, where each shows from, and the strip's
  // room with each set of folds at the width it was measured at, to tell
  // the window's change (the order stands) from the bar's own.
  const [decided] = useState<{
    current: {
      key: string;
      width: number;
      rooms: Map<string, number>;
      order: string[];
      from: number[];
      idle: string[];
    } | null;
  }>(() => ({ current: null }));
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
    // Below 1024px a plans menu stands for the tabs and decides the folds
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
    const was: Folds = { parts: crowdFolds(), term: shownTermFold() };
    const show = (folds: Folds) => {
      setCrowd(folds.parts);
      setTermFold(folds.term);
    };
    const stateKey = (folds: Folds) => `${folds.parts.join(" ")}|${folds.term}`;
    // While the problem count's slot holds the width the frame snapshot
    // kept for a count still coming, its room doesn't answer the folds, so
    // the snapshot's stand, with the tabs that fit at them; it's decided
    // again once the count is in (`data-fill`). And while the page's face
    // is still coming: the bar is measured in it (the owner, review round
    // 15), and folds decided in the fallback face moved it as the face came.
    const held =
      document.fonts?.status === "loading" ||
      (document.documentElement.getAttribute("data-boot-problems") === "w" &&
        bar?.querySelector("[data-problems-slot][data-fill=loading]") != null);
    let shown: number;
    if (held) {
      show(was);
      const room = parent.clientWidth;
      shown = 0;
      for (let k = widths.length; k >= 0; k--)
        if (stripSlots(widths, k).need(more(k)) <= room + FIT_GIVE) {
          shown = k;
          break;
        }
    } else {
      const inputs = `${key}\n${widths.join()}\n${pills.join()}\n${plus},${moreWidth}`;
      // The decision stands as the window alone changes: the strip's room
      // with the folds on <html> now is what it was at the width it was
      // decided at, plus the window's change. Anything else (a part's
      // words, the count's room) decides it again.
      const last = decided.current;
      const stands =
        last !== null &&
        last.key === inputs &&
        (() => {
          const then = last.rooms.get(stateKey(was));
          return (
            then !== undefined &&
            Math.abs(
              then + (width - last.width) - stripRoom(parent, bar ?? null),
            ) < 0.5
          );
        })();
      if (!stands) {
        const rooms = new Map<string, number>();
        const room = (folds: Folds) => {
          const k = stateKey(folds);
          const hit = rooms.get(k);
          if (hit !== undefined) return hit;
          show(folds);
          const value = stripRoom(parent, bar ?? null);
          rooms.set(k, value);
          return value;
        };
        const { order, from, idle } = decideStrip({
          width,
          room,
          widths,
          more,
        });
        decided.current = { key: inputs, width, rooms, order, from, idle };
        rememberBands(barPageHere(), width, stripThresholds(order, from, idle));
      }
      const now = decided.current;
      if (!now) return;
      // What shows from here, and what isn't this bar's here (never folded,
      // as the head script draws it).
      const on = now.order.filter(
        (id, i) => width >= (now.from[i] ?? 0) || now.idle.includes(id),
      );
      const folds = foldsOf(on);
      show(folds);
      shown = folds.tabs;
    }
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
