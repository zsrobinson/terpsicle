import { describe, expect, it } from "vitest";
import type { ModerationReason } from "../schema";
import {
  authorStopUntil,
  decisionCursor,
  fillDays,
  HELD_SHARE_TARGET,
  heldShare,
  markedSegments,
  parseChatMessageRef,
  parseDecisionCursor,
  suggestedRemoveReason,
  waitedFor,
} from "./admin";

const NOW = new Date("2027-01-10T12:00:00.000Z");

const rule = (span: [number, number]): ModerationReason => ({
  code: "email",
  source: "rules",
  action: "hold",
  span,
});

describe("heldShare", () => {
  it("is held over everything decided that day", () => {
    expect(
      heldShare({ day: "2027-01-10", allowed: 18, held: 1, rejected: 1 }),
    ).toBe(0.05);
    expect(HELD_SHARE_TARGET).toBe(0.05);
  });

  it("is null on a day with nothing to share", () => {
    expect(
      heldShare({ day: "2027-01-10", allowed: 0, held: 0, rejected: 0 }),
    ).toBeNull();
  });
});

describe("fillDays", () => {
  it("lists every day back from today, newest first, zero when quiet", () => {
    const days = fillDays(
      [{ day: "2027-01-08", allowed: 3, held: 1, rejected: 0 }],
      NOW,
      4,
    );
    expect(days.map((d) => d.day)).toEqual([
      "2027-01-10",
      "2027-01-09",
      "2027-01-08",
      "2027-01-07",
    ]);
    expect(days[2]).toEqual({
      day: "2027-01-08",
      allowed: 3,
      held: 1,
      rejected: 0,
    });
    expect(days[0]).toEqual({
      day: "2027-01-10",
      allowed: 0,
      held: 0,
      rejected: 0,
    });
  });

  it("uses UTC days, like the daily cap", () => {
    const lateEvening = new Date("2027-01-10T23:59:59.000Z");
    expect(fillDays([], lateEvening, 1)[0]?.day).toBe("2027-01-10");
  });
});

describe("the decision cursor", () => {
  it("round-trips a row's time and id", () => {
    const row = {
      createdAt: "2027-01-10T12:00:00.000Z",
      id: "a_b-c".padEnd(22, "x"),
    };
    const cursor = decisionCursor(row);
    expect(cursor).toBe(`2027-01-10T12:00:00.000Z~${row.id}`);
    expect(parseDecisionCursor(cursor)).toEqual(row);
  });
});

describe("markedSegments", () => {
  const text = "mail me at a@b.co or call 301-555-0100";

  it("marks the characters each rule matched", () => {
    expect(markedSegments(text, [rule([11, 17]), rule([26, 38])])).toEqual([
      { text: "mail me at ", marked: false },
      { text: "a@b.co", marked: true },
      { text: " or call ", marked: false },
      { text: "301-555-0100", marked: true },
    ]);
  });

  it("merges overlapping spans and clips ones past the end", () => {
    expect(markedSegments("abcdef", [rule([3, 99]), rule([1, 4])])).toEqual([
      { text: "a", marked: false },
      { text: "bcdef", marked: true },
    ]);
  });

  it("leaves text without spans whole, and ignores empty spans", () => {
    const guard: ModerationReason = {
      code: "hate",
      source: "guard",
      action: "hold",
      category: "S10",
    };
    expect(markedSegments("hello", [guard, rule([2, 2])])).toEqual([
      { text: "hello", marked: false },
    ]);
    expect(markedSegments("", [rule([0, 3])])).toEqual([]);
  });
});

describe("suggestedRemoveReason", () => {
  it("goes by what readers reported, and puts a reported threat first", () => {
    expect(
      suggestedRemoveReason([
        {
          code: "reported",
          source: "reports",
          action: "flag",
          report: "names-a-student",
        },
      ]),
    ).toBe("targets-person");
    expect(
      suggestedRemoveReason([
        { code: "spam", source: "policy", action: "hold", score: 0.7 },
        {
          code: "reported",
          source: "reports",
          action: "flag",
          report: "threat",
        },
      ]),
    ).toBe("threat");
    expect(
      suggestedRemoveReason([
        {
          code: "reported",
          source: "reports",
          action: "hold",
          report: "other",
        },
      ]),
    ).toBe("other");
  });

  it("offers the reason that fits what held it", () => {
    expect(suggestedRemoveReason([rule([0, 3])])).toBe("personal-info");
    expect(
      suggestedRemoveReason([
        { code: "spam", source: "policy", action: "hold", score: 0.7 },
      ]),
    ).toBe("spam");
  });

  it("puts urgent reasons first, then holds before flags", () => {
    expect(
      suggestedRemoveReason([
        { code: "spam", source: "policy", action: "hold", score: 0.7 },
        { code: "violence", source: "guard", action: "hold", category: "S1" },
      ]),
    ).toBe("threat");
    expect(
      suggestedRemoveReason([
        { code: "insult", source: "rules", action: "flag", span: [0, 4] },
        {
          code: "academic-integrity",
          source: "policy",
          action: "hold",
          score: 0.9,
        },
      ]),
    ).toBe("academic-integrity");
  });

  it("falls back to other when nothing fits", () => {
    expect(
      suggestedRemoveReason([
        { code: "model-unavailable", source: "system", action: "hold" },
      ]),
    ).toBe("other");
    expect(suggestedRemoveReason([])).toBe("other");
  });
});

