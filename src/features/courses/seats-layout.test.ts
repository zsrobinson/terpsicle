import { describe, expect, it } from "vitest";
import { seatsStack } from "./seats-layout";

describe("seatsStack", () => {
  const line = (words: number, room = 260) => ({
    meter: 48,
    gap: 8,
    words,
    room,
  });
  it("keeps every meter beside its words while every line fits", () => {
    expect(seatsStack([line(190), line(196)])).toBe(false);
  });
  it("puts every meter over its words when any one line doesn't fit", () => {
    // Review round 20: "Seats 150 · …" 6px wider than "Seats 30 · …".
    expect(seatsStack([line(190), line(205), line(190)])).toBe(true);
  });
  it("counts a line within a pixel of the edge as not fitting", () => {
    expect(seatsStack([line(203.5)])).toBe(true);
  });
  it("ignores a line with no room (a hidden row)", () => {
    expect(seatsStack([line(400, 0)])).toBe(false);
  });
});
