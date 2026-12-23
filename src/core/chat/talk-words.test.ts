import { describe, expect, it } from "vitest";
import { aChatAuthor, aChatMessage } from "~/fixtures";
import { ChatReportReasonSchema } from "../schema";
import {
  CHAT_REPORT_REASON_WORDS,
  chatErrorWords,
  clockWords,
  continuesRun,
  dayWords,
  heldWords,
  messageTimeWords,
  peopleWords,
  typingWords,
  whenWords,
} from "./talk-words";

// Noon on a Friday in College Park.
const NOW = "2026-09-25T16:00:00.000Z";

describe("times", () => {
  it("names days in College Park time", () => {
    expect(dayWords("2026-09-25T13:00:00.000Z", NOW)).toBe("Today");
    // 11pm Thursday in College Park is already Friday in UTC.
    expect(dayWords("2026-09-25T03:00:00.000Z", NOW)).toBe("Yesterday");
    expect(dayWords("2026-09-22T16:00:00.000Z", NOW)).toBe("Tuesday, Sep 22");
    expect(dayWords("2026-09-01T16:00:00.000Z", NOW)).toBe("Sep 1, 2026");
  });

  it("says the time like people do", () => {
    expect(clockWords("2026-09-25T18:14:00.000Z")).toBe("2:14pm");
    expect(clockWords("2026-09-25T04:05:00.000Z")).toBe("12:05am");
    expect(whenWords("2026-09-25T18:14:00.000Z", NOW)).toBe("2:14pm");
    expect(whenWords("2026-09-24T18:14:00.000Z", NOW)).toBe("Yesterday 2:14pm");
    expect(whenWords("2026-09-22T18:14:00.000Z", NOW)).toBe("Sep 22 2:14pm");
    // Past a week, and from another year.
    expect(whenWords("2026-09-01T18:14:00.000Z", NOW)).toBe("Sep 1 2:14pm");
    expect(whenWords("2025-12-03T19:14:00.000Z", NOW)).toBe(
      "Dec 3, 2025 2:14pm",
    );
  });

  it("heads a message group as Discord does, from the time it's given", () => {
    expect(messageTimeWords("2026-09-25T08:27:00.000Z", NOW)).toBe(
      "Today at 4:27am",
    );
    expect(messageTimeWords("2026-09-24T08:27:00.000Z", NOW)).toBe(
      "Yesterday at 4:27am",
    );
    // 11pm Thursday in College Park, though Friday in UTC.
    expect(messageTimeWords("2026-09-25T03:00:00.000Z", NOW)).toBe(
      "Yesterday at 11:00pm",
    );
    expect(messageTimeWords("2026-09-22T18:14:00.000Z", NOW)).toBe(
      "Sep 22 at 2:14pm",
    );
    expect(messageTimeWords("2025-12-03T09:27:00.000Z", NOW)).toBe(
      "Dec 3, 2025 at 4:27am",
    );
    // Its own day is today, whatever the hour.
    expect(
      messageTimeWords("2026-09-25T04:30:00.000Z", "2026-09-26T03:59:00.000Z"),
    ).toBe("Today at 12:30am");
  });
});

