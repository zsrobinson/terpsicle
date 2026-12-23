import { describe, expect, it } from "vitest";
import { withoutNicknames } from "./nicknames";

describe("withoutNicknames", () => {
  it.each([
    [["cs"], ["cmsc"]],
    [
      ["cs", "216"],
      ["cmsc", "216"],
    ],
    [
      ["poli", "sci", "170"],
      ["gvpt", "170"],
    ],
    [
      ["orgo", "2"],
      ["organic", "chemistry", "2"],
    ],
    [
      ["public", "speaking"],
      ["oral", "communication"],
    ],
    [
      ["intro", "to", "cs"],
      ["intro", "to", "cmsc"],
    ],
  ])("%j → %j", (words, meant) => {
    expect(withoutNicknames(words)).toEqual(meant);
  });

  it("leaves words that aren't one", () => {
    for (const words of [[], ["chem"], ["csi"], ["sci", "poli"], ["cmsc"]])
      expect(withoutNicknames(words)).toBeNull();
  });
});
