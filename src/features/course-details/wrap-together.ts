// Neighbours wrap together or none do (docs/RULES.md, R-E): a set of lines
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
 * fit whole in `width`. Half a pixel of slack for sub-pixel text widths.
 */
export function wrapsTogether(
  lines: readonly LineParts[],
  width: number,
): boolean {
  return lines.some((line) => lineNeed(line) > width + 0.5);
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
 * wouldn't all fit whole in that row's width, every row does (R-E, decided
 * for the list, not row by row). A row with no width (a closed group's)
 * has nothing to say.
 */
export function meetingsWrap(boxes: Iterable<HTMLElement>): boolean {
  for (const box of boxes) {
    const width = box.clientWidth;
    if (width > 0 && wrapsTogether(measureLines(box), width)) return true;
  }
  return false;
}
