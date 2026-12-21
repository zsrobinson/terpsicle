import { describe, expect, it } from "vitest";
import { createDrawerReturn } from "./drawer-return";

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

  it("forgets the entries a new way forward replaced", () => {
    const drawer = createDrawerReturn();
    drawer.leaving(1, "peek");
    drawer.leaving(2, "full");
    drawer.leaving(1, "half");
    expect(drawer.back(1)).toBe("half");
    expect(drawer.back(0)).toBeNull();
  });
});
