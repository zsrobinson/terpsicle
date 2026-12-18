// Where a gliding hover fill (~/ui/glide) starts its slide, and how far a
// pointer can be off an item and still be on it.

/** A box in its group: its corner and its size. */
export interface GlideBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * A list's gaps, in px: how far off its item a pointer still holds the fill,
 * and the most a slide starts off it, past the item's own size.
 */
export const GLIDE_GAP = 8;

const within = (value: number, most: number) =>
  Math.max(-most, Math.min(most, value));

/**
 * Where a slide to `to` starts, for a fill drawn at `now`: where it is, or
 * no more than one item away from `to`, so a pointer crossing ten rows in a
 * frame isn't chased down all ten.
 */
export function glideFrom(now: GlideBox, to: GlideBox): GlideBox {
  return {
    ...now,
    x: to.x + within(now.x - to.x, to.width + GLIDE_GAP),
    y: to.y + within(now.y - to.y, to.height + GLIDE_GAP),
  };
}

/** Whether (x, y) is in `box`, or no more than `by` px outside it. */
export function nearBox(
  x: number,
  y: number,
  box: { left: number; top: number; right: number; bottom: number },
  by: number,
): boolean {
  return (
    x >= box.left - by &&
    x <= box.right + by &&
    y >= box.top - by &&
    y <= box.bottom + by
  );
}
