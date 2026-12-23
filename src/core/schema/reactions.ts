// Reactions are any one emoji (PRODUCT-MODEL §6.2): a single RGI emoji,
// at most 12 distinct to a message, with a skin tone counting as its base.
// Here with the schema, which builds on these, so pages that only parse
// chat frames (course details) needn't load ~/core/chat.

/** Distinct reactions a message can hold, a skin tone counting as its base. */
export const MAX_REACTIONS = 12;

/**
 * The old fixed five, by the word each was stored as, and the emoji each is
 * now. Frames and stored rows that still carry a word read as its emoji, and
 * the picker's "Frequently used" starts with these five.
 */
export const LEGACY_REACTIONS = {
  thumbs: "👍",
  check: "✅",
  eyes: "👀",
  laugh: "😂",
  question: "❓",
} as const;

/** A stored or sent reaction: one of the old five words becomes its emoji. */
export function normalizeReaction(raw: string): string {
  return Object.hasOwn(LEGACY_REACTIONS, raw)
    ? LEGACY_REACTIONS[raw as keyof typeof LEGACY_REACTIONS]
    : raw;
}

// `\p{RGI_Emoji}` matches one fully-qualified emoji, sequences included,
// and nothing else. It needs the `v` flag (ES2024); the target is ES2023,
// and an engine without it falls back to one pictographic grapheme.
//
// Made on first use: compiling every emoji takes about 17 ms, and this file is
// in the Worker's cold start and in every page that parses chat frames.
let compiled: RegExp | undefined;

function rgiEmoji(): RegExp {
  compiled ??= compileRgiEmoji();
  return compiled;
}

function compileRgiEmoji(): RegExp {
  // Built from a string so TypeScript (targeting ES2023) accepts the flag.
  const source = String.raw`^\p{RGI_Emoji}$`;
  try {
    return new RegExp(source, "v");
  } catch {
    return /^\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier}|‍\p{Extended_Pictographic}️?)*$/u;
  }
}

/** Longest emoji sequence we take, in UTF-16 code units (family sequences run to 11). */
const LONGEST = 32;

// A skin tone or hair style on its own is an RGI "component", made to
// modify another emoji, not to stand alone.
const COMPONENT = /^[\u{1F3FB}-\u{1F3FF}\u{1F9B0}-\u{1F9B3}]$/u;

/** Whether `text` is exactly one RGI emoji: no text, no two emoji. */
export function isReactionEmoji(text: string): boolean {
  return (
    text.length > 0 &&
    text.length <= LONGEST &&
    rgiEmoji().test(text) &&
    !COMPONENT.test(text)
  );
}

const SKIN_TONES = /[\u{1F3FB}-\u{1F3FF}]/gu;

/** The emoji without its skin tones: what counts toward the cap. */
export function reactionBase(emoji: string): string {
  return emoji.replace(SKIN_TONES, "");
}

/** How many distinct reactions a message holds, by base. */
export function reactionCount(
  reactions: Readonly<Record<string, unknown>>,
): number {
  return new Set(Object.keys(reactions).map(reactionBase)).size;
}

/**
 * Whether `emoji` can be added: it's already there (by base), or the
 * message has room for one more.
 */
export function canAddReaction(
  reactions: Readonly<Record<string, unknown>>,
  emoji: string,
): boolean {
  const base = reactionBase(emoji);
  const bases = new Set(Object.keys(reactions).map(reactionBase));
  return bases.has(base) || bases.size < MAX_REACTIONS;
}
