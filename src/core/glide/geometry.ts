// Which item a gliding hover fill (~/ui/glide) sits under, by geometry rather
// than by the element under the pointer: the gap between two rows belongs to
// the nearer row, so the fill doesn't blink out as the pointer crosses it.

/** A box, as `getBoundingClientRect()` gives it. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type Axis = "x" | "y";

const start = (box: Box, axis: Axis) => (axis === "y" ? box.top : box.left);
const end = (box: Box, axis: Axis) => (axis === "y" ? box.bottom : box.right);

/**
 * The axis a group's items run along: across when they share a row, down
 * otherwise. One item, or none, runs down.
 */
export function glideAxis(items: readonly Box[]): Axis {
  if (items.length < 2) return "y";
  const first = items[0];
  let spanX = 0;
  let spanY = 0;
  for (const box of items) {
    spanX = Math.max(spanX, Math.abs(box.left - (first?.left ?? 0)));
    spanY = Math.max(spanY, Math.abs(box.top - (first?.top ?? 0)));
  }
  return spanX > spanY ? "x" : "y";
}

/**
 * The index of the item the fill goes under for a pointer at `point`, or -1
 * for none. Along the group's axis:
 *
 * - inside an item, that item;
 * - in the gap between two items, the nearer one (the gap splits at its
 *   middle), unless something that isn't an item (a group's label, a
 *   separator: `blockers`) sits in that gap, which makes it nobody's;
 * - over a blocker, before the first item or after the last, none.
 *
 * Items are in the order they're drawn. Across the axis the pointer is
 * inside the group already (it moved over it), so that side never decides.
 */
export function glideIndex(
  point: { x: number; y: number },
  items: readonly Box[],
  blockers: readonly Box[] = [],
  axis: Axis = glideAxis(items),
): number {
  const p = axis === "y" ? point.y : point.x;
  const inside = (box: Box) => p >= start(box, axis) && p < end(box, axis);
  if (blockers.some(inside)) return -1;

  const order = items
    .map((box, index) => ({ box, index }))
    .sort((a, b) => start(a.box, axis) - start(b.box, axis));
  for (let i = 0; i < order.length; i++) {
    const here = order[i];
    if (!here) continue;
    if (inside(here.box)) return here.index;
    const next = order[i + 1];
    if (!next) break;
    const gapStart = end(here.box, axis);
    const gapEnd = start(next.box, axis);
    if (p < gapStart || p >= gapEnd) continue;
    const blocked = blockers.some(
      (b) => end(b, axis) > gapStart && start(b, axis) < gapEnd,
    );
    if (blocked) return -1;
    return p < (gapStart + gapEnd) / 2 ? here.index : next.index;
  }
  return -1;
}
