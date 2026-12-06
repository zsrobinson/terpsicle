import { pruneSendHashes } from "~/server/chat/spam-guard";
import { checkModerationLiveness } from "~/server/moderation/liveness";
import { blankClosedSnapshots, retryHeld } from "~/server/moderation/service";
import { type Job, runJob } from "./job";

/**
 * Every 5 minutes, beside seats: screens again what a failed model call or
 * the daily cap held (so it reaches the owner only if it keeps failing, V2
 * §9.2), blanks held text 30 days after its item closed (V2 §9.4), and
 * drops chat's spam-guard rows once they're past its hour
 * (MODERATION.md §2). Once a day, and hourly while one isn't answering, it
 * checks that the moderation models still answer and publishes the outcome
 * for the production monitor (src/server/moderation/liveness.ts). Mostly
 * waiting on Workers AI, so it costs little CPU.
 */
export const runModerationJob: Job = async (context) => {
  await runJob("moderation", context, async () => {
    const retry = await retryHeld(context.env, { now: context.now });
    const blanked = await blankClosedSnapshots(context.env, context.now);
    const sendHashes = await pruneSendHashes(context.env.DB, context.now);
    // A check that can't run (R2 down) is reported; the monitor notices a
    // stale one either way.
    const liveness = await checkModerationLiveness(
      context.env,
      context.now,
    ).catch(() => null);
    const down = liveness?.checked
      ? (liveness.status?.models.filter((m) => !m.ok) ?? [])
      : [];
    return {
      counts: {
        ...retry,
        blanked,
        sendHashes,
        modelsChecked: liveness?.checked ? 1 : 0,
        modelsDown: down.length,
      },
      errors: [
        ...(liveness ? [] : ["model check: couldn't run"]),
        ...down.map(
          (m) => `model didn't answer: ${m.role} ${m.model} (${m.failure})`,
        ),
      ],
    };
  });
};
