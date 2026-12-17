import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// A browser test that loads a page in a loop (a cold load per width, per
// schedule) runs as long as its loads take: ~3.5s each on a quiet machine,
// ~22s at 6x CPU. Playwright's default 30s is one journey's budget; a loop
// of loads under it passes locally and runs out on a busy CI runner,
// wherever the clock happens to be (review round 18: "the save dot sits
// just before Share" timed out twice inside an evaluate, after four cold
// loads of the demo, each waiting for the problem count). So a test that
// loads in a loop sets its own budget (`test.setTimeout` or `test.slow`).

/** Calls that load a page. */
const LOADS = /\.(goto|reload|goBack|goForward)\(/;

/**
 * Where the bracket opened at `open` closes, skipping strings, template
 * literals (and their `${}`), comments and regular expressions well enough
 * for this repo's specs; -1 where it never does.
 */
export function closing(text: string, open: number): number {
  const pairs: Record<string, string> = { "{": "}", "(": ")", "[": "]" };
  const stack: string[] = [];
  let i = open;
  while (i < text.length) {
    const c = text[i];
    const next = text[i + 1];
    if (c === "/" && next === "/") {
      i = text.indexOf("\n", i);
      if (i < 0) return -1;
      continue;
    }
    if (c === "/" && next === "*") {
      i = text.indexOf("*/", i + 2);
      if (i < 0) return -1;
      i += 2;
      continue;
    }
    if (c === '"' || c === "'") {
      i++;
      while (i < text.length && text[i] !== c) i += text[i] === "\\" ? 2 : 1;
      i++;
      continue;
    }
    if (c === "`") {
      i++;
      while (i < text.length && text[i] !== "`") {
        if (text[i] === "\\") i += 2;
        else if (text[i] === "$" && text[i + 1] === "{") {
          const end = closing(text, i + 1);
          if (end < 0) return -1;
          i = end + 1;
        } else i++;
      }
      i++;
      continue;
    }
    if (
      c === "/" &&
      /[(,=:[!&|?{};]\s*$/.test(text.slice(Math.max(0, i - 8), i))
    ) {
      // A regular expression literal.
      i++;
      while (i < text.length && text[i] !== "/" && text[i] !== "\n") {
        if (text[i] === "\\") i += 2;
        else if (text[i] === "[") {
          while (i < text.length && text[i] !== "]")
            i += text[i] === "\\" ? 2 : 1;
          i++;
        } else i++;
      }
      i++;
      continue;
    }
    if (c && c in pairs) stack.push(pairs[c] as string);
    else if (c === "}" || c === ")" || c === "]") {
      if (stack.pop() !== c) return -1;
      if (stack.length === 0) return i;
    }
    i++;
  }
  return -1;
}

/** The text of every loop in `text`, its head and body: for, while, do. */
function loops(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\b(?:for|while)\s*\(|\bdo\s*\{/g)) {
    const at = m.index ?? 0;
    const isDo = m[0].startsWith("do");
    const head = text.indexOf(isDo ? "{" : "(", at);
    const headEnd = closing(text, head);
    if (headEnd < 0) continue;
    if (isDo) {
      out.push(text.slice(head, headEnd + 1));
      continue;
    }
    // Its block, or its one statement.
    const rest = text.slice(headEnd + 1);
    const first = rest.search(/\S/);
    if (rest[first] === "{") {
      const end = closing(text, headEnd + 1 + first);
      if (end > 0) out.push(text.slice(head, end + 1));
    } else out.push(text.slice(head, headEnd + 1 + rest.indexOf(";") + 1));
  }
  return out;
}

/**
 * Tests in `source` that load a page inside a loop, directly or through a
 * function of the same file that does, with no `test.setTimeout` or
 * `test.slow`: their titles.
 */
export function unbudgetedLoadLoops(source: string): string[] {
  // The file's functions, by name: `function name(` and `const name = (`.
  const bodies = new Map<string, string>();
  for (const m of source.matchAll(
    /(?:^|\n)\s*(?:export\s+)?(?:async\s+)?function\s+(\w+)\s*\(|(?:^|\n)\s*(?:export\s+)?const\s+(\w+)\s*=\s*(?:async\s*)?\(/g,
  )) {
    const name = m[1] ?? m[2];
    const at = (m.index ?? 0) + m[0].length - 1;
    const params = closing(source, at);
    if (!name || params < 0) continue;
    // To the function's end: its block, or an arrow's expression (to the
    // next blank line, far enough for a one-expression helper).
    const after = source.slice(params + 1);
    const arrow = /^\s*(?::[^=]*)?=>\s*(\S)/.exec(after);
    let end: number;
    if (arrow && arrow[1] !== "{") end = source.indexOf("\n\n", params);
    else end = closing(source, source.indexOf("{", params));
    if (end > 0) bodies.set(name, source.slice(params, end + 1));
  }
  const loaders = new Set<string>();
  const calls = (text: string) =>
    LOADS.test(text) ||
    [...loaders].some((l) => new RegExp(`(?<![\\w.])${l}\\(`).test(text));
  for (let grew = true; grew; ) {
    grew = false;
    for (const [name, body] of bodies)
      if (!loaders.has(name) && calls(body)) {
        loaders.add(name);
        grew = true;
      }
  }
  const out: string[] = [];
  for (const m of source.matchAll(/(?:^|\n)\s*test(?:\.only)?\(/g)) {
    const open = (m.index ?? 0) + m[0].length - 1;
    const end = closing(source, open);
    if (end < 0) continue;
    const call = source.slice(open, end + 1);
    const title = /^\(\s*(["'`])((?:\\.|(?!\1).)*)\1/s.exec(call)?.[2] ?? "?";
    if (loops(call).some(calls) && !/\btest\.(?:setTimeout|slow)\(/.test(call))
      out.push(title);
  }
  return out;
}

/** Every e2e spec's offenders (but live's, build's and Screens'). */
export function e2eBudgetFaults(root: string): string[] {
  const dir = join(root, "e2e");
  const files = readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter(
      (f) => f.endsWith(".spec.ts") && !/^(live|build|screens)[/\\]/.test(f),
    )
    .sort();
  return files.flatMap((f) =>
    unbudgetedLoadLoops(readFileSync(join(dir, f), "utf8")).map(
      (t) => `${f}: ${t}`,
    ),
  );
}
