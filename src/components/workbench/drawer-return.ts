import type { DrawerSnap } from "~/core/schema";
import type { PageMove } from "~/lib/view-transition";

// Back puts a phone's drawer back. Each layer of a workbench (a tool, a
// course opened from it, an option opened from Generate's results) keeps its
// own height, as a maps app's cards each keep their detent: going on from a
// layer records the height it had, and Back to it puts that height back,
// whether or not the drawer was dragged while the layer above was open. A
// drag decides where the layer it's on sits, and nothing more
// (docs/decisions.md, "Back returns each layer at its own height"). Each
// workbench has its own, shared by what opens things and the drawer that
// comes back.

export interface DrawerReturn {
  /** Going on from history entry `index`, whose layer had the drawer at `snap`. */
  leaving: (index: number, snap: DrawerSnap) => void;
  /** Back at entry `index`: the height its layer had, if it was left. */
  back: (index: number) => DrawerSnap | null;
  /** What `back` would say, without taking it. */
  at: (index: number) => DrawerSnap | null;
  /** A new visit: nothing behind it to go back to. */
  reset: () => void;
}

export function createDrawerReturn(): DrawerReturn {
  /** The height at each entry that was left, oldest first. */
  let left: readonly { index: number; snap: DrawerSnap }[] = [];
  // Two entries back at once lands on the earlier layer, at its height.
  const at = (index: number) =>
    left.find((was) => was.index >= index)?.snap ?? null;
  return {
    at,
    leaving(index, snap) {
      // Entries past this one are gone from the history once it's left.
      left = [...left.filter((was) => was.index < index), { index, snap }];
    },
    back(index) {
      const to = at(index);
      left = left.filter((was) => was.index < index);
      return to;
    },
    reset() {
      left = [];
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
