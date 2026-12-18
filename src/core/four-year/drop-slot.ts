// Where a dragged course lands in a semester's list, and how the other rows
// make room for it. The list is a grid of equal slots (one column in a
// semester, two in Before UMD), so both are arithmetic on the slots: the
// rows' moving boxes are never measured while they move.

/** A list's slots: how many to a line, and the step from one to the next. */
export type SlotGrid = {
  readonly columns: number;
  readonly stepX: number;
  readonly stepY: number;
};

/**
 * The slot under a point (from the list's top left corner), among `count`
 * rows besides the one dragged: past the last row is the end of the list.
 */
export function slotAt(
  { x, y }: { readonly x: number; readonly y: number },
  grid: SlotGrid,
  count: number,
): number {
  const line = Math.max(0, Math.floor(y / grid.stepY));
  const column = Math.min(
    grid.columns - 1,
    Math.max(0, Math.floor(x / grid.stepX)),
  );
  return Math.min(count, line * grid.columns + column);
}

/** How far a row moves to go from one slot to another. */
export function slotShift(
  from: number,
  to: number,
  { columns, stepX, stepY }: SlotGrid,
): { readonly x: number; readonly y: number } {
  return {
    x: ((to % columns) - (from % columns)) * stepX,
    y: (Math.floor(to / columns) - Math.floor(from / columns)) * stepY,
  };
}

/**
 * The slot each row shows in while a drop would land at `at`: the rows from
 * there on move one over, and when the dragged row is one of them (`source`)
 * it takes the open slot itself. `at` counts the rows without it.
 */
export function slotWhileDragging(
  index: number,
  at: number,
  source: number | null,
): number {
  if (index === source) return at;
  const rank = source !== null && index > source ? index - 1 : index;
  return rank >= at ? rank + 1 : rank;
}
