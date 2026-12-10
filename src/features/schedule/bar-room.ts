import { type RefObject, useLayoutEffect, useReducer } from "react";
import {
  BAR_CROWD_ATTR,
  barBandOf,
  readFrame,
  rememberFrame,
} from "~/lib/boot-hints";

// The scheduler's bar gives its schedule tabs the room first (the owner,
// review round 7: "a wider window must never show fewer tabs"). What grows
// as the window widens gives way, in turn, before any tab is cut or goes
// behind "N more": from 1680px the Early access chip and the credits
// (level 1), from 1360px the product tabs' names (level 2), and from
// 1100px the product marks themselves, for the product menu narrower bars
// have (level 3). The level is `data-bar-crowd` on <html>, which the CSS
// reads (./top-bar, ~/components/app-bar, ~/components/product-tabs), so
// every bar draws the same while it's set and nothing moves between
// products.
//
// It's decided from widths that don't depend on it: the room the strip
// would have with everything collapsed (what's shown now, added back) and
// every schedule's whole tab, measured or, for one behind "N more", set in
// its font. So collapsing never brings itself back. It changes only while
// the pointer is off the bar (docs/RULES.md, R-A), and the window widths it
// changes at are kept in the frame snapshot (~/lib/boot-hints), so the
// next first paint draws the level it settles on.

/** Where the marks, the names, and the chip and the credits show (CSS's). */
const MARKS_FROM = 1100;
const NAMES_FROM = 1360;
const EXTRAS_FROM = 1680;
/** The bar's gap between parts (docs/RULES.md, L6). */
const PART_GAP = 8;
/** The tabs' gap, and the room a tab's padding takes beside its name. */
const TAB_GAP = 4;
const TAB_PAD = 20;
/** Widths before they've been seen to measure (the wordmark and marks; the product menu; the chip). */
const MARKS_FALLBACK = 293;
const MENU_FALLBACK = 231;
const CHIP_FALLBACK = 71;
const CREDITS_WIDTH = 96;

export type BarCrowd = 0 | 1 | 2 | 3;

/**
 * The level for `room` (the strip's room with everything collapsed) and
 * `need` (every tab whole, their gaps and +), given what each level gives
 * back at this width: `grows[0]` the chip and the credits, `[1]` the
 * names, `[2]` the marks over the product menu. The least level the tabs
 * fit at; past every one, the last that gives anything. `now` is the
 * level shown, for a pixel's hysteresis on the way back.
 */
export function barCrowd(input: {
  room: number;
  need: number;
  grows: readonly [number, number, number];
  now: BarCrowd;
}): BarCrowd {
  const { room, need, grows, now } = input;
  for (let level = 0; level <= 3; level++) {
    // Collapsed: every stage up to `level`; shown: the rest.
    const shown = grows.slice(level).reduce((sum, g) => sum + g, 0);
    if (room - shown >= need + (level < now ? 1 : 0)) return level as BarCrowd;
  }
  for (let level = 3; level > 0; level--)
    if ((grows[level - 1] ?? 0) > 0) return level as BarCrowd;
  return 0;
}

let chipWidth = CHIP_FALLBACK;
let marksWidth = MARKS_FALLBACK;
let menuWidth = MENU_FALLBACK;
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
function shownCrowd(): BarCrowd {
  const value = Number(
    document.documentElement.getAttribute(BAR_CROWD_ATTR) ?? 0,
  );
  return value === 1 || value === 2 || value === 3 ? value : 0;
}

function setCrowd(level: BarCrowd) {
  const root = document.documentElement;
  if (level === 0) root.removeAttribute(BAR_CROWD_ATTR);
  else root.setAttribute(BAR_CROWD_ATTR, String(level));
}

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
    if (!nav || !parent || !bar || paused) return;
    const width = window.innerWidth;

    // What's shown now of what grows, to add back.
    let shown = 0;
    let nameWidth = 0;
    let namesShown = 0;
    for (const tab of bar.querySelectorAll<HTMLElement>("[data-tab-name]")) {
      const inner = tab.firstElementChild;
      nameWidth += inner ? inner.getBoundingClientRect().width : 0;
      if (getComputedStyle(tab).position !== "absolute")
        namesShown += tab.getBoundingClientRect().width;
    }
    shown += namesShown;
    const chip = bar.querySelector<HTMLElement>("[data-testid=early-access]");
    const chipBox = chip?.getBoundingClientRect().width ?? 0;
    if (chipBox > 0) {
      chipWidth = chipBox;
      shown += chipBox + PART_GAP;
    }
    const credits = bar.querySelector<HTMLElement>("[data-credits-slot]");
    if ((credits?.getBoundingClientRect().width ?? 0) > 0)
      shown += CREDITS_WIDTH + PART_GAP;
    // The wordmark and marks, or the product menu in their place.
    const marks =
      bar
        .querySelector<HTMLElement>("[data-frame-region=start]")
        ?.getBoundingClientRect().width ?? 0;
    const menu =
      bar.querySelector<HTMLElement>("[data-bar-menu]")?.getBoundingClientRect()
        .width ?? 0;
    if (marks > 0) {
      marksWidth = marks - namesShown - (chipBox > 0 ? chipBox + PART_GAP : 0);
      shown += marksWidth - menuWidth;
    }
    if (menu > 0) menuWidth = menu;

    // Every schedule's whole tab: the drawn ones measured, the rest set in
    // the drawn ones' type.
    const tabs = [...nav.querySelectorAll<HTMLElement>("li[data-plan-id]")];
    const drawn = tabs.map((li) => {
      const name = li.querySelector<HTMLElement>(".truncate");
      return {
        text: name?.textContent ?? "",
        whole:
          li.getBoundingClientRect().width +
          (name ? name.scrollWidth - name.clientWidth : 0),
      };
    });
    const sample = tabs[0]?.querySelector(".truncate");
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
    need += plus + TAB_GAP * names.length;

    const room = parent.clientWidth + shown;
    const now = shownCrowd();
    const grows: [number, number, number] = [
      width >= EXTRAS_FROM ? chipWidth + CREDITS_WIDTH + 2 * PART_GAP : 0,
      width >= NAMES_FROM ? nameWidth : 0,
      width >= MARKS_FROM ? Math.max(0, marksWidth - menuWidth) : 0,
    ];
    const level = barCrowd({ room, need, grows, now });

    // The window widths this band changes level at, for the next first
    // paint: the strip's room grows with the window, one for one.
    const band = barBandOf(width);
    if (band) {
      const fixed = width - room + need;
      const at: [number, number, number] = [
        Math.ceil(fixed + grows[0] + grows[1] + grows[2]),
        Math.ceil(fixed + grows[1] + grows[2]),
        Math.ceil(fixed + grows[2]),
      ];
      const kept = readFrame().bar?.[band];
      if (!kept || kept.some((n, i) => n !== at[i]))
        rememberFrame({ bar: { ...readFrame().bar, [band]: at } });
    }

    if (level === now) return;
    // Never under the pointer (R-A): once it leaves the bar.
    if (bar.matches(":hover")) {
      bar.addEventListener("pointerleave", again, { once: true });
      return () => bar.removeEventListener("pointerleave", again);
    }
    setCrowd(level);
  });
  return tick;
}
