// Runs the mobile scenarios against a deployed Terpsicle on one engine and
// writes screenshots, recordings, summary.json and README.md.
//
//   pnpm tsx scripts/mobile-lab/run.ts --engine webkit --url https://terpsicle.com
//
// docs/MOBILE-TESTING.md has the engines, the CI workflow and how to read a run.

import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { attemptBroke, isWebkitCompositorCrash, simulatorLoss } from "./checks";
import type { Device, Engine } from "./device";
import { Lab, Skip } from "./lab";
import { shrinkVideo } from "./media";
import {
  markdown,
  passed,
  type RunResult,
  type ScenarioResult,
  tally,
} from "./report";
import { SCENARIOS } from "./scenarios";
import { pageUrl, schedulerUrl } from "./url";

const ENGINES: Engine[] = ["webkit", "chromium", "android", "ios"];

const { values } = parseArgs({
  allowNegative: true,
  options: {
    engine: { type: "string", default: "webkit" },
    url: { type: "string", default: "https://terpsicle.com" },
    out: { type: "string" },
    only: { type: "string" },
    video: { type: "boolean", default: true },
    // Off only when chasing a crash that screenshots might cause.
    screenshots: { type: "boolean", default: true },
    source: { type: "string" },
    // Each scenario this many times in a row: for flaky failures.
    repeat: { type: "string", default: "1" },
  },
});

const engine = values.engine as Engine;
if (!ENGINES.includes(engine))
  throw new Error(`--engine must be one of ${ENGINES.join(", ")}`);
// The deployment's scheduler: `--url https://terpsicle.com` opens /schedule.
const url = schedulerUrl(values.url);
const out = path.resolve(
  values.out ??
    `mobile-lab-results/${new Date().toISOString().replace(/[:.]/g, "-")}-${engine}`,
);
const only = values.only?.split(",").map((s) => s.trim());
const chosen = only ? SCENARIOS.filter((s) => only.includes(s.id)) : SCENARIOS;
if (chosen.length === 0) throw new Error(`no scenarios match ${only}`);
const repeat = Math.max(1, Math.min(20, Number(values.repeat) || 1));
// Repeats get their own ids (and folders): tabs, tabs-2, tabs-3, ...
const scenarios = chosen.flatMap((s) =>
  Array.from({ length: repeat }, (_, i) =>
    i === 0
      ? s
      : { ...s, id: `${s.id}-${i + 1}`, title: `${s.title} (run ${i + 1})` },
  ),
);

async function device(): Promise<Device> {
  switch (engine) {
    case "webkit":
    case "chromium":
      return (await import("./devices/playwright")).playwrightDevice(engine);
    case "android":
      return (await import("./devices/android")).androidDevice();
    case "ios":
      return (await import("./devices/ios")).iosDevice();
  }
}

mkdirSync(out, { recursive: true });
const started = Date.now();
let phone: Device;
try {
  phone = await device();
} catch (error) {
  // Still leave a report, so a run that never started says why.
  const message = error instanceof Error ? error.message : String(error);
  const failed: RunResult = {
    engine,
    device: `couldn't start: ${message}`,
    url,
    startedAt: new Date(started).toISOString(),
    ms: Date.now() - started,
    source: values.source ?? null,
    scenarios: [],
  };
  writeFileSync(
    path.join(out, "summary.json"),
    JSON.stringify(failed, null, 1),
  );
  writeFileSync(path.join(out, "README.md"), markdown(failed));
  writeFileSync(
    path.join(out, "RESULT"),
    `Failed: the ${engine} device didn't start\n${engine}: ${message.slice(0, 200)}\n${url}\n`,
  );
  throw error;
}
const run: RunResult = {
  engine,
  device: await phone.describe(),
  url,
  startedAt: new Date(started).toISOString(),
  ms: 0,
  source: values.source ?? null,
  scenarios: [],
};

/** Every scenario has run: until then the result says how far it got. */
let finished = false;

function save(): void {
  run.ms = Date.now() - started;
  writeFileSync(path.join(out, "summary.json"), JSON.stringify(run, null, 1));
  try {
    writeFileSync(path.join(out, "README.md"), markdown(run));
  } catch (error) {
    writeFileSync(
      path.join(out, "README.md"),
      `# Mobile lab: ${engine}\n\nThe report failed to render (${error}); summary.json has the run.\n`,
    );
  }
  // Three lines for the job summary (.github/workflows/mobile-lab.yml).
  const t = tally(run.scenarios);
  // A run stopped part way (out of time) says so, never "Passed".
  const verdict = finished
    ? passed(run)
      ? "Passed"
      : "Failed"
    : `Incomplete (${run.scenarios.length} of ${scenarios.length} scenarios)`;
  writeFileSync(
    path.join(out, "RESULT"),
    `${verdict}: ${t.failed} failed, ${t.warnings} warnings, ${t.errors} errors${t.labErrors ? `, ${t.labErrors} lab errors (run again)` : ""}\n${engine}: ${run.device}\n${url}\n`,
  );
}

