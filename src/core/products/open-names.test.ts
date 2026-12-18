import { describe, expect, it } from "vitest";
import { openNames } from "./open-names";

const ORDER = ["schedule", "reviews", "chat", "plan"] as const;

describe("openNames", () => {
  it("opens the tab the pointer reaches", () => {
    expect(openNames(ORDER, [], "chat")).toEqual(["chat"]);
  });

  it("keeps names open to its left, so it doesn't move", () => {
    expect(openNames(ORDER, ["reviews"], "chat")).toEqual(["reviews", "chat"]);
  });

  it("closes names to its right", () => {
    expect(openNames(ORDER, ["reviews", "chat"], "reviews")).toEqual([
      "reviews",
    ]);
  });

  it("changes nothing on the tab that's already open", () => {
    expect(openNames(ORDER, ["reviews", "chat"], "chat")).toEqual([
      "reviews",
      "chat",
    ]);
  });
});
