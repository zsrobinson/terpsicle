// A windowed list whose rows have their own heights (Search's results, whose
// titles wrap whole rather than being cut: docs/RULES.md, R-E): where each
// row starts, and which rows are in view. Pure, so the list's arithmetic is
// tested without a browser.

/**
 * Each row's top, `gap` apart, then the list's whole height: `heights.length
 * + 1` numbers, the last the end of the last row's gap.
 */
export function rowTops(heights: readonly number[], gap: number): number[] {
  const tops = new Array<number>(heights.length + 1);
  let y = 0;
  for (let i = 0; i < heights.length; i++) {
    tops[i] = y;
    y += (heights[i] ?? 0) + gap;
  }
  tops[heights.length] = y;
  return tops;
}

/**
 * The rows to draw for a view from `top`, `height` tall: the first row
 * reaching into it to the last starting in it, `overscan` more each side.
 * As [first, end): `end` is one past the last.
 */
export function rowsInView(
  tops: readonly number[],
  top: number,
  height: number,
  overscan: number,
): [number, number] {
  const count = tops.length - 1;
  if (count <= 0) return [0, 0];
  // The last row starting at or above the view's top.
  let lo = 0;
  let hi = count - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((tops[mid] ?? 0) <= top) lo = mid;
    else hi = mid - 1;
  }
  const first = lo;
  let end = first;
  while (end < count && (tops[end] ?? 0) < top + height) end++;
  return [Math.max(0, first - overscan), Math.min(count, end + overscan)];
}
