// Arrow keys in a gliding list (~/ui/glide): roving focus from item to
// item, the way the pointer moves the fill. A list runs down or across, and
// either pair of arrows steps through it, so a person never has to know
// which; Home and End go to its ends. It stops at the ends rather than
// wrapping, as the pointer does.

/** Where a key sends focus in a list. */
export type GlideMove = "next" | "previous" | "first" | "last";

const MOVES: Readonly<Record<string, GlideMove>> = {
  ArrowDown: "next",
  ArrowRight: "next",
  ArrowUp: "previous",
  ArrowLeft: "previous",
  Home: "first",
  End: "last",
};

/** The move a key makes in a list, or null for a key that isn't one. */
export function glideMove(key: string): GlideMove | null {
  return MOVES[key] ?? null;
}

/**
 * The index focus goes to from `index` in a list of `count` items: clamped
 * at the ends, -1 for an empty list.
 */
export function glideStep(
  index: number,
  count: number,
  move: GlideMove,
): number {
  if (count <= 0) return -1;
  const last = count - 1;
  switch (move) {
    case "first":
      return 0;
    case "last":
      return last;
    case "next":
      return Math.min(Math.max(index + 1, 0), last);
    case "previous":
      return Math.max(Math.min(index - 1, last), 0);
  }
}
