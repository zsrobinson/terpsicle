import { describe, expect, it } from "vitest";
import type { DrawerSnap } from "~/core/schema";
import type { PageMove } from "~/lib/view-transition";
import { createDrawerReturn, movesDrawer } from "./drawer-return";

describe("createDrawerReturn", () => {
  it("returns the drawer to where it was when what moved it is closed", () => {
    const drawer = createDrawerReturn();
    drawer.leaving(3, "peek");
    expect(drawer.back(3)).toBe("peek");
    // Once: it's there now.
    expect(drawer.back(3)).toBeNull();
  });

  it("leaves it alone on the way back to an entry that didn't move it", () => {
    const drawer = createDrawerReturn();
    drawer.leaving(3, "peek");
    // Entry 5 (a connection) back to 4 (its course), then to the week.
    expect(drawer.back(4)).toBeNull();
    expect(drawer.back(3)).toBe("peek");
  });

  it("undoes each move in turn, or several at once", () => {
    const twice = () => {
      const drawer = createDrawerReturn();
      drawer.leaving(1, "peek");
      drawer.leaving(2, "full");
      return drawer;
    };
    const one = twice();
    expect(one.back(2)).toBe("full");
    expect(one.back(1)).toBe("peek");
    // A jump back past both, or past where the first began.
    expect(twice().back(1)).toBe("peek");
    expect(twice().back(0)).toBe("peek");
  });

  // Each layer keeps its own height. `snap` is where the drawer is on the
  // layer above when Back is pressed; a drag there changes only that.
  const backTo = (
    drawer: ReturnType<typeof createDrawerReturn>,
    from: number,
    to: number,
    snap: DrawerSnap,
  ) => {
    const pop: PageMove = {
      type: "pop",
      from: { pathname: "/b", search: {}, index: from },
      to: { pathname: "/a", search: {}, index: to },
    };
    return { moves: movesDrawer(pop, snap, drawer), to: drawer.back(to) };
  };

  it("brings back a layer that wasn't moved at the height it had", () => {
    const drawer = createDrawerReturn();
    // Search's results at half; the course opened from them, still at half.
    drawer.leaving(2, "half");
    expect(backTo(drawer, 3, 2, "half")).toEqual({ moves: false, to: "half" });
  });

  it("brings it back after a drag down on the layer above", () => {
    const drawer = createDrawerReturn();
    drawer.leaving(2, "full");
    // The course lowered by hand to see the week.
    expect(backTo(drawer, 3, 2, "peek")).toEqual({ moves: true, to: "full" });
  });

  it("brings it back after a drag up on the layer above", () => {
    const drawer = createDrawerReturn();
    drawer.leaving(2, "peek");
    expect(backTo(drawer, 3, 2, "full")).toEqual({ moves: true, to: "peek" });
  });

  it("brings each layer back at its own height, two deep", () => {
    const deep = () => {
      const drawer = createDrawerReturn();
      // Generate's results at half; an option raised to full, then a
      // course from it, lowered to peek.
      drawer.leaving(1, "half");
      drawer.leaving(2, "full");
      return drawer;
    };
    const drawer = deep();
    expect(backTo(drawer, 3, 2, "peek")).toEqual({ moves: true, to: "full" });
    expect(backTo(drawer, 2, 1, "full")).toEqual({ moves: true, to: "half" });
    // Two entries back at once: the results, at theirs.
    expect(backTo(deep(), 3, 1, "peek")).toEqual({ moves: true, to: "half" });
  });

  it("starts over for a new visit", () => {
    const drawer = createDrawerReturn();
    drawer.leaving(3, "peek");
    drawer.reset();
    expect(drawer.back(3)).toBeNull();
  });

  it("forgets the entries a new way forward replaced", () => {
    const drawer = createDrawerReturn();
    drawer.leaving(1, "peek");
    drawer.leaving(2, "full");
    drawer.leaving(1, "half");
    expect(drawer.back(1)).toBe("half");
    expect(drawer.back(0)).toBeNull();
  });
});

describe("movesDrawer", () => {
  const move = (
    type: PageMove["type"],
    from: number,
    to: number,
    pathname = "/schedule/course/CMSC351",
  ): PageMove => ({
    type,
    from: { pathname: "/schedule/courses", search: {}, index: from },
    to: { pathname, search: {}, index: to },
  });
  const lowers = (pathname: string) => pathname.includes("/course/");
  const push = move("push", 1, 2);
  const pop = move("pop", 2, 1);

  it("is so where opening raises a resting drawer or lowers a full one", () => {
    const drawer = createDrawerReturn();
    expect(movesDrawer(push, "peek", drawer, lowers)).toBe(true);
    expect(movesDrawer(push, "full", drawer, lowers)).toBe(true);
    expect(movesDrawer(push, "half", drawer, lowers)).toBe(false);
    // Read in the drawer, not on the canvas: it stays full, and slides.
    const reviews = move("push", 1, 2, "/schedule/reviews/CMSC351");
    expect(movesDrawer(reviews, "full", drawer, lowers)).toBe(false);
  });

  it("is so for the Back that undoes it, and takes nothing by asking", () => {
    const drawer = createDrawerReturn();
    expect(movesDrawer(pop, "half", drawer)).toBe(false);
    drawer.leaving(1, "full");
    expect(movesDrawer(pop, "half", drawer)).toBe(true);
    // Forward again, or put back where it was already: nothing to move.
    expect(movesDrawer(move("pop", 1, 2), "half", drawer)).toBe(false);
    expect(movesDrawer(pop, "full", drawer)).toBe(false);
    expect(drawer.back(1)).toBe("full");
  });
});
