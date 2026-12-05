// Mock mode's stand-in models: they let every ordinary chat message through,
// and read a few phrases as self-harm so the help line shows offline.
import { describe, expect, it } from "vitest";
import { offersHelpLine } from "~/core/chat";
import { classify, DEFAULT_MODERATION_CONFIG } from "./classify";
import { offlineModels } from "./offline-models";

const screen = (text: string) =>
  classify(
    { kind: "chat", text, context: { targetId: "t1", course: "CMSC351" } },
    {
      ai: offlineModels,
      config: DEFAULT_MODERATION_CONFIG,
      budget: async () => true,
    },
  );

describe("offlineModels", () => {
  it("posts an ordinary message with nothing to say about it", async () => {
    const result = await screen("is the midterm open book?");
    expect(result.decision).toBe("publish");
    expect(result.reasons).toEqual([]);
  });

  it("reads self-harm in a few phrases: posted, with the help line's cue", async () => {
    const result = await screen(
      "honestly I've been thinking about ending it after finals",
    );
    expect(result.decision).toBe("publish");
    expect(result.reasons).toEqual([
      { code: "self-harm", source: "guard", action: "flag", category: "S11" },
    ]);
    expect(offersHelpLine(result.decision, result.reasons)).toBe(true);
  });
});
