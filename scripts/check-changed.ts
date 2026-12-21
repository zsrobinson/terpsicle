// `pnpm check:changed`: the local half of `pnpm check`, for what this branch
// changed against origin/main, uncommitted work included. One line a step,
// and a step's output only when it fails. CI runs the whole of it.
import { execFileSync, spawnSync } from "node:child_process";
import { isMain, ROOT } from "./lib/source-files";

// Vitest answers a change to one of these by running every test it has,
// which is CI's job, not a shared machine's.
const RUNS_EVERY_TEST =
  /(^|\/)(package\.json|(vite|vitest)\.config\.ts|test-setup\.ts)$/;

/** The changed files whose tests run here, and those that mean all of them. */
export function testedHere(files: readonly string[]): {
  related: string[];
  leftToCi: string[];
} {
  const code = files.filter((f) => /\.(tsx?|css|json|sql)$/.test(f));
  return {
    related: code.filter((f) => !RUNS_EVERY_TEST.test(f)),
    leftToCi: code.filter((f) => RUNS_EVERY_TEST.test(f)),
  };
}

function git(...args: string[]): string[] {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
}

/** Runs one step, says how it went, and prints its output if it failed. */
function step(name: string, args: string[]): boolean {
  const start = performance.now();
  const run = spawnSync("pnpm", ["exec", ...args], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  const seconds = Math.round((performance.now() - start) / 1000);
  const ok = run.status === 0;
  if (!ok) console.log(`${run.stdout ?? ""}${run.stderr ?? ""}`.trim());
  console.log(`${ok ? "pass" : "FAIL"}  ${name} (${seconds}s)`);
  return ok;
}

if (isMain(import.meta.url)) {
  const base = execFileSync("git", ["merge-base", "origin/main", "HEAD"], {
    cwd: ROOT,
    encoding: "utf8",
  }).trim();
  const files = [
    ...git("diff", "--name-only", "--diff-filter=d", "-z", base),
    ...git("ls-files", "--others", "--exclude-standard", "-z"),
  ];
  const { related, leftToCi } = testedHere(files);
  const results = [step("typecheck", ["tsc", "-b"])];
  if (files.length > 0)
    results.push(
      step(`biome, ${files.length} changed files`, [
        "biome",
        "check",
        "--files-ignore-unknown=true",
        "--no-errors-on-unmatched",
        ...files,
      ]),
    );
  if (related.length > 0)
    results.push(
      step(`tests that reach ${related.length} changed files`, [
        "vitest",
        "related",
        "--run",
        "--project=!perf",
        "--maxWorkers=1",
        "--passWithNoTests",
        ...related,
      ]),
    );
  if (leftToCi.length > 0)
    console.log(`CI runs every test for ${leftToCi.join(", ")}`);
  if (results.includes(false)) process.exitCode = 1;
}
