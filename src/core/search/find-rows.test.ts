import { describe, expect, it, vi } from "vitest";
import type { CourseSearchRow } from "../schema";
import { rowFinder } from "./find-rows";

const stuck = vi.hoisted(() => ({ next: false }));
vi.mock("./search", async (original) => {
  const real = await original<typeof import("./search")>();
  return {
    ...real,
    buildSearch: (...args: Parameters<typeof real.buildSearch>) => {
      if (!stuck.next) return real.buildSearch(...args);
      stuck.next = false;
      return new Promise(() => {});
    },
  };
});

const ROWS: readonly CourseSearchRow[] = [
  ["CMSC351", "Algorithms", 3, 3, []],
  ["CMSC420", "Advanced Data Structures", 3, 3, []],
];

describe("rowFinder", () => {
  it("doesn't wait on a build another request started and left", async () => {
    stuck.next = true;
    void rowFinder(ROWS);
    const find = await rowFinder(ROWS);
    expect(find("algorithms").map(([code]) => code)).toEqual(["CMSC351"]);
    // Built once it's built.
    expect(await rowFinder(ROWS)).toBe(find);
  });
});
