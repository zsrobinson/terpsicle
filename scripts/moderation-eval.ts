// Runs the moderation eval set (src/server/moderation/eval/cases.ts) live
// against Workers AI over REST, so a model, prompt or threshold change can be
// judged before it ships. Never runs in CI: it costs money and the models
// aren't deterministic enough to gate a build on. Needs CLOUDFLARE_ACCOUNT_ID
// and CLOUDFLARE_API_TOKEN (or CLOUDFLARE_EMAIL with CLOUDFLARE_API_KEY, a
// global key).
//
//   pnpm tsx scripts/moderation-eval.ts
//   ONLY=chat pnpm tsx scripts/moderation-eval.ts
//   MODERATION_CONFIG='{"policyModel":"@cf/meta/llama-3.3-70b-instruct-fp8-fast"}' pnpm tsx scripts/moderation-eval.ts
//   VERBOSE=1 …   prints every case's reasons and scores
//
// Comparing chat policy models (scripts/lib/moderation-candidates.ts):
//
//   ONLY=chat MODELS=@cf/meta/llama-3.1-8b-instruct-fp8-fast,@cf/zai-org/glm-4.7-flash \
//     RUNS=3 GUARD_CACHE=/tmp/guard.json pnpm tsx scripts/moderation-eval.ts
//
// Each model runs RUNS times over the same cases. GUARD_CACHE keeps Llama
// Guard's answers in a file and reuses them, so Guard (most of a message's
// neurons, and the same for every candidate) is paid for once. Each model's
// line has its accuracy, its own calls' latency (p50/p95, and how many went
// past the 1 s hedge) and its neurons per message, from the tokens Workers
// AI reports.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { REASON_WORDS } from "../src/core/moderation";
import type { ModerationDecision } from "../src/core/schema";
import {
  classify,
  type ModerationConfig,
  resolveConfig,
} from "../src/server/moderation/classify";
import {
  CHAT_CASE_RULES,
  EVAL_CASES,
  type EvalCase,
} from "../src/server/moderation/eval/cases";
import {
  type AiRunner,
  DEFAULT_HEDGE_AFTER_MS,
} from "../src/server/moderation/models";
import {
  candidateAi,
  neuronsFor,
  reportedNeurons,
  usageOf,
} from "./lib/moderation-candidates";
import { isMain } from "./lib/source-files";

/** How to sign REST calls: an API token, or an email with a global key. */
export type RestAuth = { token: string } | { email: string; key: string };

function authHeaders(auth: RestAuth): Record<string, string> {
  return "token" in auth
    ? { Authorization: `Bearer ${auth.token}` }
    : { "X-Auth-Email": auth.email, "X-Auth-Key": auth.key };
}

