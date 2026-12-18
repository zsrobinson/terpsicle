// Neighbours wrap together or none do (docs/RULES.md §12): a set of lines
// laid out the same way (a section's meetings) either all fit on one line
// each, or all take their narrow layout, never one wrapped beside whole ones.

/** One line's parts, in px, and the gap between two of them. */
export interface LineParts {
  widths: readonly number[];
  gap: number;
}

/** The px a line needs to sit whole: its parts and the gaps between them. */
export function lineNeed({ widths, gap }: LineParts): number {
  return widths.reduce((sum, w) => sum + w, 0) + gap * (widths.length - 1);
}

/**
 * Whether every line takes its narrow layout: when any one of them doesn't
 * fit whole in `width`. A line within a pixel of the edge counts as not
 * fitting: sub-pixel text widths and rounding can wrap it on its own while
 * its neighbours stay whole (CI, review round 7), so ties go to the narrow
 * layout, which never wraps further.
 */
export function wrapsTogether(
  lines: readonly LineParts[],
  width: number,
): boolean {
  return lines.some((line) => lineNeed(line) > width - 1);
}

/** The parts of every line in `box`, measured as they'd sit side by side. */
export function measureLines(box: HTMLElement): LineParts[] {
  return [...box.querySelectorAll<HTMLElement>("[data-line]")].map((line) => ({
    widths: [...line.querySelectorAll<HTMLElement>("[data-part]")].map(
      (part) => part.getBoundingClientRect().width,
    ),
    gap: Number.parseFloat(getComputedStyle(line).columnGap) || 0,
  }));
}

/**
 * Whether a list's rows take their narrow layout: when any row's lines
 * wouldn't all fit whole in that row's width, every row does (RULES §12, decided
 * for the list, not row by row). A row with no width (a closed group's)
 * has nothing to say.
 */
export function meetingsWrap(boxes: Iterable<HTMLElement>): boolean {
  for (const box of boxes) {
    // Its content's width: what the lines actually have.
    const style = getComputedStyle(box);
    const width =
      box.clientWidth -
      (Number.parseFloat(style.paddingLeft) || 0) -
      (Number.parseFloat(style.paddingRight) || 0);
    if (width > 0 && wrapsTogether(measureLines(box), width)) return true;
  }
  return false;
}

/**
 * Whether every instructor's header puts their rating and GPA under their
 * name: when any one's name and facts don't fit side by side in the room
 * its header leaves them (RULES §12: "Ting Jiang ★3.1 (36)" whole beside
 * "Clyde Kruskal" with its rating gone; review round 9). The parts never
 * wrap or shrink, so they measure the same in either layout.
 */
export function instructorsWrap(titles: Iterable<HTMLElement>): boolean {
  for (const title of titles) {
    // The header's toggle: the title starts after its chevron and ends with it.
    const room = title.closest("button") ?? title.parentElement;
    if (!room) continue;
    const width =
      room.getBoundingClientRect().right - title.getBoundingClientRect().left;
    const parts = [
      ...title.querySelectorAll<HTMLElement>(":scope > [data-part]"),
    ];
    const line = {
      widths: parts.map((p) => p.getBoundingClientRect().width),
      gap: Number.parseFloat(getComputedStyle(title).columnGap) || 0,
    };
    if (width > 0 && wrapsTogether([line], width)) return true;
  }
  return false;
}

/**
 * Whether the facts card lays its three facts out as rows: when any of
 * their words (a label, a value, its sub) wouldn't fit its third of the
 * card on one line. Each is measured at its own width on one line, as a
 * copy outside the list (so watching the list for new words never sees
 * it), so it measures the same in either layout.
 */
export function factsStack(
  list: HTMLElement,
  words: readonly HTMLElement[],
): boolean {
  // A fact's column: its third of the card, inside its 12px each side.
  const column = list.clientWidth / 3 - 24;
  if (column <= 0) return false;
  return words.some((el) => {
    const copy = el.cloneNode(true) as HTMLElement;
    copy.style.cssText =
      "position:absolute;visibility:hidden;white-space:nowrap;width:max-content;max-width:none";
    copy.removeAttribute("data-fact-words");
    (list.parentElement ?? list).append(copy);
    const width = copy.getBoundingClientRect().width;
    copy.remove();
    return wrapsTogether([{ widths: [width], gap: 0 }], column);
  });
}
