import { GEN_ED_LABELS, type GenEdCode } from "../schema";

// A gen-ed by the name people know it by. Its code is a filter token
// (./tokens), but its name isn't: "humanities" and "oral communication" are
// titles too, so a name is only read once a search has found nothing.

/** Words that say "a gen-ed", not which one, or that a name can do without. */
const FILLER = new Set(
  "a an and any class classe course credit easy ed for gen gened in requirement the".split(
    " ",
  ),
);

/** "Natural Sciences Lab" and "natural science lab" as the same words. */
const wordsOf = (text: string): string[] =>
  (text.toLowerCase().match(/[a-z]+/g) ?? [])
    .map((word) => (word.length > 3 ? word.replace(/s$/, "") : word))
    .filter((word) => !FILLER.has(word));

/** "nat" for "natural"; under three letters, the word itself ("I-Series"). */
const says = (typed: string, word: string) =>
  typed.length >= 3 ? word.startsWith(typed) : word === typed;

/**
 * The gen-ed someone typed the name of: "natural science lab", "gen ed
 * humanities", "nat sci". The one whose name says the least more than they
 * did; null for no gen-ed, or for two as likely.
 */
export function genEdNamed(query: string): GenEdCode | null {
  const typed = wordsOf(query);
  if (typed.length === 0) return null;
  const found = Object.entries(GEN_ED_LABELS)
    .map(([code, label]) => ({ code, words: wordsOf(label) }))
    .filter(({ words }) => typed.every((t) => words.some((w) => says(t, w))))
    .sort((a, b) => a.words.length - b.words.length);
  const [best, next] = found;
  if (!best || next?.words.length === best.words.length) return null;
  return best.code;
}