describe("waitedFor", () => {
  const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

  it("says how long in whole words, in its largest unit", () => {
    expect(waitedFor(ago(20_000), NOW)).toBe("less than a minute");
    expect(waitedFor(ago(60_000), NOW)).toBe("1 minute");
    expect(waitedFor(ago(12 * 60_000), NOW)).toBe("12 minutes");
    expect(waitedFor(ago(3 * 3_600_000), NOW)).toBe("3 hours");
    expect(waitedFor(ago(47 * 3_600_000), NOW)).toBe("1 day");
    expect(waitedFor(ago(5 * 86_400_000), NOW)).toBe("5 days");
  });

  it("never goes negative on a clock that's slightly behind", () => {
    expect(waitedFor(ago(-60_000), NOW)).toBe("less than a minute");
  });
});

describe("authorStopUntil", () => {
  it("stops review writers for 30 days and chat posters for 7 (V2 §10)", () => {
    expect(authorStopUntil("review", NOW)).toBe("2027-02-09T12:00:00.000Z");
    expect(authorStopUntil("chat", NOW)).toBe("2027-01-17T12:00:00.000Z");
  });
});

describe("parseChatMessageRef", () => {
  const found = {
    termId: "202701",
    courseCode: "CMSC351",
    messageId: "01JABCDEFGHJKMNPQRSTVWXYZ0",
  };

  it("reads a ref from the decision log", () => {
    expect(
      parseChatMessageRef("  202701:CMSC351:01JABCDEFGHJKMNPQRSTVWXYZ0 \n"),
    ).toEqual(found);
  });

  it("reads a message link from Chat, on any host, which leaves the term to Chat", () => {
    for (const link of [
      "https://terpsicle.com/chat/CMSC351/0101?message=01JABCDEFGHJKMNPQRSTVWXYZ0",
      "https://terpsicle.com/chat/CMSC351/0101?thread=01JABCDEFGHJKMNPQRSTVWXYZ0",
      "http://localhost:3000/chat/CMSC351/everyone?thread=01JABCDEFGHJKMNPQRSTVWXYZ0",
    ])
      expect(parseChatMessageRef(link), link).toEqual({
        ...found,
        termId: null,
      });
  });

  it("reads an older link, which named the term", () => {
    for (const link of [
      "https://terpsicle.com/chat?term=202701&course=CMSC351&room=202701%3ACMSC351&thread=01JABCDEFGHJKMNPQRSTVWXYZ0",
      "http://localhost:3000/chat?thread=01JABCDEFGHJKMNPQRSTVWXYZ0&course=CMSC351&term=202701",
      "/chat?term=202701&course=CMSC351&thread=01JABCDEFGHJKMNPQRSTVWXYZ0",
      // The term left out; the room still names it.
      "http://localhost:3706/chat?course=CMSC351&room=202701%3ACMSC351%3A0101&thread=01JABCDEFGHJKMNPQRSTVWXYZ0",
    ])
      expect(parseChatMessageRef(link), link).toEqual(found);
  });

  it("refuses anything that doesn't name one message", () => {
    for (const text of [
      "",
      "hello",
      "202701:CMSC351",
      "202701:cmsc351:01JABCDEFGHJKMNPQRSTVWXYZ0",
      "202701:CMSC351:short",
      "https://terpsicle.com/chat?term=202701&course=CMSC351",
      "https://terpsicle.com/chat/CMSC351/0101",
      "https://terpsicle.com/reviews?term=202701&course=CMSC351&thread=01JABCDEFGHJKMNPQRSTVWXYZ0",
      "http://[::1",
    ])
      expect(parseChatMessageRef(text), text).toBeNull();
  });
});
