// The moderation pipeline without storage: rules first (no model), then
// Llama Guard beside the policy model (for chat, only when
// `chatPolicy: "flagged"` isn't set; then Guard or the rules must flag it
// first). Pure apart from the model calls, so scripts/moderation-eval.ts
// runs exactly this against Workers AI over REST.
//
// When a model fails, times out, answers nonsense or the daily cap is spent:
// - a review is held (nothing publishes without every check it needed), and
//   retried before the owner sees it;
// - a chat message goes out on the rules alone, with the failure logged as a
//   flag, and the moderation cron reads it again within minutes. Nobody
//   reviews chat by hand (the owner, 2026-12-05), so a check that can't run
//   must never keep a room from working.
// Chat's only outcomes are `publish` and `remove` ("not posted"): a chat
// hold has nobody to wait for.
import {
  actingPolicyLabels,
  type ChatPolicy,
  DEFAULT_CHAT_POLICY,
  decide,
  GUARD_ACTIONS,
  type GuardActions,
  guardReasons,
  isTrivialChat,
  needsPolicy,
  POLICY_THRESHOLDS,
  type PolicyThresholds,
  policyReasons,
  precheck,
} from "~/core/moderation";
import {
  type GuardAnswer,
  ModerationConfigOverridesSchema,
  type ModerationInput,
  type ModerationKind,
  type ModerationModels,
  type ModerationReason,
  type ModerationResult,
  type ModerationScores,
} from "~/core/schema";
import {
  type AiRunner,
  DEFAULT_CHAT_TIMEOUT_MS,
  DEFAULT_HEDGE_AFTER_MS,
  DEFAULT_TIMEOUT_MS,
  GUARD_MODEL,
  type ModelFailure,
  POLICY_MODELS,
  runGuard,
  runPolicy,
  runSecondLook,
} from "./models";

export interface ModerationConfig {
  guardModel: string;
  policyModels: Readonly<Record<ModerationKind, string>>;
  /** The longest one stage (Guard or policy) waits, across attempts, per kind. */
  timeoutMs: Readonly<Record<ModerationKind, number>>;
  /** When a slow attempt gets a second one racing it. */
  hedgeAfterMs: number;
  /** Per kind: chat lets self-harm talk through (decide.ts). */
  guardActions: Readonly<Record<ModerationKind, GuardActions>>;
  /** Per kind: chat's are lighter (decide.ts). */
  policyThresholds: Readonly<Record<ModerationKind, PolicyThresholds>>;
  chatPolicy: ChatPolicy;
  /** Chat asks a focused second question before harassment alone keeps a message out. */
  chatSecondLook: boolean;
}

export const DEFAULT_MODERATION_CONFIG: ModerationConfig = {
  guardModel: GUARD_MODEL,
  policyModels: POLICY_MODELS,
  timeoutMs: { review: DEFAULT_TIMEOUT_MS, chat: DEFAULT_CHAT_TIMEOUT_MS },
  hedgeAfterMs: DEFAULT_HEDGE_AFTER_MS,
  guardActions: GUARD_ACTIONS,
  policyThresholds: POLICY_THRESHOLDS,
  chatPolicy: DEFAULT_CHAT_POLICY,
  chatSecondLook: true,
};

/** The defaults with MODERATION_CONFIG's overrides; invalid overrides are ignored. */
export function resolveConfig(raw: string | undefined): ModerationConfig {
  if (!raw) return DEFAULT_MODERATION_CONFIG;
  let parsed: ReturnType<typeof ModerationConfigOverridesSchema.safeParse>;
  try {
    parsed = ModerationConfigOverridesSchema.safeParse(JSON.parse(raw));
  } catch {
    console.warn({
      moderation: "MODERATION_CONFIG isn't JSON; using defaults",
    });
    return DEFAULT_MODERATION_CONFIG;
  }
  if (!parsed.success) {
    console.warn({
      moderation: "MODERATION_CONFIG is invalid; using defaults",
      issues: parsed.error.issues.map((i) => i.message),
    });
    return DEFAULT_MODERATION_CONFIG;
  }
  const o = parsed.data;
  return {
    guardModel: o.guardModel ?? GUARD_MODEL,
    policyModels: {
      review: o.policyModels?.review ?? o.policyModel ?? POLICY_MODELS.review,
      chat: o.policyModels?.chat ?? o.policyModel ?? POLICY_MODELS.chat,
    },
    timeoutMs: {
      review: o.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      chat: o.chatTimeoutMs ?? DEFAULT_CHAT_TIMEOUT_MS,
    },
    hedgeAfterMs: o.hedgeAfterMs ?? DEFAULT_HEDGE_AFTER_MS,
    guardActions: {
      review: { ...GUARD_ACTIONS.review, ...o.guardActions },
      chat: { ...GUARD_ACTIONS.chat, ...o.guardActions },
    },
    policyThresholds: {
      review: { ...POLICY_THRESHOLDS.review, ...o.policyThresholds },
      chat: {
        ...POLICY_THRESHOLDS.chat,
        ...o.policyThresholds,
        ...o.chatPolicyThresholds,
      },
    },
    chatPolicy: o.chatPolicy ?? DEFAULT_CHAT_POLICY,
    chatSecondLook: o.chatSecondLook ?? true,
  };
}

