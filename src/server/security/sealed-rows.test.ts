// Push devices and seat watches sealed with their account's key (0027,
// docs/DATA.md §7.7): what's stored says neither the endpoint nor the
// section, every read opens them, a second account can still take a device
// over, and rows saved before sealing stay readable until the daily job
// seals them in place, without losing any.
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { findTestUser } from "~/core/auth";
import { fixtureTermId } from "~/fixtures";
import {
  getWatch,
  insertWatch,
  listWatches,
  sealLegacyWatches,
  watchesInTerm,
} from "../alerts/store";
import { upsertUser } from "../auth/store";
import {
  deleteByEndpoint,
  endpointHash,
  saveSubscription,
  sealLegacySubscriptions,
  subscriptionsOf,
} from "../push/store";
import { accountKeyPath, userDataForJob } from "./user-keys";

const now = new Date("2026-12-05T15:00:00.000Z");
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/sealed-device";
const SECTION = "CMSC351-0101";
const keys = () => userDataForJob(env);

beforeEach(async () => {
  await env.DB.batch(
    ["seat_watches", "seat_alert_sends", "push_subscriptions", "users"].map(
      (t) => env.DB.prepare(`DELETE FROM ${t}`),
    ),
  );
  for (const id of ["tstudent", "tclassmate"]) {
    const user = findTestUser(id);
    if (!user) throw new Error(`no test user ${id}`);
    await upsertUser(env.DB, user.identity, now);
    await env.USER_KEYS.delete(accountKeyPath(id));
  }
});

const device = (userId: string, endpoint = ENDPOINT) =>
  saveSubscription(keys(), {
    userId,
    endpoint,
    p256dh: "BPublicKeyOfTheDevice",
    auth: "authSecretOfDevice",
    label: "Pixel · Chrome",
    now,
  });

const storedDevices = () =>
  env.DB.prepare("SELECT * FROM push_subscriptions ORDER BY id").all<
    Record<string, unknown>
  >();

describe("push devices", () => {
  it("stores neither the endpoint nor its keys, and opens both to send", async () => {
    await device("tstudent");
    const [row] = (await storedDevices()).results;
    expect(row?.endpoint).toBe(await endpointHash(ENDPOINT));
    expect(row?.p256dh).toBe("");
    expect(row?.auth).toBe("");
    expect(String(row?.sealed)).toMatch(/^v1\.acct\./);
    expect(JSON.stringify(row)).not.toContain("fcm.googleapis.com");
    expect(JSON.stringify(row)).not.toContain("authSecretOfDevice");
    const [opened] = await subscriptionsOf(keys(), "tstudent");
    expect(opened).toMatchObject({
      endpoint: ENDPOINT,
      p256dh: "BPublicKeyOfTheDevice",
      auth: "authSecretOfDevice",
      user_agent_label: "Pixel · Chrome",
    });
  });

  it("lets a second account take the device over, sealed with its key", async () => {
    await device("tstudent");
    await device("tclassmate");
    expect(await subscriptionsOf(keys(), "tstudent")).toEqual([]);
    const [taken] = await subscriptionsOf(keys(), "tclassmate");
    expect(taken?.endpoint).toBe(ENDPOINT);
    expect((await storedDevices()).results).toHaveLength(1);
  });

  it("forgets a device by its endpoint", async () => {
    await device("tstudent");
    expect(await deleteByEndpoint(env.DB, "tclassmate", ENDPOINT)).toBe(false);
    expect(await deleteByEndpoint(env.DB, "tstudent", ENDPOINT)).toBe(true);
    expect((await storedDevices()).results).toEqual([]);
  });

  it("leaves out a device whose account key is gone, without failing", async () => {
    await device("tstudent");
    await env.USER_KEYS.delete(accountKeyPath("tstudent"));
    expect(await subscriptionsOf(keys(), "tstudent")).toEqual([]);
  });

  it("reads a device saved before sealing, then seals it in place", async () => {
    await env.DB.prepare(
      `INSERT INTO push_subscriptions
         (id, user_id, endpoint, p256dh, auth, user_agent_label, created_at, last_success_at)
       VALUES ('old', 'tstudent', ?1, 'BOld', 'authOld', 'iPhone · Safari', ?2, ?2)`,
    )
      .bind(ENDPOINT, now.toISOString())
      .run();
    expect(await subscriptionsOf(keys(), "tstudent")).toMatchObject([
      { id: "old", endpoint: ENDPOINT, p256dh: "BOld", auth: "authOld" },
    ]);
    expect(await sealLegacySubscriptions(keys())).toEqual({
      sealed: 1,
      left: 0,
    });
    const [row] = (await storedDevices()).results;
    expect(row).toMatchObject({
      id: "old",
      endpoint: await endpointHash(ENDPOINT),
      p256dh: "",
      last_success_at: now.toISOString(),
    });
    expect(await subscriptionsOf(keys(), "tstudent")).toMatchObject([
      { id: "old", endpoint: ENDPOINT, p256dh: "BOld", auth: "authOld" },
    ]);
    expect(await sealLegacySubscriptions(keys())).toEqual({
      sealed: 0,
      left: 0,
    });
  });

  it("seals an old row when its device is saved again, by whichever account", async () => {
    const old = (user: string) =>
      env.DB.prepare(
        `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, created_at)
         VALUES ('old', ?1, ?2, 'BOld', 'authOld', ?3)`,
      )
        .bind(user, ENDPOINT, now.toISOString())
        .run();
    await old("tstudent");
    await device("tstudent");
    expect((await subscriptionsOf(keys(), "tstudent"))[0]).toMatchObject({
      id: "old",
      p256dh: "BPublicKeyOfTheDevice",
    });
    await env.DB.prepare("DELETE FROM push_subscriptions").run();
    await old("tstudent");
    await device("tclassmate");
    expect(await subscriptionsOf(keys(), "tstudent")).toEqual([]);
    expect(await subscriptionsOf(keys(), "tclassmate")).toHaveLength(1);
    expect((await storedDevices()).results).toHaveLength(1);
  });
});

