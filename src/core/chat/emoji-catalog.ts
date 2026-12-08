import { isReactionEmoji, LEGACY_REACTIONS } from "../schema/reactions";

// The reaction picker's emoji (PRODUCT-MODEL §6.2): names and keywords from
// a Unicode emoji data set (emojibase's), in Unicode's order and groups.
// Pure, so the picker's chunk hands in the data and these shape it.

/** One emoji as the data set gives it (emojibase's `Emoji`, the fields we read). */
export interface RawEmoji {
  emoji: string;
  label: string;
  tags?: readonly string[];
  group?: number;
  order?: number;
  version: number;
}

export interface EmojiEntry {
  emoji: string;
  /** CLDR's name, which screen readers say: "thumbs up". */
  name: string;
  /** Name and keywords, lower case, for search. */
  words: readonly string[];
}

export interface EmojiGroup {
  id: string;
  label: string;
  emoji: readonly EmojiEntry[];
}

/**
 * Unicode's groups, by emojibase's number, as the picker labels them.
 * Group 2 is "component" (skin tones and hair alone), which isn't a reaction.
 */
const GROUPS: readonly (readonly [number, string, string])[] = [
  [0, "smileys", "Smileys and emotion"],
  [1, "people", "People and body"],
  [3, "nature", "Animals and nature"],
  [4, "food", "Food and drink"],
  [5, "travel", "Travel and places"],
  [6, "activities", "Activities"],
  [7, "objects", "Objects"],
  [8, "symbols", "Symbols"],
  [9, "flags", "Flags"],
];

/**
 * The newest Emoji version the picker offers. Newer emoji show as empty
 * boxes on phones and laptops a couple of years old, so they wait until
 * fonts catch up. Emoji 15.1 came in 2023.
 */
export const NEWEST_EMOJI_VERSION = 15.1;

/** The picker's groups, in Unicode's order, without what can't be a reaction. */
export function emojiGroups(raw: readonly RawEmoji[]): EmojiGroup[] {
  const sorted = [...raw].sort(
    (a, b) =>
      (a.order ?? Number.MAX_SAFE_INTEGER) -
      (b.order ?? Number.MAX_SAFE_INTEGER),
  );
  return GROUPS.map(([number, id, label]) => ({
    id,
    label,
    emoji: sorted
      .filter(
        (e) =>
          e.group === number &&
          e.version <= NEWEST_EMOJI_VERSION &&
          isReactionEmoji(e.emoji),
      )
      .map(toEntry),
  })).filter((group) => group.emoji.length > 0);
}

function toEntry(raw: RawEmoji): EmojiEntry {
  const name = raw.label.toLowerCase();
  return {
    emoji: raw.emoji,
    name: raw.label,
    words: [name, ...(raw.tags ?? []).map((tag) => tag.toLowerCase())],
  };
}

/** "thumbs up" → "Thumbs up", for the line under the grid. */
export function emojiNameWords(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * The emoji whose name or keywords start with every word of `query`, best
 * first: the name itself, then names that start with it, then names with a
 * word that does, then keywords. Ties keep Unicode's order.
 */
export function searchEmoji(
  groups: readonly EmojiGroup[],
  query: string,
): EmojiEntry[] {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [];
  const phrase = terms.join(" ");
  const scored: { entry: EmojiEntry; score: number; at: number }[] = [];
  let at = 0;
  for (const group of groups)
    for (const entry of group.emoji) {
      at += 1;
      const [name = "", ...keywords] = entry.words;
      const nameWords = name.split(/[\s:,-]+/);
      const keywordWords = keywords.flatMap((k) => k.split(/[\s:,-]+/));
      const every = terms.every(
        (term) =>
          nameWords.some((w) => w.startsWith(term)) ||
          keywordWords.some((w) => w.startsWith(term)),
      );
      if (!every) continue;
      const score =
        name === phrase
          ? 0
          : name.startsWith(phrase)
            ? 1
            : terms.every((term) => nameWords.some((w) => w.startsWith(term)))
              ? 2
              : 3;
      scored.push({ entry, score, at });
    }
  return scored
    .sort((a, b) => a.score - b.score || a.at - b.at)
    .map((s) => s.entry);
}

/** How many emoji "Frequently used" keeps, on each device. */
export const FREQUENT_MAX = 16;

/** "Frequently used" before you've reacted: the five from before any emoji. */
export const FREQUENT_START: readonly string[] =
  Object.values(LEGACY_REACTIONS);

/** The list after reacting with `emoji`: it moves to the front. */
export function rememberReaction(
  frequent: readonly string[],
  emoji: string,
): string[] {
  return [emoji, ...frequent.filter((e) => e !== emoji)].slice(0, FREQUENT_MAX);
}
