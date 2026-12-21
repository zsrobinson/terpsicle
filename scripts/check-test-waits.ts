// A ratchet on the browser tests' clocks. A fixed sleep (`waitForTimeout`)
// is a guess at how long the page takes: too short on a busy runner, wasted
// time on a quiet one. A test that asks for more time (`test.setTimeout`,
// `test.slow`) is often one that should be split. e2e/waits-budget.json
// holds how many of each every file has today; a count may only go down, and
// the file goes down with it, so what's gone stays gone.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { isMain, ROOT, report } from "./lib/source-files";

export const BUDGET_FILE = "e2e/waits-budget.json";

const KINDS = {
  sleeps: /\bwaitForTimeout\(/g,
  longerLimits: /\btest\.(?:setTimeout|slow)\(/g,
} as const;
type Kind = keyof typeof KINDS;

const CountsSchema = z.record(z.string(), z.number().int().positive());
const WaitsSchema = z.strictObject({
  sleeps: CountsSchema,
  longerLimits: CountsSchema,
});
/** How many of each kind every file has, by its path under e2e/. */
export type Waits = z.infer<typeof WaitsSchema>;

/** Counts both kinds in `files` (path under e2e/ → text); none is left out. */
export function countWaits(files: Readonly<Record<string, string>>): Waits {
  const count = (kind: Kind) =>
    Object.fromEntries(
      Object.entries(files)
        .map(([rel, text]) => [rel, [...text.matchAll(KINDS[kind])].length])
        .filter(([, n]) => n !== 0)
        .sort(([a], [b]) => (String(a) < String(b) ? -1 : 1)),
    );
  return { sleeps: count("sleeps"), longerLimits: count("longerLimits") };
}

const NAMES: Record<Kind, string> = {
  sleeps: "waitForTimeout",
  longerLimits: "test.setTimeout or test.slow",
};

/** Where `now` differs from `budget`, in either direction. */
export function waitProblems(now: Waits, budget: Waits): string[] {
  return (Object.keys(KINDS) as Kind[]).flatMap((kind) =>
    [...new Set([...Object.keys(budget[kind]), ...Object.keys(now[kind])])]
      .sort()
      .flatMap((rel) => {
        const had = budget[kind][rel] ?? 0;
        const has = now[kind][rel] ?? 0;
        if (has === had) return [];
        return [
          has > had
            ? `e2e/${rel}: ${has} ${NAMES[kind]}, and its budget is ${had}`
            : `e2e/${rel}: down to ${has} ${NAMES[kind]} from ${had}; lower the budget too (--lower)`,
        ];
      }),
  );
}

/** `budget` with every count that fell lowered; none is ever raised. */
export function lowered(now: Waits, budget: Waits): Waits {
  const lower = (kind: Kind) =>
    Object.fromEntries(
      Object.entries(budget[kind])
        .map(([rel, had]) => [rel, Math.min(had, now[kind][rel] ?? 0)] as const)
        .filter(([, n]) => n > 0),
    );
  return { sleeps: lower("sleeps"), longerLimits: lower("longerLimits") };
}

if (isMain(import.meta.url)) {
  const dir = path.join(ROOT, "e2e");
  const now = countWaits(
    Object.fromEntries(
      readdirSync(dir, { recursive: true, encoding: "utf8" })
        .filter((rel) => rel.endsWith(".ts"))
        .map((rel) => [
          rel.split(path.sep).join("/"),
          readFileSync(path.join(dir, rel), "utf8"),
        ]),
    ),
  );
  const file = path.join(ROOT, BUDGET_FILE);
  let budget = WaitsSchema.parse(JSON.parse(readFileSync(file, "utf8")));
  if (process.argv.includes("--lower")) {
    budget = lowered(now, budget);
    writeFileSync(file, `${JSON.stringify(budget, null, 2)}\n`);
  }
  report(
    "test waits",
    waitProblems(now, budget),
    'Wait for what the page shows (toBeVisible, toHaveText, expect.poll), not for a time, and split a test that needs longer. If a count fell, run `pnpm tsx scripts/check-test-waits.ts --lower`. docs/TESTING.md, "Waiting in a browser test".',
  );
}
