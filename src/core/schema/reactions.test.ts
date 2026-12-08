import { describe, expect, it } from "vitest";
import {
  canAddReaction,
  isReactionEmoji,
  LEGACY_REACTIONS,
  MAX_REACTIONS,
  normalizeReaction,
  reactionBase,
  reactionCount,
} from "./reactions";

describe("isReactionEmoji", () => {
  it("takes one emoji, sequences, flags and keycaps included", () => {
    for (const emoji of ["👍", "👍🏽", "👨‍👩‍👧", "🇺🇸", "1️⃣", "❤️", "✅", "🏳️‍🌈"])
      expect(isReactionEmoji(emoji)).toBe(true);
  });

  it("refuses text, two emoji, an empty string and unqualified forms", () => {
    for (const text of ["", "a", "ok", "👍👍", "👍 ", "<b>", "❤", "🏻", "🦰"])
      expect(isReactionEmoji(text)).toBe(false);
  });

  it("refuses anything long, however it's made", () => {
    expect(isReactionEmoji("👍".repeat(40))).toBe(false);
  });
});

describe("normalizeReaction", () => {
  it("reads the five words from before any emoji as their emoji", () => {
    expect(normalizeReaction("thumbs")).toBe("👍");
    expect(normalizeReaction("question")).toBe("❓");
    expect(Object.values(LEGACY_REACTIONS).every(isReactionEmoji)).toBe(true);
  });

  it("leaves an emoji, and anything else, as it was", () => {
    expect(normalizeReaction("🎉")).toBe("🎉");
    expect(normalizeReaction("toString")).toBe("toString");
  });
});

describe("the cap", () => {
  const twelve = Object.fromEntries(
    [
      "😀",
      "😃",
      "😄",
      "😁",
      "😆",
      "😅",
      "🤣",
      "😂",
      "🙂",
      "🙃",
      "😉",
      "👍",
    ].map((emoji) => [emoji, ["a"]]),
  );

  it("counts a skin tone as its base", () => {
    expect(reactionBase("👍🏽")).toBe("👍");
    expect(reactionCount({ "👍": ["a"], "👍🏽": ["b"], "🎉": ["c"] })).toBe(2);
  });

  it(`holds ${MAX_REACTIONS} distinct reactions, and more of those`, () => {
    expect(reactionCount(twelve)).toBe(MAX_REACTIONS);
    expect(canAddReaction(twelve, "🎉")).toBe(false);
    expect(canAddReaction(twelve, "😀")).toBe(true);
    expect(canAddReaction(twelve, "👍🏿")).toBe(true);
    expect(canAddReaction({}, "🎉")).toBe(true);
  });
});
