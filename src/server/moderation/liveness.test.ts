import { env } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";
import {
  MODERATION_STATUS_KEY,
  type ModerationLiveness,
  ModerationLivenessSchema,
} from "~/core/schema";
import { DEFAULT_MODERATION_CONFIG } from "./classify";
import {
  checkModerationLiveness,
  LIVENESS_EVERY_MS,
  LIVENESS_RETRY_MS,
  livenessDue,
  probeModerationModels,
} from "./liveness";
import type { AiRunner } from "./models";

const NOW = new Date("2027-02-03T13:07:00.000Z");

/** Answers like each model does when it's up. */
const up: AiRunner = {
  async run(model) {
    if (model === DEFAULT_MODERATION_CONFIG.guardModel)
      return { response: "safe" };
    return model === DEFAULT_MODERATION_CONFIG.policyModels.chat
      ? { response: { targets_person: 0, personal_info: 0, spam: 0 } }
      : {
          response: {
            academic_integrity: 0,
            targets_person: 0,
            personal_info: 0,
            misconduct_claim: 0,
            spam: 0,
            off_topic: 0,
          },
        };
  },
};

describe("probeModerationModels", () => {
  it("says every model answered, in the shape the monitor reads", async () => {
    const status = await probeModerationModels(
      up,
      DEFAULT_MODERATION_CONFIG,
      NOW,
    );
    expect(ModerationLivenessSchema.parse(status)).toEqual(status);
    expect(status.checkedAt).toBe(NOW.toISOString());
    expect(status.models).toMatchObject([
      { role: "guard", model: "@cf/meta/llama-guard-3-8b", ok: true },
      {
        role: "chat",
        model: DEFAULT_MODERATION_CONFIG.policyModels.chat,
        ok: true,
      },
      {
        role: "review",
        model: DEFAULT_MODERATION_CONFIG.policyModels.review,
        ok: true,
      },
    ]);
  });

  it("says which model didn't answer: a retired one errors", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const retired: AiRunner = {
      async run(model, inputs) {
        if (model === DEFAULT_MODERATION_CONFIG.policyModels.chat)
          throw new Error("5007: No such model");
        return up.run(model, inputs);
      },
    };
    const status = await probeModerationModels(
      retired,
      DEFAULT_MODERATION_CONFIG,
      NOW,
    );
    expect(status.models.find((m) => m.role === "chat")).toMatchObject({
      ok: false,
      failure: "error",
    });
    expect(status.models.filter((m) => m.ok)).toHaveLength(2);
  });

  it("counts an answer moderation can't parse as not answering", async () => {
    const garbled: AiRunner = {
      async run(model, inputs) {
        if (model === DEFAULT_MODERATION_CONFIG.policyModels.chat)
          return { response: "I can't help with that." };
        return up.run(model, inputs);
      },
    };
    const status = await probeModerationModels(
      garbled,
      DEFAULT_MODERATION_CONFIG,
      NOW,
    );
    expect(status.models.find((m) => m.role === "chat")).toMatchObject({
      ok: false,
      failure: "invalid-output",
    });
  });
});

describe("livenessDue", () => {
  const check = (minutesAgo: number, ok = true): ModerationLiveness => ({
    checkedAt: new Date(NOW.getTime() - minutesAgo * 60_000).toISOString(),
    models: [
      { role: "guard", model: "g", ok: true, failure: null, ms: 1 },
      { role: "chat", model: "c", ok, failure: ok ? null : "error", ms: 1 },
    ],
  });

  it("checks when there's no check yet, and once a day after", () => {
    expect(livenessDue(null, NOW)).toBe(true);
    expect(livenessDue(check(5), NOW)).toBe(false);
    expect(livenessDue(check(LIVENESS_EVERY_MS / 60_000 - 1), NOW)).toBe(false);
    expect(livenessDue(check(LIVENESS_EVERY_MS / 60_000), NOW)).toBe(true);
  });

  it("checks again hourly while a model isn't answering, so a blip clears", () => {
    expect(livenessDue(check(30, false), NOW)).toBe(false);
    expect(livenessDue(check(LIVENESS_RETRY_MS / 60_000, false), NOW)).toBe(
      true,
    );
  });

  it("checks again when the last check's time hasn't come yet", () => {
    expect(livenessDue(check(-10), NOW)).toBe(true);
  });
});

describe("checkModerationLiveness", () => {
  it("publishes a check for the monitor, then waits a day before asking again", async () => {
    const run = vi.fn(up.run);
    const binding = { run } as unknown as Ai;
    await env.DATA.delete(MODERATION_STATUS_KEY);
    const first = await checkModerationLiveness({ ...env, AI: binding }, NOW);
    expect(first.checked).toBe(true);
    expect(run).toHaveBeenCalledTimes(3);
    const stored = await env.DATA.get(MODERATION_STATUS_KEY);
    expect(
      ModerationLivenessSchema.parse(await stored?.json()).models.every(
        (m) => m.ok,
      ),
    ).toBe(true);

    const later = new Date(NOW.getTime() + 5 * 60_000);
    const second = await checkModerationLiveness(
      { ...env, AI: binding },
      later,
    );
    expect(second).toMatchObject({ checked: false });
    expect(run).toHaveBeenCalledTimes(3);
  });
});
