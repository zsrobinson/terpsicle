import { type RefObject, useLayoutEffect, useReducer, useState } from "react";

// How many schedule tabs fit in the scheduler's bar. Everything else in the bar
// has one size per window width (~/components/app-bar), so the strip's room is
// the window's alone. A tab is its whole name or is behind one "N more" picker,
// whose room is the widest it can say, so opening another schedule never
// changes how many tabs show. The widths come from an unseen copy of every tab
// and of the picker's forms (./plan-tabs).

/** The strip's gap between its tabs and controls. */
export const TAB_GAP = 4;
/** The open schedule's ⋯, and New schedule. */
const ICON = 28;

/**
 * How many of the `tabs` (their widths, in order) show in `room` px, beside
 * the ⋯ and New schedule, and the picker `more(k)` wide where only `k` do.
 */
export function tabsThatFit(
  tabs: readonly number[],
  more: (shown: number) => number,
  room: number,
): number {
  for (let k = tabs.length; k > 0; k--) {
    const shown = tabs.slice(0, k).reduce((sum, w) => sum + w + TAB_GAP, 0);
    const behind = k < tabs.length ? more(k) + TAB_GAP : 0;
    // A tenth of a pixel over still fits: measuring's noise.
    if (shown + behind + ICON + TAB_GAP + ICON <= room + 0.1) return k;
  }
  return 0;
}

const widthOf = (el: Element | null) =>
  // Whole pixels up, as every control in the bar is drawn.
  el ? Math.ceil(el.getBoundingClientRect().width - 0.01) : 0;

/**
 * The strip's layout, decided before the paint: how many tabs show and each
 * schedule's tab's width. `measure` is the unseen copy; `key` changes with
 * whatever it says. Not while `paused` (a name being edited, or the
 * schedules not read yet).
 */
export function useStripLayout(
  strip: RefObject<HTMLElement | null>,
  measure: RefObject<HTMLElement | null>,
  key: string,
  paused: boolean,
): { shown: number; widths: number[] } | null {
  const [layout, setLayout] = useState<{
    shown: number;
    widths: number[];
  } | null>(null);
  // The room and the fonts decide it again.
  const [tick, again] = useReducer((n: number) => n + 1, 0);
  useLayoutEffect(() => {
    const el = strip.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(again);
    observer.observe(el);
    document.fonts?.addEventListener("loadingdone", again);
    return () => {
      observer.disconnect();
      document.fonts?.removeEventListener("loadingdone", again);
    };
  }, [strip]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: decided again when the schedules, the room or the fonts change
  useLayoutEffect(() => {
    const list = measure.current;
    const room = strip.current?.clientWidth ?? 0;
    if (!list || paused) return;
    const tabs = [...list.querySelectorAll("[data-measure-tab]")].map(widthOf);
    const pills = [...list.querySelectorAll("[data-measure-pill]")].map(
      widthOf,
    );
    const count = widthOf(list.querySelector("[data-measure-more]"));
    const plus = widthOf(list.querySelector("[data-measure-plus]"));
    // The widest the picker can say with `k` tabs shown: "N more", or any
    // schedule behind it by name, with "+N" for the others.
    const more = (k: number) =>
      Math.max(
        count,
        ...pills
          .slice(k)
          .map((w) => w + (tabs.length - k > 1 ? TAB_GAP + plus : 0)),
      );
    // Nothing laid out (a tablet's width, or a test's DOM): every tab.
    const shown = room > 0 ? tabsThatFit(tabs, more, room) : tabs.length;
    const widths = room > 0 ? tabs : [];
    setLayout((was) =>
      was?.shown === shown && was.widths.join() === widths.join()
        ? was
        : { shown, widths },
    );
  }, [key, paused, tick]);
  return layout;
}
