import { describe, expect, it } from "vitest";
import { isMissingAddress } from "./missing-address";

describe("an address that's a 404 by its spelling", () => {
  it.each(["/plan/course/nope", "/plan/course/nope/", "/plan/course/%"])(
    "is %s",
    (path) => expect(isMissingAddress(path)).toBe(true),
  );

  it.each([
    "/plan/course/CMSC351",
    "/plan/course/cmsc131",
    "/plan/course/CMSC351/",
    "/plan",
    "/schedule/course/nope",
  ])("isn't %s", (path) => expect(isMissingAddress(path)).toBe(false));
});
