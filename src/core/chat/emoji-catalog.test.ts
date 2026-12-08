import { describe, expect, it } from "vitest";
import {
  emojiGroups,
  emojiNameWords,
  FREQUENT_MAX,
  FREQUENT_START,
  type RawEmoji,
  rememberReaction,
  searchEmoji,
} from "./emoji-catalog";

const RAW: RawEmoji[] = [
  {
    emoji: "😂",
    label: "face with tears of joy",
    tags: ["laugh", "lol"],
    group: 0,
    order: 3,
    version: 0.6,
  },
  {
    emoji: "😀",
    label: "grinning face",
    tags: ["face", "grin"],
    group: 0,
    order: 1,
    version: 1,
  },
  {
    emoji: "👍",
    label: "thumbs up",
    tags: ["+1", "like", "yes"],
    group: 1,
    order: 354,
    version: 0.6,
  },
  { emoji: "🏻", label: "light skin tone", group: 2, order: 400, version: 1 },
  {
    emoji: "🫎",
    label: "moose",
    tags: ["animal"],
    group: 3,
    order: 500,
    version: 15,
  },
  {
    emoji: "🫛",
    label: "pea pod",
    tags: ["beans"],
    group: 4,
    order: 600,
    version: 15,
  },
  {
    emoji: "🫩",
    label: "face with bags under eyes",
    tags: ["tired"],
    group: 0,
    order: 2,
    version: 16,
  },
  { emoji: "🇦", label: "regional indicator A", version: 0 },
  {
    emoji: "🙂",
    label: "slightly smiling face",
    tags: ["face", "smile"],
    group: 0,
    order: 4,
    version: 1,
  },
];

describe("emojiGroups", () => {
  const groups = emojiGroups(RAW);

  it("keeps Unicode's groups and order", () => {
    expect(groups.map((g) => g.label)).toEqual([
      "Smileys and emotion",
      "People and body",
      "Animals and nature",
      "Food and drink",
    ]);
    expect(groups[0]?.emoji.map((e) => e.emoji)).toEqual(["😀", "😂", "🙂"]);
  });

  it("leaves out skin tones alone, loose letters and emoji too new for most fonts", () => {
    const all = groups.flatMap((g) => g.emoji.map((e) => e.emoji));
    expect(all).not.toContain("🏻");
    expect(all).not.toContain("🇦");
    expect(all).not.toContain("🫩");
  });
});

describe("searchEmoji", () => {
  const groups = emojiGroups(RAW);

  it("finds by name and keyword, names first", () => {
    // "face with tears of joy" starts with it; the others only have it.
    expect(searchEmoji(groups, "face").map((e) => e.emoji)).toEqual([
      "😂",
      "😀",
      "🙂",
    ]);
    expect(searchEmoji(groups, "lol").map((e) => e.emoji)).toEqual(["😂"]);
    expect(searchEmoji(groups, "thumbs up").map((e) => e.emoji)).toEqual([
      "👍",
    ]);
    expect(searchEmoji(groups, "+1").map((e) => e.emoji)).toEqual(["👍"]);
  });

  it("needs every word, and finds nothing for nothing", () => {
    expect(searchEmoji(groups, "face lol").map((e) => e.emoji)).toEqual(["😂"]);
    expect(searchEmoji(groups, "zzz")).toEqual([]);
    expect(searchEmoji(groups, "  ")).toEqual([]);
  });
});

describe("Frequently used", () => {
  it("starts with the five from before any emoji", () => {
    expect(FREQUENT_START).toEqual(["👍", "✅", "👀", "😂", "❓"]);
  });

  it("puts the newest first, once, and keeps sixteen", () => {
    expect(rememberReaction(FREQUENT_START, "😂")).toEqual([
      "😂",
      "👍",
      "✅",
      "👀",
      "❓",
    ]);
    const many = Array.from({ length: 20 }, (_, i) =>
      String.fromCodePoint(0x1f600 + i),
    );
    expect(many.reduce(rememberReaction, [] as string[])).toHaveLength(
      FREQUENT_MAX,
    );
  });
});

it("capitalizes a name for the line under the grid", () => {
  expect(emojiNameWords("thumbs up")).toBe("Thumbs up");
});
