import { describe, expect, it } from "vitest";
import { ChatMessageIdSchema, type ModerationReason } from "../schema";
import { chatMessageId, chatModeration } from "./messages";

describe("chatMessageId", () => {
  it("is a 26-character ULID that sorts by time", () => {
    const random = new Uint8Array(10).fill(255);
    const a = chatMessageId(Date.parse("2026-10-01T15:00:00.000Z"), random);
    const b = chatMessageId(
      Date.parse("2026-10-01T15:00:00.001Z"),
      new Uint8Array(10),
    );
    expect(a).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(ChatMessageIdSchema.safeParse(a).success).toBe(true);
    expect(a < b).toBe(true);
    expect(b.slice(10)).toBe("0".repeat(16));
    expect(a.slice(10)).toBe("Z".repeat(16));
  });

  it("encodes the time like the ULID spec", () => {
    // The spec's example timestamp, 1469918176385 → 01ARYZ6S41.
    expect(chatMessageId(1469918176385, new Uint8Array(10)).slice(0, 10)).toBe(
      "01ARYZ6S41",
    );
  });
});

const reason = (
  code: ModerationReason["code"],
  action: ModerationReason["action"],
  source: ModerationReason["source"] = "rules",
): ModerationReason => ({ code, action, source });

describe("chatModeration", () => {
  it("publishes what passes", () => {
    expect(chatModeration("publish", [])).toEqual({ state: "visible" });
    // Posted on the rules alone while the models were down: still visible.
    expect(
      chatModeration("publish", [
        reason("model-unavailable", "flag", "system"),
      ]),
    ).toEqual({ state: "visible" });
  });

  it("filters what the rules or the models stop: only its author sees it", () => {
    const filtered = { state: "held", reason: "flagged" };
    expect(chatModeration("remove", [reason("slur", "remove")])).toEqual(
      filtered,
    );
    expect(chatModeration("remove", [reason("hate", "hold", "guard")])).toEqual(
      filtered,
    );
    // An older hold (from before nobody reviewed chat) reads the same.
    expect(
      chatModeration("hold", [reason("targets-person", "hold", "policy")]),
    ).toEqual(filtered);
    // The owner's Undo puts it back as it was.
    expect(chatModeration("hold", [reason("undo", "hold", "admin")])).toEqual(
      filtered,
    );
  });

  it("removes only what the owner removes", () => {
    expect(
      chatModeration("remove", [reason("admin", "remove", "admin")]),
    ).toEqual({ state: "removed" });
  });
});
