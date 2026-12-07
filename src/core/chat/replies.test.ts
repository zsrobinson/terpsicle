import { describe, expect, it } from "vitest";
import { CHAT_REPLY_PREVIEW_MAX, ReplyPreviewSchema } from "../schema";
import {
  REPLY_UNAVAILABLE_WORDS,
  replyPreview,
  replyQuoteLabel,
  unavailablePreview,
} from "./replies";

describe("replyPreview", () => {
  it("quotes the original on one line, cut to fit", () => {
    const quote = replyPreview({
      id: "msg-0000001",
      authorName: " Noor Haddad ",
      text: `line one\n\nline two ${"word ".repeat(60)}`,
      shown: true,
    });
    expect(quote.authorName).toBe("Noor Haddad");
    expect(quote.text.startsWith("line one line two word")).toBe(true);
    expect(quote.text.length).toBeLessThanOrEqual(CHAT_REPLY_PREVIEW_MAX);
    expect(quote.text.endsWith("…")).toBe(true);
    expect(ReplyPreviewSchema.parse(quote)).toEqual(quote);
  });

  it("shows nothing of an original that isn't up for everyone", () => {
    const quote = replyPreview({
      id: "msg-0000001",
      authorName: "Noor Haddad",
      text: "held words",
      shown: false,
    });
    expect(quote).toEqual(unavailablePreview("msg-0000001"));
    expect(quote).toEqual({
      id: "msg-0000001",
      authorName: "",
      text: "",
      deleted: true,
    });
    // A tombstone has no text either.
    expect(
      replyPreview({
        id: "msg-0000001",
        authorName: "Noor Haddad",
        text: "",
        shown: true,
      }).deleted,
    ).toBe(true);
    expect(ReplyPreviewSchema.parse(quote)).toEqual(quote);
  });

  it("refuses a quote that would show a deleted original's name or words", () => {
    expect(
      ReplyPreviewSchema.safeParse({
        id: "msg-0000001",
        authorName: "Noor Haddad",
        text: "",
        deleted: true,
      }).success,
    ).toBe(false);
  });

  it("names the jump for a screen reader", () => {
    expect(
      replyQuoteLabel({
        id: "msg-0000001",
        authorName: "Noor Haddad",
        text: "see you at 3",
        deleted: false,
      }),
    ).toBe("Jump to Noor Haddad's message: see you at 3");
    expect(REPLY_UNAVAILABLE_WORDS).toBe("Original message was deleted");
  });
});
