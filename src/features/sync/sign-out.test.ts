import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  CHAT_FOLLOWS_KEY,
  CHAT_LAST_ROOM_KEY,
} from "~/features/chat/device-keys";
import { aPlan } from "~/fixtures";
import { TerpsicleDb } from "~/state/db";
import { afterSignOut } from "./sign-out";

// Signing out on a page without the scheduler (Settings, Chat), against the
// browser's own database.

const KEPT = [CHAT_FOLLOWS_KEY, CHAT_LAST_ROOM_KEY];

let db: TerpsicleDb;

beforeEach(async () => {
  db = new TerpsicleDb();
  await db.plans.put(aPlan());
  localStorage.setItem(CHAT_FOLLOWS_KEY, '{"202701":["CMSC351"]}');
  localStorage.setItem(CHAT_LAST_ROOM_KEY, "202701:CMSC351");
});
afterEach(async () => {
  db.close();
  await db.delete();
  localStorage.clear();
});

describe("signing out", () => {
  it("and removing takes the courses Chat keeps here too", async () => {
    await afterSignOut({ removeLocal: true });
    expect(await db.plans.count()).toBe(0);
    expect(KEPT.map((key) => localStorage.getItem(key))).toEqual([null, null]);
  });

  it("alone leaves them with the plans", async () => {
    await afterSignOut({ removeLocal: false });
    expect(await db.plans.count()).toBe(1);
    for (const key of KEPT) expect(localStorage.getItem(key)).not.toBeNull();
  });
});
