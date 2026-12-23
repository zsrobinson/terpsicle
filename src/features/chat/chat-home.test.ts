import { afterEach, expect, it } from "vitest";
import type { MeResult } from "~/core/schema";
import {
  FLAGS_OFF,
  setAccountQueryClient,
  useAccount,
} from "~/features/auth/account-store";
import { meKey } from "~/features/auth/me-query";
import { aPlan } from "~/fixtures";
import { CHAT_FOLLOWS_KEY } from "~/lib/chat-device-keys";
import { createTestQueryClient } from "~/state/query/testing";
import {
  cachedSynced,
  changeFollows,
  connectChatData,
  useChatHome,
} from "./chat-home";
import { chatKeys } from "./queries";

// Chat's list while the account changes under it: another tab signs out,
// and someone else in, with Chat open here.

const signedIn = (id: string): MeResult => ({
  status: "signed-in",
  flags: { ...FLAGS_OFF, chat: "on" },
  user: {
    id,
    name: "Testudo Terrapin",
    email: `${id}@terpmail.umd.edu`,
    isAdmin: false,
    createdAt: "2026-10-01T15:00:00.000Z",
  },
  pushPublicKey: null,
});

afterEach(() => {
  localStorage.clear();
});

it("starts over for the next account, and never writes the last one's list for it", () => {
  const client = createTestQueryClient();
  setAccountQueryClient(client);
  connectChatData(client);
  client.setQueryData(meKey, signedIn("first"));
  client.setQueryData(chatKeys.synced, { plans: [aPlan()], settings: null });
  changeFollows("202701", (codes) => [...codes, "CMSC351"]);

  client.setQueryData(meKey, { status: "signed-out", flags: FLAGS_OFF });
  expect(useChatHome.getState().follows).toEqual({});
  expect(cachedSynced().plans).toEqual([]);

  client.setQueryData(meKey, signedIn("second"));
  expect(useAccount.getState().user?.id).toBe("second");
  changeFollows("202701", (codes) => [...codes, "STAT400"]);
  expect(JSON.parse(localStorage.getItem(CHAT_FOLLOWS_KEY) ?? "null")).toEqual({
    "202701": ["STAT400"],
  });
});
