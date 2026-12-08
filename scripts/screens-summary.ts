// The quality gate's findings as Markdown (docs/QUALITY-GATE.md): reads
// every capture's record that e2e/screens/screens.spec.ts wrote, from one
// run or several shards' artifacts under one folder, and prints what
// failed, the known failures it saw, and any known failure that no capture
// showed any more (delete it from the registry), and the states each
// route that ran doesn't declare yet (docs/PRODUCT-MODEL.md §4.4).
//
//   pnpm tsx scripts/screens-summary.ts [folder] >> "$GITHUB_STEP_SUMMARY"
//
// The folder defaults to test-results/screens.

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { CaptureRecord } from "../e2e/screens/checks";
import { KNOWN_FAILURES, undeclaredStates } from "../e2e/screens/registry";

/** Every findings/*.json under `root`, however deep (one per shard). */
function records(root: string): CaptureRecord[] {
  const out: CaptureRecord[] = [];
  const walk = (dir: string) => {
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names) {
      const file = path.join(dir, name);
      if (statSync(file).isDirectory()) walk(file);
      else if (name.endsWith(".json") && path.basename(dir) === "findings")
        out.push(JSON.parse(readFileSync(file, "utf8")) as CaptureRecord);
    }
  };
  walk(root);
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Pipes and line breaks out of a table cell. */
const cell = (text: string) =>
  text.replace(/\|/g, "\\|").replace(/\s+/g, " ").slice(0, 220);

export function summary(all: CaptureRecord[]): string {
  const lines: string[] = ["## Screens", ""];
  if (all.length === 0) {
    lines.push("No captures were recorded.");
    return lines.join("\n");
  }
  const fresh = all.flatMap((r) =>
    r.findings
      .filter((f) => f.known === undefined)
      .map((f) => ({ record: r, finding: f })),
  );
  const known = all.flatMap((r) =>
    r.findings
      .filter((f) => f.known !== undefined)
      .map((f) => ({ record: r, finding: f })),
  );
  const failed = new Set(fresh.map((f) => f.record.name)).size;
  lines.push(
    `${all.length} captures, ${failed} with new findings (${fresh.length} findings); ${known.length} known failures seen. Pictures: the \`screens-*\` artifacts.`,
    "",
  );
  if (fresh.length > 0) {
    lines.push(
      "### New findings",
      "",
      "| Capture | Check | Element | What |",
      "| --- | --- | --- | --- |",
    );
    for (const { record, finding } of fresh)
      lines.push(
        `| ${cell(record.name)} | ${finding.check} | ${cell(finding.element)} | ${cell(finding.detail)} |`,
      );
    lines.push("");
  }
  if (known.length > 0) {
    const byReason = new Map<string, Set<string>>();
    for (const { record, finding } of known) {
      const key = `${finding.check}: ${finding.known}`;
      byReason.set(key, (byReason.get(key) ?? new Set()).add(record.name));
    }
    lines.push("### Known failures seen", "");
    for (const [key, names] of byReason)
      lines.push(`- ${cell(key)} (${names.size} captures)`);
    lines.push("");
  }
  // Only for known failures whose states ran here: one shard has a part.
  const seen = new Set(
    all.flatMap((r) =>
      r.knownSeen.map((k) => `${k.route}|${k.state}|${k.check}|${k.match}`),
    ),
  );
  const ran = new Set(all.flatMap((r) => [r.route, `${r.route}|${r.state}`]));
  const stale = KNOWN_FAILURES.filter(
    (k) =>
      ran.has(k.state ? `${k.route}|${k.state}` : k.route) &&
      !seen.has(`${k.route}|${k.state}|${k.check}|${k.match}`),
  );
  if (stale.length > 0) {
    lines.push(
      "### Known failures no capture showed",
      "",
      "Fixed? Delete them from `KNOWN_FAILURES` in e2e/screens/registry.ts.",
      "",
    );
    for (const k of stale)
      lines.push(
        `- ${cell(`${k.route}${k.state ? ` · ${k.state}` : ""} · ${k.check}${k.match ? ` (${k.match})` : ""}: ${k.reason}`)}`,
      );
    lines.push("");
  }
  // Hard for every product's front door (`SIX_STATES_REQUIRED`, failed by
  // scripts/screens-states.test.ts); reported here for every other route.
  // Routes only: the gate's own runs across them (`frame-same`) aren't one.
  const undeclared = undeclaredStates(
    all.map((r) => r.route).filter((route) => route.startsWith("/")),
  );
  if (undeclared.length > 0) {
    lines.push(
      "### States not declared",
      "",
      "Every route declares empty, loading, error, signed out, offline and full, or says why one can't occur (`STATE_WAIVERS`, docs/PRODUCT-MODEL.md §4.4). A failure for the products' front doors; listed here for the rest.",
      "",
    );
    for (const { route, missing } of undeclared)
      lines.push(`- ${cell(`${route}: ${missing.join(", ")}`)}`);
    lines.push("");
  }
  return lines.join("\n");
}

const root = path.resolve(process.argv[2] ?? "test-results/screens");
console.log(summary(records(root)));
