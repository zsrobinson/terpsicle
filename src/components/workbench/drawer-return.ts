import type { DrawerSnap } from "~/core/schema";
import type { PageMove } from "~/lib/view-transition";

// Back puts a phone's drawer back. Opening something moves it (a class
// tapped on the week raises a resting drawer; a course opened from a full one
// lowers it, so the week shows), and Back undoes that move with the rest, as
// long as nobody has moved the drawer themselves meanwhile. A list may
// keep its own height independently of what was opened from it.

export interface DrawerReturn {
  /**
   * Going on from history entry `index` is about to move the drawer, which
   * is at `snap`. Preserve a list's height independently of the details
   * when a drag there shouldn't change the place someone returns to.
   */
  leaving: (
    index: number,
    snap: DrawerSnap,
    options?: { preserve: boolean },
  ) => void;
  /** Back at entry `index`: where the drawer was there, if it was moved since. */
  back: (index: number) => DrawerSnap | null;
  /** What `back` would say, without taking it. */
  at: (index: number) => DrawerSnap | null;
  /** A person moved the drawer. Keep only independent list heights. */
  forget: () => void;
}

export function createDrawerReturn(): DrawerReturn {
  /** Where the drawer was at each entry it was moved from, oldest first. */
  let left: readonly { index: number; snap: DrawerSnap; preserve: boolean }[] =
    [];
  // Two entries back at once undoes both moves: the earlier one's place.
  const at = (index: number) =>
    left.find((was) => was.index >= index)?.snap ?? null;
  return {
    at,
    leaving(index, snap, { preserve } = { preserve: false }) {
      // Entries past this one are gone from the history once it's left.
      left = [
        ...left.filter((was) => was.index < index),
        { index, snap, preserve },
      ];
    },
    back(index) {
      const to = at(index);
      left = left.filter((was) => was.index < index);
      return to;
    },
    forget() {
      left = left.filter((was) => was.preserve);
    },
  };
}

/**
 * Whether a push or a Back moves the drawer, and so slides nothing in it
 * (`holdTransitions`, ~/lib/view-transition): two things moving at once was
 * a pile-up. `lowers`: a view read on the canvas, which brings a full drawer
 * down to half.
 */
export function movesDrawer(
  { type, from, to }: PageMove,
  snap: DrawerSnap,
  returns: DrawerReturn,
  lowers: (pathname: string) => boolean = () => false,
): boolean {
  if (type === "push")
    return snap === "peek" || (snap === "full" && lowers(to.pathname));
  if (to.index >= from.index) return false;
  const back = returns.at(to.index);
  return back !== null && back !== snap;
}
