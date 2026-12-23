import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { aPlan } from "~/fixtures";
import { TerpsicleDb } from "~/state/db";
import { afterSignOut } from "./sign-out";

// Signing out on a page without the scheduler (Settings, Chat), against the
// browser's own database.

let db: TerpsicleDb;

beforeEach(async () => {
  db = new TerpsicleDb();
  await db.plans.put(aPlan());
});
afterEach(async () => {
  db.close();
  await db.delete();
  localStorage.clear();
});

describe("signing out", () => {
  it("and removing takes the plans", async () => {
    await afterSignOut({ removeLocal: true });
    expect(await db.plans.count()).toBe(0);
  });

  it("alone leaves them", async () => {
    await afterSignOut({ removeLocal: false });
    expect(await db.plans.count()).toBe(1);
  });
});
