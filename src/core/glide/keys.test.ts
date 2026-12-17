import { describe, expect, it } from "vitest";
import { glideMove, glideStep } from "./keys";

describe("glideMove", () => {
  it("reads either pair of arrows, and Home and End", () => {
    expect(glideMove("ArrowDown")).toBe("next");
    expect(glideMove("ArrowRight")).toBe("next");
    expect(glideMove("ArrowUp")).toBe("previous");
    expect(glideMove("ArrowLeft")).toBe("previous");
    expect(glideMove("Home")).toBe("first");
    expect(glideMove("End")).toBe("last");
  });

  it("leaves every other key alone", () => {
    expect(glideMove("Enter")).toBeNull();
    expect(glideMove("Tab")).toBeNull();
    expect(glideMove("a")).toBeNull();
  });
});

describe("glideStep", () => {
  it("steps one item at a time", () => {
    expect(glideStep(0, 4, "next")).toBe(1);
    expect(glideStep(2, 4, "previous")).toBe(1);
  });

  it("stops at the ends instead of wrapping", () => {
    expect(glideStep(3, 4, "next")).toBe(3);
    expect(glideStep(0, 4, "previous")).toBe(0);
  });

  it("goes to the ends with Home and End", () => {
    expect(glideStep(2, 4, "first")).toBe(0);
    expect(glideStep(1, 4, "last")).toBe(3);
  });

  it("has nowhere to go in an empty list", () => {
    expect(glideStep(0, 0, "next")).toBe(-1);
  });
});