console.log(`${run.device}\n${url} → ${out}`);
async function attempt(
  scenario: (typeof scenarios)[number],
  id: string,
  record: boolean,
): Promise<{ result: ScenarioResult; broke: boolean }> {
  const dir = path.join(out, id);
  mkdirSync(dir, { recursive: true });
  const t0 = Date.now();
  const start = scenario.path ? pageUrl(values.url, scenario.path) : url;
  const lab = new Lab(phone, start, dir, values.screenshots);
  const result: ScenarioResult = {
    id,
    title: scenario.title,
    ms: 0,
    video: null,
    error: null,
    skipped: scenario.skip?.(engine) ?? null,
    steps: lab.steps,
  };
  if (result.skipped) return { result, broke: false };
  try {
    await phone.begin(start, record ? path.join(dir, "video") : null);
    await scenario.run(lab);
  } catch (error) {
    if (error instanceof Skip) result.skipped = error.message;
    else result.error = error instanceof Error ? error.message : String(error);
    if (result.error !== null) {
      console.error(`  ${id}: ${result.error}`);
      try {
        await lab.failure(error);
      } catch {
        // The device may be gone; the error above says why.
      }
    }
  }
  try {
    const video = await phone.end();
    if (video && existsSync(video)) {
      const name = `video${path.extname(video)}`;
      renameSync(video, path.join(dir, name));
      shrinkVideo(path.join(dir, name));
      result.video = `${id}/${name}`;
    }
  } catch (error) {
    console.error(`  ${id}: stopping the recording failed: ${error}`);
  }
  result.ms = Date.now() - t0;
  return { result, broke: attemptBroke(result) };
}

/** Keeps a compositor-crashed attempt as evidence, as warnings. */
function asCompositorCrash(
  result: ScenarioResult,
  kernel: string,
  attemptNo: number,
): void {
  const oldId = result.id;
  result.id = `${oldId}-webkit-crash-${attemptNo}`;
  renameSync(path.join(out, oldId), path.join(out, result.id));
  if (result.video) result.video = result.video.replace(oldId, result.id);
  result.note = `WebKit's page process crashed in WPE's compositor thread (${kernel.trim()}): a Linux WebKit bug, not the page (docs/MOBILE-TESTING.md, "Known issue"). The scenario ran again as ${oldId}.`;
  result.error = null;
  for (const step of result.steps) {
    for (const check of step.checks)
      if (check.id === "page-process-alive") {
        check.id = "webkit-compositor-crash";
        check.severity = "warn";
        check.detail = `${check.detail}; kernel: ${kernel.trim()}`;
      }
    if (step.error) {
      step.checks.push({
        id: "webkit-compositor-crash",
        ok: false,
        severity: "warn",
        detail: step.error,
      });
      delete step.error;
    }
  }
}

/** Keeps an attempt the Simulator lost as evidence, apart from the app's failures. */
function asLabError(result: ScenarioResult): void {
  const oldId = result.id;
  result.id = `${oldId}-lab-error`;
  renameSync(path.join(out, oldId), path.join(out, result.id));
  if (result.video) result.video = result.video.replace(oldId, result.id);
  result.labError = result.error;
  result.note = `The Simulator lost this attempt, not the page; the scenario ran again as ${oldId}.`;
  result.error = null;
}

for (const scenario of scenarios) {
  let { result, broke } = await attempt(scenario, scenario.id, values.video);
  // WPE's compositor crash, up to twice: a page that sets it off every
  // time still fails. Any attempt that broke is checked against the
  // kernel's log: Playwright doesn't always say the page crashed.
  for (let n = 1; n <= 2 && broke && engine === "webkit"; n++) {
    const kernel = await phone.crashEvidence?.();
    if (!kernel || !isWebkitCompositorCrash(kernel)) break;
    asCompositorCrash(result, kernel, n);
    run.scenarios.push(result);
    console.error(
      `  ${scenario.id}: WebKit compositor crash; running it again`,
    );
    ({ result, broke } = await attempt(scenario, scenario.id, values.video));
  }
  // Once: Safari's debugger gone quiet, or the app shell never come.
  if (simulatorLoss(engine, result.error)) {
    asLabError(result);
    run.scenarios.push(result);
    save();
    console.error(
      `  ${scenario.id}: the Simulator lost it (${result.labError?.slice(0, 80)}); running it again`,
    );
    ({ result } = await attempt(scenario, scenario.id, values.video));
  }
  run.scenarios.push(result);
  if (result.skipped)
    console.log(`${scenario.id}: skipped (${result.skipped})`);
  else {
    const t = tally([result]);
    console.log(
      `${scenario.id}: ${result.steps.length} steps, ${t.failed} failed, ${t.warnings} warnings, ${t.errors} errors (${Math.round(result.ms / 1000)} s)`,
    );
  }
  save();
}
// Closing is bounded: the report is what matters, and it's written next.
await Promise.race([
  phone.close().catch(() => undefined),
  new Promise((resolve) => setTimeout(resolve, 60_000)),
]);
finished = true;
save();
const t = tally(run.scenarios);
console.log(
  `\n${passed(run) ? "PASSED" : "FAILED"}: ${t.failed} failed checks, ${t.warnings} warnings, ${t.errors} errors${t.labErrors ? `, ${t.labErrors} lab errors (run again)` : ""} in ${Math.round(run.ms / 1000)} s\n${path.join(out, "README.md")}`,
);
// Out now, report written: nothing a device left open (a recorder, a
// socket) may hold the job until its time runs out.
process.exit(passed(run) ? 0 : 1);
