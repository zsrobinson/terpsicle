import { describe, expect, it } from "vitest";
import { deptAsked } from "./dept-asked";

const DEPTS = new Set(["CMSC", "MATH", "CHEM", "ENEE"]);

describe("deptAsked", () => {
  it.each([
    ["cmsc", "CMSC"],
    ["CMSC3", "CMSC"],
    ["cmsc 351", "CMSC"],
    ["cmsc-351h", "CMSC"],
    ["cmsc4xx", "CMSC"],
    ["cs 216", "CMSC"],
    ["comp sci", "CMSC"],
    ["ece", "ENEE"],
    ["math", "MATH"],
  ])("%s names %s", (query, dept) => {
    expect(deptAsked(query, DEPTS)).toBe(dept);
  });

  it.each([
    "",
    "cms",
    "351",
    "orgo",
    "cmsc algorithms",
    "algorithms",
    "math history",
    // Not one of the term's.
    "phys161",
  ])("%j names none", (query) => {
    expect(deptAsked(query, DEPTS)).toBeNull();
  });
});