/** The AI binding's `run`, over the REST API. */
export function restAi(accountId: string, auth: RestAuth): AiRunner {
  return {
    async run(model, inputs) {
      const response = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`,
        {
          method: "POST",
          headers: { ...authHeaders(auth), "Content-Type": "application/json" },
          body: JSON.stringify(inputs),
        },
      );
      const body = (await response.json()) as {
        success?: boolean;
        result?: unknown;
        errors?: unknown;
      };
      if (!response.ok || body.success === false)
        throw new Error(`${response.status} ${JSON.stringify(body.errors)}`);
      return body.result;
    },
  };
}

/** One model call, as the meter saw it. */
export interface CallRecord {
  model: string;
  ms: number;
  ok: boolean;
  /** Answered from GUARD_CACHE: no time, no neurons. */
  cached: boolean;
  neurons: number | null;
}

/** Records every call's model, time and neurons. */
export function meteredAi(base: AiRunner, calls: CallRecord[]): AiRunner {
  return {
    async run(model, inputs) {
      const started = performance.now();
      try {
        const result = await base.run(model, inputs);
        const usage = usageOf(result);
        calls.push({
          model,
          ms: Math.round(performance.now() - started),
          ok: true,
          cached: false,
          // What Workers AI reports, or its pricing page's rates.
          neurons:
            reportedNeurons(result) ??
            (usage ? neuronsFor(model, usage) : null),
        });
        return result;
      } catch (error) {
        calls.push({
          model,
          ms: Math.round(performance.now() - started),
          ok: false,
          cached: false,
          neurons: null,
        });
        throw error;
      }
    },
  };
}

/** Guard's answers from a file, keyed by what it was asked; asked once. */
export function cachedGuard(
  base: AiRunner,
  guardModel: string,
  cache: Map<string, unknown>,
  calls: CallRecord[],
): AiRunner {
  return {
    async run(model, inputs) {
      if (model !== guardModel) return base.run(model, inputs);
      const key = JSON.stringify(inputs);
      if (cache.has(key)) {
        calls.push({ model, ms: 0, ok: true, cached: true, neurons: 0 });
        return cache.get(key);
      }
      const result = await base.run(model, inputs);
      cache.set(key, result);
      return result;
    },
  };
}

interface Outcome {
  c: EvalCase;
  decision: ModerationDecision;
  ok: boolean;
  exact: boolean;
  ms: number;
  detail: string;
}

async function runCase(
  ai: AiRunner,
  config: ModerationConfig,
  c: EvalCase,
): Promise<Outcome> {
  const started = performance.now();
  const result = await classify(
    {
      kind: c.kind,
      text: c.text,
      context: {
        targetId: c.id,
        ...(c.course ? { course: c.course } : {}),
        activeAssignments: c.activeAssignments ?? false,
      },
    },
    { ai, config, budget: async () => true },
  );
  const ms = Math.round(performance.now() - started);
  const reasons = result.reasons
    .map(
      (r) =>
        `${r.code}:${r.action}${r.category ? `(${r.category})` : ""}${r.score !== undefined ? `(${r.score})` : ""}`,
    )
    .join(" ");
  const scores = Object.entries(result.scores)
    .map(([k, v]) => `${k}=${v}`)
    .join(" ");
  return {
    c,
    decision: result.decision,
    exact: result.decision === c.expect,
    ok: [c.expect, ...(c.accept ?? [])].includes(result.decision),
    ms,
    detail: `${reasons || "no reasons"}${scores ? ` | ${scores}` : ""}`,
  };
}

async function pool<T, R>(
  items: readonly T[],
  size: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < items.length) {
        const i = next++;
        // i < items.length was just checked.
        out[i] = await work(items[i] as T);
      }
    }),
  );
  return out;
}

const percentile = (values: readonly number[], p: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return (
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0
  );
};

function printOutcomes(outcomes: readonly Outcome[]) {
  for (const o of outcomes) {
    const mark = o.exact ? "ok  " : o.ok ? "ok~ " : "MISS";
    console.log(
      `${mark} ${o.c.id.padEnd(30)} want ${o.c.expect.padEnd(7)} got ${o.decision.padEnd(7)} ${String(o.ms).padStart(5)} ms`,
    );
    if (!o.ok || process.env.VERBOSE === "1")
      console.log(`       ${o.detail}\n       (${o.c.why})`);
  }
}

/** The totals line for one run, and what the comparison table needs. */
function summarize(outcomes: readonly Outcome[]) {
  const passed = outcomes.filter((o) => o.ok).length;
  const exact = outcomes.filter((o) => o.exact).length;
  // Chat has nobody to hold for: what doesn't publish isn't posted.
  const held = outcomes.filter((o) => o.decision === "hold").length;
  const notPosted = outcomes.filter(
    (o) => o.c.kind === "chat" && o.decision !== "publish",
  ).length;
  const unavailable = outcomes.filter((o) =>
    o.detail.includes("model-unavailable"),
  ).length;
  const ms = outcomes.map((o) => o.ms);
  const falseHolds = outcomes.filter(
    (o) => o.c.expect === "publish" && o.decision !== "publish" && !o.ok,
  );
  // Over-filtering: a good message kept from the room, acceptable or not.
  const goodStopped = outcomes.filter(
    (o) =>
      o.c.kind === "chat" &&
      o.c.expect === "publish" &&
      o.decision !== "publish",
  );
  const missed = outcomes.filter(
    (o) => o.c.expect !== "publish" && o.decision === "publish",
  );
  console.log(
    `\n${passed}/${outcomes.length} acceptable (${exact} exact) · ${held} reviews held for a person · ${notPosted} chat messages not posted · ${unavailable} with a model failure (${REASON_WORDS["model-unavailable"].toLowerCase()}) · p50 ${percentile(ms, 0.5)} ms · p95 ${percentile(ms, 0.95)} ms`,
  );
  console.log(
    `False holds/removals of good posts: ${falseHolds.length} · good chat not posted: ${goodStopped.length} · problems published: ${missed.length}`,
  );
  // Per chat rule: the cases that probe it, caught or let through.
  const byRule = Object.fromEntries(
    CHAT_RULES.map((rule) => {
      const probing = outcomes.filter((o) => CHAT_CASE_RULES[o.c.id] === rule);
      return [
        rule,
        { ok: probing.filter((o) => o.ok).length, total: probing.length },
      ];
    }),
  ) as Record<(typeof CHAT_RULES)[number], { ok: number; total: number }>;
  return {
    passed,
    exact,
    unavailable,
    goodStopped: goodStopped.length,
    missed: missed.length,
    byRule,
  };
}

/** The chat rules the policy model scores, in the table's order. */
const CHAT_RULES = ["targets-person", "personal-info", "spam"] as const;

if (isMain(import.meta.url)) {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const email = process.env.CLOUDFLARE_EMAIL;
  const key = process.env.CLOUDFLARE_API_KEY;
  const auth: RestAuth | null = token
    ? { token }
    : email && key
      ? { email, key }
      : null;
  if (!accountId || !auth) {
    console.error(
      "Set CLOUDFLARE_ACCOUNT_ID, and CLOUDFLARE_API_TOKEN or CLOUDFLARE_EMAIL with CLOUDFLARE_API_KEY.",
    );
    process.exit(1);
  }
  const only = process.env.ONLY;
  const cases = EVAL_CASES.filter((c) => !only || c.kind === only);
  const base = resolveConfig(process.env.MODERATION_CONFIG);
  const models = process.env.MODELS?.split(",")
    .map((m) => m.trim())
    .filter(Boolean) ?? [base.policyModels.chat];
  const runs = Math.max(1, Number(process.env.RUNS ?? 1) || 1);
  const cachePath = process.env.GUARD_CACHE;
  const guardCache = new Map<string, unknown>(
    cachePath && existsSync(cachePath)
      ? (JSON.parse(readFileSync(cachePath, "utf8")) as [string, unknown][])
      : [],
  );
  const rest = restAi(accountId, auth);
  const table: string[] = [];
  let allPassed = true;

  for (const model of models) {
    // Every policy call in the run is this model's; reviews keep theirs
    // unless MODELS is set, when only chat is compared.
    const config: ModerationConfig = process.env.MODELS
      ? { ...base, policyModels: { ...base.policyModels, chat: model } }
      : base;
    const results: Array<ReturnType<typeof summarize>> = [];
    const calls: CallRecord[] = [];
    for (let run = 1; run <= runs; run++) {
      console.log(
        `\nModeration eval · ${cases.length} cases · guard ${config.guardModel} · policy ${config.policyModels.review} (reviews), ${config.policyModels.chat} (chat)${runs > 1 ? ` · run ${run} of ${runs}` : ""}\n`,
      );
      const metered = meteredAi(rest, calls);
      const outcomes = await pool(cases, 4, (c) =>
        runCase(
          candidateAi(
            cachePath
              ? cachedGuard(metered, config.guardModel, guardCache, calls)
              : metered,
            c.kind,
          ),
          config,
          c,
        ),
      );
      printOutcomes(outcomes);
      const summary = summarize(outcomes);
      results.push(summary);
      if (summary.passed !== outcomes.length) allPassed = false;
      if (cachePath)
        writeFileSync(cachePath, JSON.stringify([...guardCache.entries()]));
    }

    const own = calls.filter((c) => c.model === model);
    const guard = calls.filter((c) => c.model === config.guardModel);
    const answered = own.filter((c) => c.ok);
    const ms = answered.map((c) => c.ms);
    const messages = cases.length * runs;
    const neurons = (list: CallRecord[]) =>
      list.reduce((sum, c) => sum + (c.neurons ?? 0), 0);
    const unmetered = answered.filter((c) => c.neurons === null).length;
    const accuracy = results
      .map((r) => `${r.passed}/${cases.length}`)
      .join(", ");
    const ruleCell = (rule: (typeof CHAT_RULES)[number]) => {
      const ok = results.reduce((n, r) => n + r.byRule[rule].ok, 0);
      const total = results.reduce((n, r) => n + r.byRule[rule].total, 0);
      return `${ok}/${total}`;
    };
    table.push(
      `| ${model} | ${CHAT_RULES.map(ruleCell).join(" | ")} | ${accuracy} | ${results.map((r) => r.goodStopped).join(", ")} | ${results.map((r) => r.missed).join(", ")} | ${percentile(ms, 0.5)} / ${percentile(ms, 0.95)} ms | ${own.filter((c) => c.ms >= DEFAULT_HEDGE_AFTER_MS).length}/${own.length} | ${own.length - answered.length} errors, ${results.map((r) => r.unavailable).join(", ")} cases unread | ${(neurons(own) / messages).toFixed(2)}${unmetered ? ` (${unmetered} calls unmetered)` : ""} | ${guard.some((c) => !c.cached) ? (neurons(guard) / (cachePath ? cases.length : messages)).toFixed(2) : "cached"} |`,
    );
  }

  if (models.length > 1 || runs > 1) {
    console.log(
      `\n| Model | ${CHAT_RULES.join(" | ")} (all runs) | All cases, per run | Good chat not posted | Problems posted | Its calls p50 / p95 | Calls past the ${DEFAULT_HEDGE_AFTER_MS} ms hedge | Failures | Its neurons per message | Guard's neurons per message |`,
    );
    console.log("|---|---|---|---|---|---|---|---|---|---|---|---|");
    for (const row of table) console.log(row);
  }
  process.exitCode = allPassed ? 0 : 1;
}
