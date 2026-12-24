import type { CourseCode, Prereqs } from "../schema";

// Testudo's prerequisite sentence → groups of course codes (docs/V3.md §2.8).
// The sentence is free text, so this reads the shape Testudo's sentences
// share and says, with `complete: false`, whenever it met anything else.
//
// Reading: sentences and `;` clauses join left to right, with "and" unless
// the clause starts with "or" ("A; or B and C; or permission of instructor").
// Parentheses hold clauses of their own.
// Inside a clause, commas take the list's own conjunction ("A, B, or C") and
// split the list before the words inside an item do, so "A or B, C, and D"
// asks for one of A or B, then C and D. A list with no conjunction asks for
// all of it ("A, B; and …"), but "1 course from (A, B)" is a choice. Within an
// item `and` binds tighter than `or`, but "either A or B" and "one of the
// following: A, B" are one thing in it. The result is turned into groups that
// all apply (an AND of ORs), so "A; or B and C" becomes [[A, B], [A, C]].
//
// Anything that isn't a course ("permission of", "or equivalent", a score, a
// program, "any STAT400-level course") can't be checked, so it never adds a
// requirement and never meets one: "A or permission" still asks for A, and
// "A and permission" asks only for A. It makes the result incomplete.

const CODE = /^([A-Z]{4}\d{3}[A-Z]?)$/;

/** Words that may sit next to a course without changing what it asks for. */
const FILLER =
  /^(?:(?:either|both) )?(?:(?:a |the )?minimum grade (?:of )?[a-d][+-]? (?:in|from)|(?:1|one) course (?:with a minimum grade (?:of )?[a-d][+-]? )?from)?$/;

/** Sentences Testudo appends to the prerequisite that aren't requirements. */
const NOT_A_REQUIREMENT =
  /^(?:cross-listed with|jointly offered with|also offered as|credit (?:will )?(?:be )?only (?:be )?granted for|credit only granted for|formerly|repeatable)\b/i;

/** Courses named only to say they don't count, or aren't required. */
const NOT_ASKED_FOR = [
  // "(not to include MATH461, 478, and 480's)"
  /\((?:not (?:to include|including)|excluding)\b[^)]*\)/gi,
  /\b(?:not (?:to include|including)|excluding)\b.*?(?=[();.]|, (?:and|or)\b|$)/gi,
  // "Recommended prerequisite: GVPT200", to the end of its sentence.
  /\brecommended(?: prerequisites?)?:.*?(?=\.(?:\s|$)|$)/gi,
];

/** Words that make a bare list after them a choice. */
const CHOICE = /\b(?:one|1|two|2|any|either|from)\b/i;

/** Past this many groups the reading is too tangled to be useful. */
const MAX_GROUPS = 12;

type Expr =
  | { kind: "course"; code: CourseCode }
  | { kind: "other" }
  | { kind: "and" | "or"; items: Expr[] };

type Op = "and" | "or" | ",";

const OTHER: Expr = { kind: "other" };

interface Reading {
  complete: boolean;
}

/** A sentence with every code written whole: "CMSC 131", "BSCI331or", and the second of "PHYS131 and 132". */
export const spelledOut = (text: string): string =>
  text
    .replace(/\s+/g, " ")
    .replace(/\b([A-Z]{4}) (\d{3}[A-Z]?)\b/g, "$1$2")
    .replace(/\b([A-Z]{4}\d{3}[A-Z]?)(or|and)\b/g, "$1 $2")
    .replace(
      /\b([A-Z]{4})(\d{3}) and (?=\d{3}\b(?![- ](?:level|credits?|hours?)))/g,
      "$1$2 and $1",
    );

/**
 * Reads a prerequisite sentence. No sentence means no prerequisites. Every
 * group needs one of its codes; `complete` is false when the sentence asks
 * for anything the groups don't say.
 */
