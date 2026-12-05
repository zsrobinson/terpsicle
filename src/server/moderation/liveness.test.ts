import { describe, expect, it, vi } from "vitest";
import { ModerationLivenessSchema } from "~/core/schema";
import { DEFAULT_MODERATION_CONFIG } from "./classify";
import { probeModerationModels } from "./liveness";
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
