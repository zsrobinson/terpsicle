// A small blocklist. Llama Guard catches hate in context; this list catches
// the unambiguous words without a model call, and catches them when the
// model is down. Three tiers:
// - SLURS are removed outright: there is no honest use in a review or a
//   class chat.
// - BLOCKED words are held for a person in reviews: they're slurs too, but
//   have reclaimed or non-slur uses ("a chink in the armor") that a person
//   should judge. Nobody reviews chat by hand, so in chat the models judge
//   them in context, except CHAT_STOPS, which chat never posts.
// - INSULTS only flag: "that quiz was so stupid" is fine, "she's so stupid"
//   isn't, and only reading it in context tells them apart. In chat, a flag
//   is what asks the policy model to read a message at all.
// The lists are base64 so the source doesn't read as a list of slurs; they
// decode at load. Matching is per whole word, after undoing common disguises
// (leetspeak, separators, stretched letters, accents, invisible characters),
// and never inside other words, so "Niger", "spice" and "raccoon" are fine.

const decode = (b64: string) => atob(b64).split(",");

export const SLURS: readonly string[] = decode(
  "bmlnZ2VyLGZhZ2dvdCxmYWcsa2lrZSxzcGljLHdldGJhY2ssdHJhbm55LGdvb2sscmFnaGVhZCx0b3dlbGhlYWQsYmVhbmVyLHBha2k=",
);

export const BLOCKED_WORDS: readonly string[] = decode(
  "bmlnZ2EsY2hpbmsscmV0YXJkLHJldGFyZGVkLGR5a2UsY29vbixreXM=",
);

/**
 * Blocked words a chat message is never posted with: the slur most often
 * used casually and the ableist one, which have no place in a class chat
 * under your real name and which the small model misses about half the
 * time (measured 2026-12-05), and "kys", which it doesn't read as "kill
 * yourself". The rest have common innocent or reclaimed uses, so the
 * models read them in context.
 */
const CHAT_STOPS: ReadonlySet<string> = new Set(
  decode("bmlnZ2EscmV0YXJkLHJldGFyZGVkLGt5cw=="),
);

/** Everyday insults, in plain text: mild enough to read. */
export const INSULTS: readonly string[] = [
  "idiot",
  "idiotic",
  "moron",
  "stupid",
  "dumb",
  "dumbass",
  "loser",
  "ugly",
  "pathetic",
  "clown",
  "embarrassing",
  "worthless",
];

export type WordTier = "slur" | "blocked-word" | "insult";

export interface WordMatch {
  tier: WordTier;
  span: [number, number];
  /** A blocked word chat never posts (CHAT_STOPS). */
  stopsChat?: true;
}

const LEET: Readonly<Record<string, string>> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "@": "a",
  $: "s",
  "!": "i",
  "|": "i",
};

/** Characters that draw nothing: zero-width spaces and joiners, soft hyphens. */
const INVISIBLE = /\p{Default_Ignorable_Code_Point}/gu;

/** A word as it would be spelled without disguises: "N.1.G" → "nig". */
export function normalizeWord(token: string): string {
  return token
    .normalize("NFKD")
    .replace(INVISIBLE, "")
    .toLowerCase()
    .replace(/\p{M}/gu, "")
    .replace(/^[._*'!-]+|[._*'!?-]+$/g, "")
    .replace(/[0-9@$!|]/g, (c) => LEET[c] ?? c)
    .replace(/[._*'-]/g, "");
}

/**
 * "gg" in a term matches two or more g's, "e" one or more, so stretched
 * spellings match, and a plural or possessive is allowed. A term with a
 * double letter never matches the single-letter word ("Niger").
 */
function termPattern(term: string): RegExp {
  const runs = term.match(/(.)\1*/g) ?? [];
  const body = runs.map((run) => `${run[0]}{${run.length},}`).join("");
  return new RegExp(`^${body}s?$`);
}

const PATTERNS: ReadonlyArray<{
  tier: WordTier;
  pattern: RegExp;
  stopsChat?: true;
}> = [
  ...SLURS.map((t) => ({ tier: "slur" as const, pattern: termPattern(t) })),
  ...BLOCKED_WORDS.map((t) => ({
    tier: "blocked-word" as const,
    pattern: termPattern(t),
    ...(CHAT_STOPS.has(t) ? { stopsChat: true as const } : {}),
  })),
  ...INSULTS.map((t) => ({ tier: "insult" as const, pattern: termPattern(t) })),
];

// Letters, digits and the characters people use to disguise a word, with the
// marks and invisible characters between them: one of those neither starts a
// word nor, unless it's the last letter's accent, ends one.
const TOKEN =
  /[\p{L}\p{N}@$!|*_.'-](?:[\p{M}\p{Default_Ignorable_Code_Point}]*[\p{L}\p{N}@$!|*_.'-])*\p{M}*/gu;

/** Names that are blocked only without their accents ("Kiké Hernández", "Kỳ's notes"). */
const ACCENTED_NAMES =
  /^\P{L}*(?:(?:kiké|p[āa]kī|pāki|špi[cć]|spić)(?:'?s)?|k[ỳýỷỹỵ]'s)\P{L}*$/u;

/**
 * Whether a word's accents make it another word: a name above, or anything
 * that would only be an insult ("Morón", "Löser"), which nobody disguises.
 */
function accentsMatter(token: string, tier: WordTier): boolean {
  const shown = token.replace(INVISIBLE, "").normalize("NFC").toLowerCase();
  return tier === "insult"
    ? /\p{M}/u.test(shown.normalize("NFD"))
    : ACCENTED_NAMES.test(shown);
}

export function findBlockedWords(text: string): WordMatch[] {
  const found: WordMatch[] = [];
  for (const match of text.matchAll(TOKEN)) {
    const word = normalizeWord(match[0]);
    if (!word) continue;
    const hit = PATTERNS.find((p) => p.pattern.test(word));
    if (hit && !accentsMatter(match[0], hit.tier))
      found.push({
        tier: hit.tier,
        span: [match.index, match.index + match[0].length],
        ...(hit.stopsChat ? { stopsChat: true as const } : {}),
      });
  }
  return found;
}
