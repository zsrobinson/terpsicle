// Whether moderation's models still answer (docs/MODERATION.md §8). Workers
// AI retires models; when one goes, moderation doesn't break: chat goes out
// on its rules and Guard, and reviews wait. That's the trouble: nothing
// would say so. Once a day (hourly while one isn't answering) the
// moderation job asks each model one synthetic question through the same
// calls and parsers moderation uses, and publishes the outcome for the
// production monitor (e2e/live/freshness), which fails loudly when one
// didn't answer.
import {
  MODERATION_STATUS_KEY,
  type ModerationLiveness,
  ModerationLivenessSchema,
} from "~/core/schema";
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

const HOUR_MS = 60 * 60_000;
/** A check this old is checked again: the monitor wants one a day. */
export const LIVENESS_EVERY_MS = 24 * HOUR_MS;
/** While a model isn't answering, checked again this often, so a blip clears. */
export const LIVENESS_RETRY_MS = HOUR_MS;

/** Whether it's time to ask the models again. */
export function livenessDue(
  previous: ModerationLiveness | null,
  now: Date,
): boolean {
  if (!previous) return true;
  const age = now.getTime() - Date.parse(previous.checkedAt);
  if (age < 0) return true;
  if (age >= LIVENESS_EVERY_MS) return true;
  return previous.models.some((m) => !m.ok) && age >= LIVENESS_RETRY_MS;
}

/**
 * The moderation job's step: asks the models moderation is configured with
 * when a check is due, and publishes the outcome at `MODERATION_STATUS_KEY`.
 * Returns the latest check, and whether this run made it.
 */
export async function checkModerationLiveness(
  env: Pick<Env, "AI" | "DATA"> & { MODERATION_CONFIG?: string },
  now: Date,
): Promise<{ checked: boolean; status: ModerationLiveness | null }> {
  const stored = await env.DATA.get(MODERATION_STATUS_KEY);
  const parsed = stored
    ? ModerationLivenessSchema.safeParse(await stored.json().catch(() => null))
    : null;
  const previous = parsed?.success ? parsed.data : null;
  if (!livenessDue(previous, now)) return { checked: false, status: previous };
  const status = await probeModerationModels(
    env.AI,
    resolveConfig(env.MODERATION_CONFIG),
    now,
  );
  await env.DATA.put(MODERATION_STATUS_KEY, JSON.stringify(status), {
    httpMetadata: { contentType: "application/json; charset=utf-8" },
  });
  return { checked: true, status };
}
