import { describe, expect, it } from "vitest";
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

  it("keeps a drawer the person moved where they put it", () => {
    const drawer = createDrawerReturn();
    drawer.leaving(3, "peek");
    drawer.forget();
    expect(drawer.back(3)).toBeNull();
  });

  it("keeps the results height separate from drags in the course", () => {
    for (const snap of ["half", "full"] as const) {
      const drawer = createDrawerReturn();
      drawer.leaving(2, snap, { preserve: true });
      drawer.leaving(3, "peek");
      drawer.forget();
      expect(drawer.back(3)).toBeNull();
      expect(drawer.back(2)).toBe(snap);
      expect(drawer.back(2)).toBeNull();
    }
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
