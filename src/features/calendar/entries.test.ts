import { describe, expect, it } from "vitest";
import { kindWord } from "./entries";

describe("kindWord", () => {
  it("says the whole word where a block has room for it", () => {
    expect(kindWord("discussion", "CMSC131", null)).toBe("discussion");
    expect(kindWord("discussion", "CMSC131", 180)).toBe("discussion");
  });

  it("shortens it on a narrow day, and drops it before cutting it", () => {
    // Two classes side by side: the code and "dis" fit, "discussion" doesn't.
    expect(kindWord("discussion", "CMSC131", 90)).toBe("dis");
    expect(kindWord("lab", "CHEM135", 90)).toBe("lab");
    // A phone's day has room for the code alone: no "d…".
    expect(kindWord("discussion", "CMSC131", 64)).toBeNull();
  });
});