export function parsePrerequisite(text: string | null): Prereqs {
  const said = spelledOut(text ?? "")
    // "[A or (B and C)]" nests like parentheses.
    .replace(/\[/g, "(")
    .replace(/\]/g, ")")
    // "SURV605: AI Assisted Surveys I", with its title.
    .replace(/\b([A-Z]{4}\d{3}[A-Z]?):/g, "$1")
    // "JOUR361/JOUR368T" is either.
    .replace(
      /\b[A-Z]{4}\d{3}[A-Z]?(?:\/[A-Z]{4}\d{3}[A-Z]?)+\b/g,
      (codes) => `(${codes.replaceAll("/", " or ")})`,
    )
    // A note with no full stop before it: "ENAE457 Jointly offered with: …".
    .replace(
      /(?<=\d{3}[A-Z]?) (?=(?:Cross-listed with|Jointly offered with|Also offered as|Credit (?:will )?(?:be )?only)\b)/g,
      ". ",
    )
    .trim();
  if (said === "") return { groups: [], complete: true };

  const normalized = NOT_ASKED_FOR.reduce((s, re) => s.replace(re, ""), said)
    // "one of the following two-course sequences: A and B; C and D".
    .replace(
      /(?<=\bfollowing [^:;.]*sequences: ).*?(?=\.(?:\s|$)|$)/gi,
      (list) => list.replace(/;(?: or\b)?/g, " or"),
    );
  const reading: Reading = { complete: normalized === said };
  let expr: Expr | null = null;
  for (const sentence of sentencesOf(normalized)) {
    const trimmed = sentence.trim().replace(/\.$/, "");
    if (trimmed === "") continue;
    if (NOT_A_REQUIREMENT.test(trimmed)) {
      reading.complete = false;
      continue;
    }
    const next = parseClauses(tokenize(trimmed), reading, false, false);
    if (next) expr = expr ? join(opens(trimmed), [expr, next]) : next;
  }
  const courses = expr ? withoutOthers(expr) : null;
  if (!courses) return { groups: [], complete: false };
  const clauses = conjunctiveForm(courses);
  if (!clauses) return { groups: [], complete: false };
  return { groups: simplify(clauses), complete: reading.complete };
}