/** A check that couldn't run: it holds a review, and only flags chat. */
const systemReason = (
  kind: ModerationKind,
  failure: ModelFailure,
): ModerationReason => ({
  code: failure === "daily-cap" ? "daily-cap" : "model-unavailable",
  source: "system",
  action: kind === "chat" ? "flag" : "hold",
});

/** Chat has nobody to hold a message for: what doesn't publish isn't posted. */
export function decisionFor(
  kind: ModerationKind,
  reasons: readonly ModerationReason[],
): ModerationResult["decision"] {
  const decision = decide(reasons);
  return kind === "chat" && decision === "hold" ? "remove" : decision;
}

export interface ClassifyDeps {
  ai: AiRunner;
  config: ModerationConfig;
  /** Called before each model call (hedges included); false means the daily cap is spent. */
  budget: () => Promise<boolean>;
}

/** The result, plus what the decision log keeps (V2 §9.4). */
export interface Classified extends ModerationResult {
  /** Llama Guard's answer; null when it didn't run or didn't answer. */
  guard: GuardAnswer | null;
  /** Wall time for the model stages, ms. */
  latencyMs: number;
}

/**
 * The decision without touching D1: rules, then the models. Exported for the
 * eval script, which runs it against Workers AI over REST.
 */
export async function classify(
  input: ModerationInput,
  deps: ClassifyDeps,
): Promise<Classified> {
  const { kind, text, context } = input;
  const { config } = deps;
  const started = performance.now();
  const reasons = precheck({ kind, text, context });
  const model: ModerationModels = { guard: null, policy: null };
  let scores: ModerationScores = {};
  let guardAnswer: GuardAnswer | null = null;
  const result = (): Classified => ({
    decision: decisionFor(kind, reasons),
    reasons,
    model,
    scores,
    guard: guardAnswer,
    latencyMs: Math.round(performance.now() - started),
  });
  // A slur or a bad length decides it; no model can change that.
  if (decide(reasons) === "remove") return result();
  // "thanks!", "same", an emoji: nothing a model could find, so no call.
  if (kind === "chat" && reasons.length === 0 && isTrivialChat(text))
    return result();

  const options = (stage: keyof ModerationModels, id: string) => ({
    model: id,
    timeoutMs: config.timeoutMs[kind],
    hedgeAfterMs: config.hedgeAfterMs,
    mayAttempt: async () => {
      const allowed = await deps.budget();
      if (allowed) model[stage] = id;
      return allowed;
    },
  });
  const guarded = () =>
    runGuard(deps.ai, text, options("guard", config.guardModel));
  const policed = () =>
    runPolicy(
      deps.ai,
      kind,
      text,
      context,
      options("policy", config.policyModels[kind]),
    );

  // When the policy model will read it anyway (every review, chat by
  // default, or chat the rules flagged), it runs beside Guard. Otherwise it
  // waits to see whether Guard flags anything.
  const policyEarly = needsPolicy(kind, reasons, config.chatPolicy)
    ? policed()
    : null;
  const guard = await guarded();
  if (guard.ok) {
    guardAnswer = guard.value;
    reasons.push(
      ...(guard.value.safe
        ? []
        : guard.value.categories.length > 0
          ? guardReasons(guard.value.categories, config.guardActions[kind])
          : [
              // Unsafe with no category: chat leaves it to the policy model.
              {
                code: "unsafe",
                source: "guard",
                action: kind === "chat" ? "flag" : "hold",
              } as const,
            ]),
    );
  } else reasons.push(systemReason(kind, guard.failure));

  if (policyEarly || needsPolicy(kind, reasons, config.chatPolicy)) {
    // Decided with Guard's reasons in, before the policy's own are added.
    const labels = actingPolicyLabels(kind, text, reasons);
    const policy = await (policyEarly ?? policed());
    if (policy.ok) {
      scores = policy.value;
      reasons.push(
        ...policyReasons(kind, scores, config.policyThresholds[kind], labels),
      );
    } else reasons.push(systemReason(kind, policy.failure));
  }

  // Chat's second look (models.ts): when targeting a person is all that
  // would keep a message out, a focused question decides. If it can't
  // answer in time, the first read stands: the model did say harassment,
  // and its author can reword it.
  const blocking = reasons.filter((r) => r.action !== "flag");
  const [only] = blocking;
  if (
    kind === "chat" &&
    config.chatSecondLook &&
    blocking.length === 1 &&
    only?.code === "targets-person" &&
    only.source === "policy"
  ) {
    // Inside chat's wait, not on top of it: what's left of it, at least a
    // half second.
    const left = config.timeoutMs.chat - (performance.now() - started);
    const look = await runSecondLook(deps.ai, text, {
      ...options("policy", config.policyModels.chat),
      timeoutMs: Math.max(500, Math.round(left)),
    });
    if (look.ok && !look.value)
      reasons[reasons.indexOf(only)] = { ...only, action: "flag" };
  }
  return result();
}