const watch = (userId: string, sectionKey = SECTION) =>
  insertWatch(keys(), {
    user_id: userId,
    term_id: fixtureTermId,
    section_key: sectionKey,
    created_at: now.toISOString(),
    last_open: 0,
  });

const storedWatches = () =>
  env.DB.prepare(
    "SELECT * FROM seat_watches ORDER BY user_id, section_key",
  ).all<Record<string, unknown>>();

describe("seat watches", () => {
  it("stores a blind index and the sealed section, one watch per section", async () => {
    expect(await watch("tstudent")).toBe(true);
    expect(await watch("tstudent")).toBe(false);
    await watch("tclassmate");
    const rows = (await storedWatches()).results;
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(String(row.section_key)).toMatch(/^i1\.[A-Za-z0-9_-]{43}$/);
      expect(String(row.sealed)).toMatch(/^v1\.acct\./);
      expect(JSON.stringify(row)).not.toContain("CMSC351");
    }
    // Two people watching one section can't be matched up by the table.
    expect(rows[0]?.section_key).not.toBe(rows[1]?.section_key);
    const found = await getWatch(keys(), "tstudent", fixtureTermId, SECTION);
    expect(found).toMatchObject({
      section_key: SECTION,
      stored_key: rows.find((r) => r.user_id === "tstudent")?.section_key,
    });
    expect(
      (await listWatches(keys(), "tstudent")).map((w) => w.section_key),
    ).toEqual([SECTION]);
    expect(
      (await watchesInTerm(keys(), fixtureTermId)).map((w) => [
        w.user_id,
        w.section_key,
      ]),
    ).toEqual(
      expect.arrayContaining([
        ["tstudent", SECTION],
        ["tclassmate", SECTION],
      ]),
    );
  });

  it("reads a watch saved before sealing, then seals it and its sends", async () => {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO seat_watches (user_id, term_id, section_key, created_at, last_open)
         VALUES ('tstudent', ?1, ?2, ?3, 0)`,
      ).bind(fixtureTermId, SECTION, now.toISOString()),
      env.DB.prepare(
        `INSERT INTO seat_alert_sends
           (user_id, term_id, section_key, channel, dedupe_key, status, sent_at)
         VALUES ('tstudent', ?1, ?2, 'email', 'k', 'sent', ?3)`,
      ).bind(fixtureTermId, SECTION, now.toISOString()),
    ]);
    expect(
      await getWatch(keys(), "tstudent", fixtureTermId, SECTION),
    ).toMatchObject({ section_key: SECTION, stored_key: SECTION });
    // Watching it again finds the old one, rather than adding a second.
    expect(await listWatches(keys(), "tstudent")).toHaveLength(1);
    expect(await sealLegacyWatches(keys())).toEqual({ sealed: 1, left: 0 });
    const [row] = (await storedWatches()).results;
    expect(String(row?.section_key)).toMatch(/^i1\./);
    const send = await env.DB.prepare(
      "SELECT section_key FROM seat_alert_sends",
    ).first<{ section_key: string }>();
    expect(send?.section_key).toBe(row?.section_key);
    expect(
      (await listWatches(keys(), "tstudent")).map((w) => w.section_key),
    ).toEqual([SECTION]);
  });

  it("drops an old plain watch that's been watched again, sealed", async () => {
    await watch("tstudent");
    await env.DB.prepare(
      `INSERT INTO seat_watches (user_id, term_id, section_key, created_at, last_open)
       VALUES ('tstudent', ?1, ?2, ?3, 0)`,
    )
      .bind(fixtureTermId, SECTION, now.toISOString())
      .run();
    expect(await sealLegacyWatches(keys())).toEqual({ sealed: 0, left: 0 });
    expect((await storedWatches()).results).toHaveLength(1);
  });
});
