import { describe, expect, it } from "vitest";
import { chatTabTitle } from "./chat-title";

describe("chatTabTitle", () => {
  it("names the course in its room, like the other products' titles", () => {
    expect(chatTabTitle("CMSC351")).toBe("CMSC351 chat · Terpsicle");
  });

  it("is Chat on the list", () => {
    expect(chatTabTitle(null)).toBe("Chat · Terpsicle");
  });

  it("puts the unread count first, and only when there is one", () => {
    expect(chatTabTitle("CMSC351", 3)).toBe("(3) CMSC351 chat · Terpsicle");
    expect(chatTabTitle(null, 1)).toBe("(1) Chat · Terpsicle");
    expect(chatTabTitle(null, 0)).toBe("Chat · Terpsicle");
  });
});
