import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import {
  CHAT_FOLLOWS_KEY,
  CHAT_LAST_ROOM_KEY,
} from "~/features/chat/device-keys";
import { afterSignOut } from "./sign-out";

describe("afterSignOut", () => {
  afterEach(() => localStorage.clear());

  const usedChat = () => {
    localStorage.setItem(CHAT_FOLLOWS_KEY, '{"202701":["CMSC351"]}');
    localStorage.setItem(CHAT_LAST_ROOM_KEY, "202701:CMSC351");
  };

  it("leaves the next person on a shared computer none of your classes in Chat", async () => {
    usedChat();
    await afterSignOut({ removeLocal: true });
    expect(localStorage.getItem(CHAT_FOLLOWS_KEY)).toBeNull();
    expect(localStorage.getItem(CHAT_LAST_ROOM_KEY)).toBeNull();
  });

  it("keeps them when you only sign out", async () => {
    usedChat();
    await afterSignOut({ removeLocal: false });
    expect(localStorage.getItem(CHAT_FOLLOWS_KEY)).not.toBeNull();
  });
});