describe("words", () => {
  it("counts people", () => {
    expect(peopleWords(1)).toBe("1 person");
    expect(peopleWords(42)).toBe("42 people");
  });

  it("says who's typing by first name", () => {
    expect(typingWords([])).toBe("");
    expect(typingWords(["Noor Haddad"])).toBe("Noor is typing…");
    expect(typingWords(["Noor Haddad", "Sam Lee"])).toBe(
      "Noor and Sam are typing…",
    );
    expect(typingWords(["A B", "C D", "E F"])).toBe("3 people are typing…");
  });

  it("tells an author why only they can see a message, in one short line", () => {
    expect(heldWords({ state: "visible" })).toBeNull();
    // Being checked looks sent: nothing says a bot is reading it.
    expect(heldWords({ state: "held", reason: "checking" })).toBeNull();
    expect(heldWords({ state: "held", reason: "flagged" })).toBe(
      "Not posted: it looks like it isn't allowed in Chat.",
    );
    // Older holds for answers read as plainly filtered.
    expect(heldWords({ state: "held", reason: "graded-work" })).toBe(
      heldWords({ state: "held", reason: "flagged" }),
    );
    expect(heldWords({ state: "held", reason: "repeat" })).toBe(
      "Not posted: you sent this to other courses in the last hour.",
    );
    expect(heldWords({ state: "held", reason: "flood" })).toContain(
      "Try again in a few minutes",
    );
    expect(heldWords({ state: "held", reason: "reported" })).toBe(
      "Hidden after reports from several people. Only you can see it.",
    );
    expect(heldWords({ state: "removed" })).toBe(
      "Taken down after review. Only you can see it.",
    );
    for (const reason of [
      "flagged",
      "graded-work",
      "repeat",
      "flood",
      "reported",
    ] as const) {
      const words = heldWords({ state: "held", reason }) ?? "";
      expect(words.length).toBeLessThanOrEqual(90);
      // Nothing waits for a person, and nothing lectures.
      expect(words).not.toMatch(/review|a person|please|edit or delete/i);
    }
  });

  it("offers only abuse as report reasons, in the menu's order", () => {
    expect(Object.values(CHAT_REPORT_REASON_WORDS)).toEqual([
      "Harassment or hate",
      "A threat",
      "Sexual content",
      "Spam",
      "Someone's private info",
      "Something else",
    ]);
    expect(Object.keys(CHAT_REPORT_REASON_WORDS)).toEqual(
      ChatReportReasonSchema.options,
    );
  });

  it("explains refusals plainly", () => {
    expect(chatErrorWords("slow-down", 30)).toBe(
      "You're sending fast. Try again in 30 seconds.",
    );
    expect(chatErrorWords("slow-down", 61)).toBe(
      "You're sending fast. Try again in 2 minutes.",
    );
    expect(chatErrorWords("slow-down", 7200)).toBe(
      "You're sending fast. Try again in 2 hours.",
    );
    expect(chatErrorWords("read-only")).toContain("read-only");
    expect(chatErrorWords("full")).toBe(
      "This message has all 12 reactions it can hold.",
    );
  });

  it("says when the owner's stop ends, on campus, and nothing about why", () => {
    expect(
      chatErrorWords("slow-down", 604_800, "2027-10-04T15:00:00.000Z"),
    ).toBe("You can't post in Chat until Oct 4.");
    // 1am UTC is still the evening before in College Park.
    expect(
      chatErrorWords("slow-down", 604_800, "2027-10-05T01:00:00.000Z"),
    ).toBe("You can't post in Chat until Oct 4.");
  });
});

describe("continuesRun", () => {
  const ada = aChatAuthor({ directoryId: "ada" });
  const first = aChatMessage({
    author: ada,
    createdAt: "2026-09-25T16:00:00.000Z",
  });
  const next = { ...first, createdAt: "2026-09-25T16:04:00.000Z" };

  it("keeps one person's messages under one name for five minutes", () => {
    expect(continuesRun(first, next)).toBe(true);
    expect(
      continuesRun(first, { ...next, createdAt: "2026-09-25T16:05:00.000Z" }),
    ).toBe(false);
  });

  it("starts again for someone else, a reply, a new day or the first message", () => {
    expect(continuesRun(undefined, next)).toBe(false);
    expect(
      continuesRun(first, {
        ...next,
        author: aChatAuthor({ directoryId: "bo" }),
      }),
    ).toBe(false);
    expect(continuesRun(first, { ...next, replyTo: first.id })).toBe(false);
    // Midnight in College Park between them.
    expect(
      continuesRun(
        { ...first, createdAt: "2026-09-25T03:59:00.000Z" },
        { ...next, createdAt: "2026-09-25T04:01:00.000Z" },
      ),
    ).toBe(false);
  });
});
