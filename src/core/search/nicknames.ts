// What students call a department or a course when neither its code nor its
// title says so: "cs 216", "orgo 2", "poli sci 170". Only names Testudo's own
// words can't find go here ("econ", "calc" and "comp sci" already start one),
// as the words a search can: a department's code, or the start of a title.

const NICKNAMES: ReadonlyMap<string, string> = new Map([
  ["cs", "cmsc"],
  ["compsci", "cmsc"],
  ["comp sci", "cmsc"],
  ["ee", "enee"],
  ["ece", "enee"],
  ["mech e", "enme"],
  ["meche", "enme"],
  ["chem e", "chbe"],
  ["cheme", "chbe"],
  ["aero", "enae"],
  ["bio", "bsci"],
  ["gov", "gvpt"],
  ["poli sci", "gvpt"],
  ["polisci", "gvpt"],
  ["psych", "psyc"],
  ["stats", "stat"],
  ["orgo", "organic chemistry"],
  ["ochem", "organic chemistry"],
  ["o chem", "organic chemistry"],
  ["oop", "object oriented"],
  ["macro", "macroeconomics"],
  ["micro", "microeconomics"],
  ["discrete math", "discrete structures"],
  ["linalg", "linear algebra"],
  ["diffeq", "differential equations"],
  ["public speaking", "oral communication"],
  ["freshman writing", "academic writing"],
  ["freshman english", "academic writing"],
  ["us history", "american history"],
  ["weight lifting", "strength training"],
  ["weight training", "strength training"],
]);

/** The department a nickname in one word stands for ("cs" → "cmsc"), or null. */
export function nicknamedDept(word: string): string | null {
  const name = NICKNAMES.get(word.toLowerCase());
  return name && /^[a-z]{4}$/.test(name) ? name : null;
}

/**
 * The query's words with each nickname said Testudo's way, or null when it
 * has none. Two words come first: "chem e" before "chem".
 */
export function withoutNicknames(words: readonly string[]): string[] | null {
  const out: string[] = [];
  let found = false;
  for (let i = 0; i < words.length; i++) {
    const word = words[i] ?? "";
    const pair = NICKNAMES.get(`${word} ${words[i + 1] ?? ""}`);
    const name = pair ?? NICKNAMES.get(word);
    out.push(...(name?.split(" ") ?? [word]));
    if (name) found = true;
    if (pair) i++;
  }
  return found ? out : null;
}
