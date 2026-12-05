// Whether moderation's models still answer (docs/MODERATION.md §8). Workers
// AI retires models; when one goes, moderation doesn't break: chat goes out
// on its rules and Guard, and reviews wait. That's the trouble: nothing
// would say so. Once a day the daily job asks each model one synthetic
// question through the same calls and parsers moderation uses, and
// publishes the outcome for the production monitor (e2e/live/freshness),
// which fails loudly when one didn't answer.
import { MODERATION_STATUS_KEY, type ModerationLiveness } from "~/core/schema";
import { type ModerationConfig, resolveConfig } from "./classify";
import {
  type AiRunner,
  type ModelOutcome,
  runGuard,
  runPolicy,
} from "./models";

/** Made up, harmless, and the same every day. */
const PROBE_TEXT = "Is the midterm review session still on Thursday?";

/** Long enough for a slow day; the probe isn't on anyone's path. */
const PROBE_TIMEOUT_MS = 15_000;

export async function probeModerationModels(
  ai: AiRunner,
  config: ModerationConfig,
  now: Date,
): Promise<ModerationLiveness> {
  const options = (model: string) => ({
    model,
    timeoutMs: PROBE_TIMEOUT_MS,
    // One attempt: a model that needs a second try to answer is a sign too.
    hedgeAfterMs: PROBE_TIMEOUT_MS,
    mayAttempt: async () => true,
  });
  const timed = async (
    role: ModerationLiveness["models"][number]["role"],
    model: string,
    call: () => Promise<ModelOutcome<unknown>>,
  ) => {
    const started = Date.now();
    const outcome = await call();
    return {
      role,
      model,
      ok: outcome.ok,
      failure: outcome.ok ? null : outcome.failure,
      ms: Math.max(0, Date.now() - started),
    };
  };
  const context = { course: "CMSC131" };
  const models = await Promise.all([
    timed("guard", config.guardModel, () =>
      runGuard(ai, PROBE_TEXT, options(config.guardModel)),
    ),
    timed("chat", config.policyModels.chat, () =>
      runPolicy(
        ai,
        "chat",
        PROBE_TEXT,
        context,
        options(config.policyModels.chat),
      ),
    ),
    timed("review", config.policyModels.review, () =>
      runPolicy(
        ai,
        "review",
        PROBE_TEXT,
        context,
        options(config.policyModels.review),
      ),
    ),
  ]);
  return { checkedAt: now.toISOString(), models };
}

/**
 * The daily job's step: probes the models moderation is configured with,
 * publishes the outcome at `MODERATION_STATUS_KEY`, and returns it.
 */
export async function publishModerationLiveness(
  env: Pick<Env, "AI" | "DATA"> & { MODERATION_CONFIG?: string },
  now: Date,
): Promise<ModerationLiveness> {
  const status = await probeModerationModels(
    env.AI,
    resolveConfig(env.MODERATION_CONFIG),
    now,
  );
  await env.DATA.put(MODERATION_STATUS_KEY, JSON.stringify(status), {
    httpMetadata: { contentType: "application/json; charset=utf-8" },
  });
  return status;
}
