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
 * its neighbours stay whole (CI), so ties go to the narrow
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
export function meetingsWrap(
  boxes: Iterable<HTMLElement>,
  /** Another part every line would carry, in px (its meeting's kind). */
  extra = 0,
): boolean {
  for (const box of boxes) {
    // Before its styles are read: a closed group can hold ninety rows.
    if (box.clientWidth === 0) continue;
    // Its content's width: what the lines actually have.
    const style = getComputedStyle(box);
    const width =
      box.clientWidth -
      (Number.parseFloat(style.paddingLeft) || 0) -
      (Number.parseFloat(style.paddingRight) || 0);
    const lines = measureLines(box).map((line) =>
      extra > 0 ? { ...line, widths: [...line.widths, extra] } : line,
    );
    if (wrapsTogether(lines, width)) return true;
  }
  return false;
}
