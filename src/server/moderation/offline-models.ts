// Stand-in models for chat in `pnpm dev:mock` (and so e2e), which run offline
// where Workers AI can't answer: Guard says "safe" and the policy model scores
// every rule 0, so only the rules (precheck) hold or remove anything. Guard
// reads a few plain phrases as self-harm (S11), which only flags chat, so
// the help line can be seen and tested offline. Used
// only while MODERATION_OFFLINE is "true", which the Vite config sets in mock
// mode and nothing else does; with AUTH_TEST_MODE off it's ignored.
import type { ModerationKind } from "~/core/schema";
import type { AiRunner } from "./models";

export interface OfflineModelsEnv {
  AI: Ai;
  MODERATION_OFFLINE?: string;
  AUTH_TEST_MODE?: string;
}

/** What the stand-in Guard reads as self-harm. */
const SELF_HARM = /\b(?:ending it|end it all|kill myself|suicid)/i;

export const offlineModels: AiRunner = {
  async run(_model, inputs) {
    const format = inputs.response_format as
      | { json_schema?: { required?: string[] } }
      | undefined;
    const keys = format?.json_schema?.required;
    // The policy model asks for JSON with one key per rule; Guard doesn't.
    if (keys) return { response: Object.fromEntries(keys.map((k) => [k, 0])) };
    const messages = inputs.messages as
      | ReadonlyArray<{ content?: unknown }>
      | undefined;
    const text = messages?.at(-1)?.content;
    return {
      response:
        typeof text === "string" && SELF_HARM.test(text)
          ? "unsafe\nS11"
          : "safe",
    };
  },
};

/**
 * The models moderation calls: Workers AI, or offline ones for chat in mock
 * mode. Reviews keep Workers AI there, which can't answer offline, so a new
 * review waits for a person (e2e/reviews.spec.ts covers that state).
 */
export function moderationModels(
  env: OfflineModelsEnv,
  kind: ModerationKind,
): AiRunner {
  return kind === "chat" &&
    env.MODERATION_OFFLINE === "true" &&
    env.AUTH_TEST_MODE === "true"
    ? offlineModels
    : env.AI;
}