/** Splits into sentences: at a "." outside parentheses with a space after it, so "e.g." stays put. */
function sentencesOf(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    else if (
      ch === "." &&
      depth === 0 &&
      (text[i + 1] === " " || i === text.length - 1)
    ) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

function tokenize(clause: string): string[] {
  return clause.match(/[(),;]|[^\s(),;]+/g) ?? [];
}

const opOf = (token: string): Op | null => {
  const lower = token.toLowerCase();
  if (lower === ",") return ",";
  if (lower === "and") return "and";
  if (lower === "or" || lower === "and/or") return "or";
  return null;
};

interface Operand {
  words: string[];
  groups: { expr: Expr | null; hasCourse: boolean }[];
}

/** How a sentence or clause joins the one before it. */
const opens = (clause: string | undefined): "and" | "or" =>
  /^(?:or|and\/or)\b/i.test(clause?.trim() ?? "") ? "or" : "and";

/**
 * Parses `;` clauses up to the matching ")" (or the end); `tokens` is
 * consumed. `choice`: any of them will do ("one of (A; B)").
 */
function parseClauses(
  tokens: string[],
  reading: Reading,
  nested: boolean,
  choice: boolean,
): Expr | null {
  let expr: Expr | null = null;
  do {
    const joiner =
      choice && !/^and$/i.test(tokens[0] ?? "") ? "or" : opens(tokens[0]);
    if (/^(?:or|and|and\/or)$/i.test(tokens[0] ?? "")) tokens.shift();
    // "must not have completed DATA200" asks for nothing, and "KNES majors
    // must …" not of everyone.
    const start = tokens.slice(0, 6).join(" ");
    if (
      /^(?:must|may) not\b/i.test(start) ||
      /^(?!all )(?:(?![a-z]{4}\d)[\w&-]+ ){1,4}majors must\b/i.test(start)
    ) {
      skipClause(tokens);
      reading.complete = false;
      continue;
    }
    const next = parseSequence(tokens, reading, nested, choice);
    if (next) expr = expr ? join(joiner, [expr, next]) : next;
  } while (tokens.shift() === ";");
  return expr;
}

/** Drops tokens up to the ";" or ")" that ends the clause, left in `tokens`. */
function skipClause(tokens: string[]): void {
  let depth = 0;
  const end = tokens.findIndex((token) => {
    if (token === "(") depth++;
    else if (token === ")") depth--;
    return depth < 0 || (depth === 0 && token === ";");
  });
  tokens.splice(0, end < 0 ? tokens.length : end);
}

/**
 * Takes what "either" or "one of" opens: up to the clause's end, or what
 * follows the list's "or" and its last item ("either A or B, and C").
 */
function takeChoice(tokens: string[]): string[] {
  const out: string[] = [];
  let depth = 0;
  let last = false;
  let both = false;
  for (const token of tokens) {
    if (token === "(") depth++;
    else if (token === ")") depth--;
    if (depth < 0) break;
    if (depth === 0) {
      if (token === ";" || (last && [",", "and"].includes(token.toLowerCase())))
        break;
      // "either A or both B and C" ends after C.
      if (/^both$/i.test(token)) {
        both = last;
        last = false;
      } else if (opOf(token) === "or" || (both && opOf(token) === "and"))
        last = true;
    }
    out.push(token);
  }
  tokens.splice(0, out.length);
  return out;
}

/**
 * Whether what comes after `token` is one thing in its list: "either",
 * "one of" before a course, or a colon after "one of the following".
 */
function opensChoice(
  token: string,
  before: readonly string[],
  next: string | undefined,
): boolean {
  if (/^either$/i.test(token)) return true;
  if (next === undefined || next === "(") return false;
  const some = /\b(?:one|1|two|2|any)\b/i.test(before.join(" "));
  return (
    some &&
    (/^(?:following|courses):$/i.test(token) ||
      (/^of$/i.test(token) && CODE.test(next)))
  );
}

/** Parses tokens up to a ";", the matching ")" or the end, left in `tokens`. */
function parseSequence(
  tokens: string[],
  reading: Reading,
  nested: boolean,
  choice: boolean,
): Expr | null {
  const operands: Operand[] = [{ words: [], groups: [] }];
  const ops: Op[] = [];
  // Whether each op came at a comma (",", ", and", ", or"): those split the
  // list's items, which bind looser than the words inside an item.
  const atComma: boolean[] = [];
  while (tokens.length > 0 && tokens[0] !== ";") {
    if (nested && tokens[0] === ")") break;
    const token = tokens.shift() as string;
    if (token === ")") continue; // A stray one in Testudo's text.
    // biome-ignore lint/style/noNonNullAssertion: operands starts non-empty and only grows.
    const current = operands[operands.length - 1]!;
    if (token === "(") {
      const any = choice || CHOICE.test(current.words.join(" "));
      const inner = parseClauses(tokens, reading, true, any);
      current.groups.push({ expr: inner, hasCourse: hasCourse(inner) });
      continue;
    }
    // "A and either B or C", "A, and one of the following: B, C".
    if (opensChoice(token, current.words, tokens[0])) {
      const inner = parseSequence(takeChoice(tokens), reading, false, true);
      current.groups.push({ expr: inner, hasCourse: hasCourse(inner) });
      continue;
    }
    const op = opOf(token);
    if (!op) {
      current.words.push(token);
      continue;
    }
    if (current.words.length === 0 && current.groups.length === 0) {
      // "A, and B": the word wins over the comma; a leading op is dropped.
      if (ops.length > 0 && op !== ",") ops[ops.length - 1] = op;
      continue;
    }
    ops.push(op);
    atComma.push(op === ",");
    operands.push({ words: [], groups: [] });
  }

  const exprs: (Expr | null)[] = operands.map((o) => operandExpr(o, reading));
  const any = choice || CHOICE.test(operands[0]?.words.join(" ") ?? "");
  // "A, B, or equivalent" and "A or equivalent, B" ask for A and B: that "or"
  // is the equivalent's own. "A, B or equivalent" is a choice.
  const own = operands
    .slice(1)
    .map(
      (o, i) =>
        /^equivalent\b/i.test(o.words.join(" ")) &&
        (atComma[i] === true || i < ops.length - 1),
    );
  const resolved = resolveCommas(ops, atComma, own, any ? "or" : "and");
  // A list's items first, then the words inside each item.
  const items: (Expr | null)[] = [];
  const itemOps: ("and" | "or")[] = [];
  let start = 0;
  for (let i = 0; i <= resolved.length; i++) {
    if (i < resolved.length && !atComma[i]) continue;
    items.push(precedence(exprs.slice(start, i + 1), resolved.slice(start, i)));
    // biome-ignore lint/style/noNonNullAssertion: i < resolved.length here.
    if (i < resolved.length) itemOps.push(resolved[i]!);
    start = i + 1;
  }
  return precedence(items, itemOps);
}

/** Joins `exprs` by `ops` (one between each pair), `and` binding tighter than `or`. */
function precedence(
  exprs: readonly (Expr | null)[],
  ops: readonly ("and" | "or")[],
): Expr | null {
  // Split into or-alternatives of and-runs.
  const alternatives: Expr[][] = [[]];
  exprs.forEach((expr, i) => {
    if (i > 0 && ops[i - 1] === "or") alternatives.push([]);
    // biome-ignore lint/style/noNonNullAssertion: alternatives starts non-empty and only grows.
    if (expr) alternatives[alternatives.length - 1]!.push(expr);
  });
  const ors = alternatives
    .filter((items) => items.length > 0)
    .map((items) => join("and", items));
  return ors.length === 0 ? null : join("or", ors);
}

/**
 * A comma takes its list's conjunction: the next word at a comma ("A, B, and
 * C"), else the previous one, else the next or previous word anywhere ("A, B
 * or C"), else `bare`.
 */
function resolveCommas(
  ops: readonly Op[],
  atComma: readonly boolean[],
  /** Which ops don't speak for their list. */
  own: readonly boolean[],
  bare: "and" | "or",
): ("and" | "or")[] {
  const word = (i: number, listOnly: boolean) =>
    ops[i] !== "," && !own[i] && (!listOnly || atComma[i]);
  const find = (from: number, step: 1 | -1, listOnly: boolean) => {
    for (let j = from; j >= 0 && j < ops.length; j += step)
      if (word(j, listOnly)) return ops[j] as "and" | "or";
    return undefined;
  };
  return ops.map((op, i) => {
    if (op !== ",") return op;
    return (
      find(i + 1, 1, true) ??
      find(i - 1, -1, true) ??
      find(i + 1, 1, false) ??
      find(i - 1, -1, false) ??
      bare
    );
  });
}

function operandExpr(operand: Operand, reading: Reading): Expr | null {
  const courses: Expr[] = [];
  const rest: string[] = [];
  for (const word of operand.words) {
    const code = CODE.exec(word)?.[1];
    if (code) courses.push({ kind: "course", code });
    else rest.push(word);
  }
  let unreadGroup = false;
  for (const group of operand.groups) {
    if (group.expr && group.hasCourse) courses.push(group.expr);
    else unreadGroup = true;
  }
  if (courses.length === 0) {
    if (rest.length === 0 && !unreadGroup) return null;
    reading.complete = false;
    return OTHER;
  }
  // "must have completed CMSC131", "be concurrently enrolled in …", two
  // codes side by side: the courses still count, but the reading is partial.
  if (
    unreadGroup ||
    courses.length > 1 ||
    !FILLER.test(rest.join(" ").toLowerCase())
  )
    reading.complete = false;
  return join("and", courses);
}

function hasCourse(expr: Expr | null): boolean {
  if (!expr) return false;
  if (expr.kind === "course") return true;
  if (expr.kind === "other") return false;
  return expr.items.some(hasCourse);
}

function join(kind: "and" | "or", items: Expr[]): Expr {
  const flat = items.flatMap((e) => (e.kind === kind ? e.items : [e]));
  // biome-ignore lint/style/noNonNullAssertion: callers never pass an empty list.
  return flat.length === 1 ? flat[0]! : { kind, items: flat };
}

/** The expression with every part that isn't a course taken out; null when nothing's left. */
function withoutOthers(expr: Expr): Expr | null {
  if (expr.kind === "course") return expr;
  if (expr.kind === "other") return null;
  const items = expr.items
    .map(withoutOthers)
    .filter((e): e is Expr => e !== null);
  return items.length === 0 ? null : join(expr.kind, items);
}

/** The expression as groups that all apply (each a list of alternatives); null if it grows too big. */
function conjunctiveForm(expr: Expr): CourseCode[][] | null {
  switch (expr.kind) {
    case "course":
      return [[expr.code]];
    case "other":
      return [];
    case "and": {
      const out: CourseCode[][] = [];
      for (const item of expr.items) {
        const clauses = conjunctiveForm(item);
        if (!clauses) return null;
        out.push(...clauses);
        if (out.length > MAX_GROUPS) return null;
      }
      return out;
    }
    case "or": {
      let out: CourseCode[][] = [[]];
      for (const item of expr.items) {
        const clauses = conjunctiveForm(item);
        if (!clauses) return null;
        out = out.flatMap((left) =>
          clauses.map((right) => [...left, ...right]),
        );
        if (out.length > MAX_GROUPS) return null;
      }
      return out;
    }
  }
}

/**
 * Drops repeats and groups another group already implies ([A] makes [A, B]
 * redundant), keeping first-seen order.
 */
function simplify(clauses: readonly CourseCode[][]): CourseCode[][] {
  const groups = clauses.map((c) => [...new Set(c)]);
  const subset = (a: readonly string[], b: readonly string[]) =>
    a.every((code) => b.includes(code));
  return groups.filter(
    (group, i) =>
      !groups.some(
        (other, j) =>
          j !== i &&
          subset(other, group) &&
          // Equal groups: keep the first.
          (other.length < group.length || j < i),
      ),
  );
}
