import { type RefCallback, useLayoutEffect, useState } from "react";

// The Courses tab's seat lines lay out one way (docs/RULES.md, R-E): the
// meter beside its words in every row, or over them in every row, never
// one row's meter on a line of its own beside whole ones (review round 20:
// at the 320px sidebar CMSC351's "Seats 150 · Open 0 · Waitlist unknown"
// pushed its meter onto its own line, a 114px row beside 104s, while
// CMSC330's "Seats 30" kept them together).

/** One row's seat line: its meter's width, the gap, its words' on one line, and the room it has. */
export interface SeatLine {
  meter: number;
  gap: number;
  words: number;
  room: number;
}

/**
 * Whether every row puts its meter over its words: when any one line
 * wouldn't fit whole beside its meter. Within a pixel counts as not
 * fitting (sub-pixel widths wrap one on its own: `wrapsTogether`).
 */
export function seatsStack(lines: readonly SeatLine[]): boolean {
  return lines.some(
    (l) => l.room > 0 && l.meter + l.gap + l.words > l.room - 1,
  );
}

/**
 * A seat line's parts, its words measured on one line, as a copy in
 * `outside` (out of the watched list, so measuring never sets it off).
 */
function measure(line: HTMLElement, outside: HTMLElement): SeatLine {
  const [meter, words] = [...line.children] as HTMLElement[];
  let width = 0;
  if (words) {
    const copy = words.cloneNode(true) as HTMLElement;
    copy.style.cssText =
      "position:absolute;visibility:hidden;white-space:nowrap;width:max-content;max-width:none";
    outside.append(copy);
    width = copy.getBoundingClientRect().width;
    copy.remove();
  }
  return {
    meter: meter && words ? meter.getBoundingClientRect().width : 0,
    gap: Number.parseFloat(getComputedStyle(line).columnGap) || 0,
    words: width,
    room: line.clientWidth,
  };
}

/**
 * Sets `data-seats` ("stacked" or "inline") on the list it's given, for
 * its rows' `[data-seat-line]`s, measured again as the list resizes, its
 * rows change or the web font comes in.
 */
export function useSeatsLayout(): RefCallback<HTMLElement> {
  const [box, setBox] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!box) return;
    const decide = () => {
      const lines = [
        ...box.querySelectorAll<HTMLElement>("[data-seat-line]"),
      ].map((line) => measure(line, box.parentElement ?? document.body));
      box.setAttribute("data-seats", seatsStack(lines) ? "stacked" : "inline");
    };
    decide();
    const watch =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(decide);
    watch?.observe(box);
    // Words changing (seats coming in) without the list resizing.
    const changes =
      typeof MutationObserver === "undefined"
        ? null
        : new MutationObserver(decide);
    changes?.observe(box, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    fonts?.addEventListener("loadingdone", decide);
    return () => {
      watch?.disconnect();
      changes?.disconnect();
      fonts?.removeEventListener("loadingdone", decide);
    };
  }, [box]);
  return setBox;
}
