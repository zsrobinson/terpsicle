import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { exposition, lastSuccessFrom } from "./lib/drift/metrics";
import { DriftCannotRun, runDriftCheck } from "./lib/drift/run";
import { createPoliteFetcher, TERPSICLE_ORIGIN } from "./lib/drift/source";

// Compares a rotating sample of Testudo's Schedule of Classes with what
// terpsicle.com publishes, field by field. How to run it, the flags and what
// each metric means: docs/ACCURACY.md.
//
//   pnpm tsx scripts/drift-check.ts --metrics /var/lib/node_exporter/terpsicle.prom
//
// Prints one JSON line per mismatch to stdout, writes the Prometheus text
// file whole, and exits 0 whenever the comparison ran (mismatches or not);
// 1 when it couldn't (Testudo or terpsicle.com unreadable), 2 on bad flags.

const USAGE = `Usage: pnpm tsx scripts/drift-check.ts --metrics <file> [options]

  --metrics <file>          Prometheus text file to write (required)
  --interval-minutes <n>    How often you run it (default 15); sets each run's
                            share, so a day of runs covers every department
  --term <id>               Only this term (repeatable; default: every listed)
  --dept <code>             Only this department (repeatable; default: the
                            rotating sample)
  --recheck-minutes <n>     Wait at most this long for terpsicle.com's next
                            refresh before re-checking a section (default 8)
  --origin <url>            The site to check (default ${TERPSICLE_ORIGIN})
  --delay-ms <n>            Pause after each Testudo request (default 500)
  --concurrency <n>         Testudo requests at once, 1 or 2 (default 2)
`;

function fail(message: string, code: number): never {
  process.stderr.write(`${message}\n`);
  process.exit(code);
}

function positive(name: string, value: string | undefined, fallback: number) {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0)
    fail(`--${name} must be a positive number\n\n${USAGE}`, 2);
  return n;
}

let parsed: ReturnType<typeof parse>;
function parse() {
  return parseArgs({
    options: {
      metrics: { type: "string" },
      "interval-minutes": { type: "string" },
      term: { type: "string", multiple: true },
      dept: { type: "string", multiple: true },
      "recheck-minutes": { type: "string" },
      origin: { type: "string" },
      "delay-ms": { type: "string" },
      concurrency: { type: "string" },
      help: { type: "boolean" },
    },
  });
}
try {
  parsed = parse();
} catch (error) {
  fail(`${String(error)}\n\n${USAGE}`, 2);
}
const { values } = parsed;
if (values.help) {
  process.stdout.write(USAGE);
  process.exit(0);
}
const metricsPath =
  values.metrics ?? fail(`--metrics is required\n\n${USAGE}`, 2);
const concurrency = Math.min(
  2,
  Math.max(1, positive("concurrency", values.concurrency, 2)),
);

const fetcher = createPoliteFetcher({
  fetch: (url, init) => fetch(url, init),
  concurrency,
  delayMs: positive("delay-ms", values["delay-ms"], 500),
});

function writeMetrics(text: string) {
  const tmp = `${metricsPath}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, metricsPath);
}

function previousMetrics(): string | null {
  try {
    return readFileSync(metricsPath, "utf8");
  } catch {
    return null;
  }
}

const intervalMinutes = positive(
  "interval-minutes",
  values["interval-minutes"],
  15,
);
const started = Date.now();
try {
  const { report, mismatches } = await runDriftCheck({
    fetcher,
    origin: (values.origin ?? TERPSICLE_ORIGIN).replace(/\/$/, ""),
    now: () => new Date(),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    intervalMinutes,
    // Never wait past the next run: a timer would start one on top of it.
    recheckMinutes: Math.min(
      positive("recheck-minutes", values["recheck-minutes"], 8),
      Math.max(1, intervalMinutes - 2),
    ),
    ...(values.term ? { terms: values.term } : {}),
    ...(values.dept ? { depts: values.dept.map((d) => d.toUpperCase()) } : {}),
  });
  for (const m of mismatches) process.stdout.write(`${JSON.stringify(m)}\n`);
  writeMetrics(exposition(report));
  const checked = report.terms.reduce((n, t) => n + t.sections, 0);
  process.stderr.write(
    `Checked ${checked} sections in ${report.terms.length} terms: ${mismatches.length} mismatches, ${report.requests.testudo} Testudo requests, ${Math.round(report.durationSeconds)} s.\n`,
  );
} catch (error) {
  const reason =
    error instanceof DriftCannotRun ? error.message : String(error);
  writeMetrics(
    exposition({
      up: false,
      lastSuccess: lastSuccessFrom(previousMetrics()),
      durationSeconds: (Date.now() - started) / 1000,
      requests: {
        testudo: fetcher.stats.testudo,
        terpsicle: fetcher.stats.terpsicle,
      },
      terms: [],
    }),
  );
  fail(`The drift check couldn't run: ${reason}`, 1);
}
