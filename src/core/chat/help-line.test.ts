import { describe, expect, it } from "vitest";
import type { ModerationReason } from "../schema";
import {
  HELP_LINE_STRETCH_MS,
  HELP_LINE_TEXT,
  helpLineDue,
  offersHelpLine,
} from "./help-line";

const selfHarm: ModerationReason = {
  code: "self-harm",
  source: "guard",
  action: "flag",
  category: "S11",
};

describe("offersHelpLine", () => {
  it("offers it when Guard read self-harm in a message that went up", () => {
    expect(offersHelpLine("publish", [selfHarm])).toBe(true);
    expect(
      offersHelpLine("publish", [
        { code: "model-unavailable", source: "system", action: "flag" },
        selfHarm,
      ]),
    ).toBe(true);
  });

  it("never for a message that wasn't posted: it already has its own line", () => {
    expect(
      offersHelpLine("remove", [
        selfHarm,
        { code: "slur", source: "rules", action: "remove" },
      ]),
    ).toBe(false);
  });

  it("never without Guard's self-harm read", () => {
    expect(offersHelpLine("publish", [])).toBe(false);
    expect(
      offersHelpLine("publish", [
        { code: "violence", source: "guard", action: "flag", category: "S1" },
      ]),
    ).toBe(false);
    // Only Guard says self-harm; nothing else is read as it.
    expect(
      offersHelpLine("publish", [
        { code: "self-harm", source: "rules", action: "flag" },
      ]),
    ).toBe(false);
  });
});

describe("helpLineDue", () => {
  const now = Date.UTC(2027, 1, 3, 2);

  it("shows the first time", () => {
    expect(helpLineDue(null, now)).toBe(true);
  });

  it("shows once per stretch: not again while the talk goes on", () => {
    expect(helpLineDue(now - 60_000, now)).toBe(false);
    expect(helpLineDue(now - HELP_LINE_STRETCH_MS + 1, now)).toBe(false);
  });

  it("never holds it back for a time that hasn't come (a clock set back)", () => {
    expect(helpLineDue(now + 60_000, now)).toBe(true);
  });

  it("shows again once a stretch has ended", () => {
    expect(helpLineDue(now - HELP_LINE_STRETCH_MS, now)).toBe(true);
    expect(helpLineDue(now - 24 * 60 * 60_000, now)).toBe(true);
  });
});

describe("HELP_LINE_TEXT", () => {
  it("says where to get help, in the US, and that only you see it", () => {
    expect(HELP_LINE_TEXT).toBe(
      "If you're going through something hard, in the US you can call or text 988, the Suicide & Crisis Lifeline, any time, or reach out to UMD's Counseling Center. Only you see this.",
    );
  });
});
