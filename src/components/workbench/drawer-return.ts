import type { DrawerSnap } from "~/core/schema";

// Back puts a phone's drawer back. Opening something moves it (a class
// tapped on the week raises a resting drawer; a course opened from a full one
// lowers it, so the week shows), and Back undoes that move with the rest, as
// long as nobody has moved the drawer themselves meanwhile. Each workbench
// has its own, shared by what opens things and the drawer that comes back.

export interface DrawerReturn {
  /**
   * Going on from history entry `index` is about to move the drawer, which
   * is at `snap`.
   */
  leaving: (index: number, snap: DrawerSnap) => void;
  /** Back at entry `index`: where the drawer was there, if it was moved since. */
  back: (index: number) => DrawerSnap | null;
  /** A person moved the drawer: where they put it is where it stays. */
  forget: () => void;
}

export function createDrawerReturn(): DrawerReturn {
  /** Where the drawer was at each entry it was moved from, oldest first. */
  let left: readonly { index: number; snap: DrawerSnap }[] = [];
  return {
    leaving(index, snap) {
      // Entries past this one are gone from the history once it's left.
      left = [...left.filter((at) => at.index < index), { index, snap }];
    },
    back(index) {
      // Two entries back at once undoes both moves: the earlier one's place.
      const to = left.find((at) => at.index >= index)?.snap ?? null;
      left = left.filter((at) => at.index < index);
      return to;
    },
    forget() {
      left = [];
    },
  };
}
