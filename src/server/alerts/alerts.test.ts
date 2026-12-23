// Seat watches end to end through the real router, D1 and R2 (BUILD.md §5):
// watch, list and stop as a signed-in person; the seats cron's email when a
// watched section reopens, with its dedupe, cooldown and daily cap; the
// emails' one-click stop; and the daily job ending past terms' watches.
// Email goes to a mock EMAIL binding.
import { env } from "cloudflare:workers";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { findTestUser } from "~/core/auth";
import {
  decryptPushPayload,
  exportPublicKey,
  generateKeyPair,
  toBase64url,
} from "~/core/push";
import {
  manifestKey,
  SEAT_WATCH_MAX_PER_USER,
  type SeatsFile,
  SeatUnwatchResultSchema,
  SeatWatchListResultSchema,
  SeatWatchResultSchema,
  seatsKey,
  TERMS_KEY,
  TermsFileSchema,
} from "~/core/schema";
import { DEFAULT_NOTIFICATION_SETTINGS } from "~/core/schema/notifications";
import {
  archivedFixtureTermId,
  buildMockDataFiles,
  fixtureTermId,
  mockSeats,
} from "~/fixtures";
import { runDailyJob } from "~/jobs/daily";
import { type ApiEnv, handleApi } from "../api/router";
import { startSession } from "../auth/session";
import { upsertUser } from "../auth/store";
import { writeSettings } from "../notifications/store";
import { TEST_VAPID_KEYS } from "../push/config";
import { saveSubscription } from "../push/store";
import { payloadOf } from "../push/testing";
import { userDataForJob } from "../security/user-keys";
import { ALERT_RETRY, notifySeatChanges, retrySeatAlerts } from "./notify";
import { endPastTermWatches, oneClickStopUrl } from "./service";

const ORIGIN = "https://terpsicle.com";
const SECTION = "CMSC351-0101"; // Full in the mock seats: [0, 120, 14, null].
const OTHER = "AAAS100-0101"; // Full too.

type Sent = {
  to: string;
  subject: string;
  text: string;
  html: string;
  headers?: Record<string, string>;
};

function makeEnv(overrides: Partial<ApiEnv> = {}) {
  const sent: Sent[] = [];
  const binding = {
    send: vi.fn(async (message: Sent) => {
      sent.push(message);
      return { messageId: `msg-${sent.length}` };
    }),
  };
  const testEnv: ApiEnv = {
    ...env,
    SEAT_ALERTS_ENABLED: "true",
    EMAIL: binding as unknown as SendEmail,
    ...overrides,
  };
  return { testEnv, sent };
}

let clock = Date.parse("2026-10-01T15:00:00.000Z");
const now = () => new Date(clock);
const tick = (minutes: number) => {
  clock += minutes * 60_000;
};

beforeAll(async () => {
  // The mock catalog, exactly as the jobs would publish it.
  for (const [key, bytes] of await buildMockDataFiles())
    if (key.startsWith("catalog/")) await env.DATA.put(key, bytes);
});

beforeEach(async () => {
  clock = Date.parse("2026-10-01T15:00:00.000Z");
  await env.DB.batch(
    [
      "seat_watches",
      "seat_alert_sends",
      "notifications",
      "notification_deliveries",
      "notification_settings",
      "push_subscriptions",
      "counters",
      "sessions",
      "users",
    ].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
  );
});

/** A signed-in browser for one of TEST_USERS. */
async function signIn(userId: string, testEnv: ApiEnv) {
  const user = findTestUser(userId);
  if (!user) throw new Error(`no test user ${userId}`);
  await upsertUser(env.DB, user.identity, now());
  const cookie = (await startSession(env.DB, userId, now())).split(";")[0];
  const request = (path: string, body: unknown, headers = {}) =>
    handleApi(
      new Request(`${ORIGIN}/api/${path}`, {
        method: "POST",
        body: JSON.stringify(body),
        headers: {
          "Content-Type": "application/json",
          Origin: ORIGIN,
          "Sec-Fetch-Site": "same-origin",
          Cookie: cookie ?? "",
          ...headers,
        },
      }),
      testEnv,
      { waitUntil: () => {} },
      now(),
    );
  return {
    request,
    watch: async (sectionKey: string, termId = fixtureTermId) =>
      SeatWatchResultSchema.parse(
        await (await request("alerts/watch", { termId, sectionKey })).json(),
      ),
    unwatch: async (sectionKey: string, termId = fixtureTermId) =>
      SeatUnwatchResultSchema.parse(
        await (await request("alerts/unwatch", { termId, sectionKey })).json(),
      ),
    list: async (input: { termId?: string } = {}) =>
      SeatWatchListResultSchema.parse(
        await (await request("alerts/list", input)).json(),
      ),
  };
}

/** A seats run where `sectionKey` goes from full to `open` seats. */
function reopen(sectionKey: string, open: number, asOf: string): SeatsFile {
  const total = mockSeats.seats[sectionKey]?.[1] ?? open;
  return {
    ...mockSeats,
    asOf,
    seats: { ...mockSeats.seats, [sectionKey]: [open, total, 0, null] },
  };
}

const run = (testEnv: ApiEnv, before: SeatsFile, after: SeatsFile) =>
  notifySeatChanges(testEnv, before, after, { now: now() });

describe("seat watches", () => {
  it("watch → list → reopen emails once → stop, all as the signed-in person", async () => {
    const { testEnv, sent } = makeEnv();
    const student = await signIn("tstudent", testEnv);

    const on = await student.watch(SECTION);
    expect(on).toMatchObject({
      status: "watching",
      watch: {
        termId: fixtureTermId,
        sectionKey: SECTION,
        lastNotifiedAt: null,
      },
    });
    // Idempotent: the same watch back.
    expect(await student.watch(SECTION)).toEqual(on);
    expect(await student.list()).toEqual({
      status: "ok",
      watches: [on.status === "watching" ? on.watch : null],
    });

    // The section reopens: one email, to the account's address.
    const after = reopen(SECTION, 3, "2026-10-01T15:05:00.000Z");
    expect(await run(testEnv, mockSeats, after)).toEqual({
      checked: 1,
      sent: 1,
      held: 0,
      failed: 0,
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe("tstudent@terpmail.umd.edu");
    expect(sent[0]?.subject).toBe("3 seats opened in CMSC351 0101");
    expect(sent[0]?.text).toContain(`${ORIGIN}/settings/seat-alerts`);
    expect(sent[0]?.headers?.["List-Unsubscribe-Post"]).toBe(
      "List-Unsubscribe=One-Click",
    );
    // A retried cron run with the same snapshot sends nothing more.
    expect(await run(testEnv, mockSeats, after)).toMatchObject({ sent: 0 });
    const listed = await student.list();
    expect(listed.status === "ok" && listed.watches[0]?.lastNotifiedAt).toBe(
      now().toISOString(),
    );

    expect(await student.unwatch(SECTION)).toEqual({ status: "stopped" });
    expect(await student.unwatch(SECTION)).toEqual({ status: "stopped" });
    expect(await student.list()).toEqual({ status: "ok", watches: [] });
    tick(60);
    expect(
      await run(testEnv, mockSeats, reopen(SECTION, 5, now().toISOString())),
    ).toEqual({ checked: 0, sent: 0, held: 0, failed: 0 });
  });

  it("keeps each person's watches their own", async () => {
    const { testEnv, sent } = makeEnv();
    const student = await signIn("tstudent", testEnv);
    const classmate = await signIn("tclassmate", testEnv);
    await student.watch(SECTION);
    await classmate.watch(OTHER);
    const mine = await student.list();
    expect(
      mine.status === "ok" && mine.watches.map((w) => w.sectionKey),
    ).toEqual([SECTION]);
    // Stopping someone else's section changes nothing for them.
    await student.unwatch(OTHER);
    const theirs = await classmate.list();
    expect(theirs.status === "ok" && theirs.watches).toHaveLength(1);

    await run(testEnv, mockSeats, reopen(OTHER, 1, now().toISOString()));
    expect(sent.map((m) => m.to)).toEqual(["tclassmate@terpmail.umd.edu"]);
  });

  it("only emails when a full section reopens, holding a reopening back for the cooldown and the daily cap", async () => {
    const { testEnv, sent } = makeEnv();
    const student = await signIn("tstudent", testEnv);
    await student.watch(SECTION);
    const at = (minute: number) =>
      new Date(
        Date.parse("2026-10-01T15:00:00.000Z") + minute * 60_000,
      ).toISOString();
    const full = (asOf: string): SeatsFile => ({ ...mockSeats, asOf });

    // Full → open: sent. Open → open: nothing.
    const open2 = reopen(SECTION, 2, at(5));
    expect(await run(testEnv, mockSeats, open2)).toMatchObject({ sent: 1 });
    expect(await run(testEnv, open2, reopen(SECTION, 3, at(6)))).toMatchObject({
      sent: 0,
      held: 0,
    });
    // Full again, then open again inside 30 minutes: held by the cooldown.
    tick(10);
    await run(testEnv, open2, full(at(10)));
    expect(
      await run(testEnv, full(at(10)), reopen(SECTION, 2, at(16))),
    ).toMatchObject({ sent: 0, held: 1 });
    expect(sent).toHaveLength(1);
    // Still open once the cooldown is over: the held reopening goes out.
    tick(31);
    expect(
      await run(
        testEnv,
        reopen(SECTION, 2, at(16)),
        reopen(SECTION, 1, at(47)),
      ),
    ).toMatchObject({ sent: 1, held: 0 });
    expect(sent).toHaveLength(2);
    expect(sent[1]?.subject).toBe("A seat opened in CMSC351 0101");

    // 20 a day per person, whatever they watch.
    for (let i = 0; i < 18; i++)
      await env.DB.prepare(
        `INSERT INTO seat_alert_sends (user_id, term_id, section_key, channel, dedupe_key, status, sent_at)
         VALUES ('tstudent', ?1, ?2, 'email', ?3, 'sent', ?4)`,
      )
        .bind(fixtureTermId, OTHER, `filler-${i}`, now().toISOString())
        .run();
    tick(31);
    await run(testEnv, reopen(SECTION, 1, at(47)), full(at(78)));
    expect(
      await run(testEnv, full(at(78)), reopen(SECTION, 1, at(80))),
    ).toMatchObject({ sent: 0, held: 1 });
    expect(sent).toHaveLength(2);
    // The next day the cap has room again.
    tick(24 * 60);
    expect(
      await run(testEnv, full(at(80)), reopen(SECTION, 1, at(24 * 60 + 80))),
    ).toMatchObject({ sent: 1 });
    expect(sent).toHaveLength(3);
  });

  it("doesn't lose a reopening when the run that saw it failed to notify", async () => {
    const { testEnv, sent } = makeEnv();
    const student = await signIn("tstudent", testEnv);
    await student.watch(SECTION);
    // A run published the open seats but never got to the watches; the next
    // run's "before" is already open. The watch's own count (0) decides.
    const open3 = reopen(SECTION, 3, "2026-10-01T15:05:00.000Z");
    const open4 = reopen(SECTION, 4, "2026-10-01T15:10:00.000Z");
    expect(await run(testEnv, open3, open4)).toMatchObject({ sent: 1 });
    expect(sent).toHaveLength(1);
  });

  it("says which reopenings a D1 error left undecided, and the same counts again alert", async () => {
    const { testEnv, sent } = makeEnv();
    const student = await signIn("tstudent", testEnv);
    await student.watch(SECTION);
    const open = reopen(SECTION, 3, "2026-10-01T15:05:00.000Z");
    const batch = vi
      .spyOn(testEnv.DB, "batch")
      .mockRejectedValueOnce(new Error("D1_ERROR"));
    expect(await run(testEnv, mockSeats, open)).toMatchObject({
      sent: 0,
      failed: 0,
      undecided: 1,
    });
    batch.mockRestore();
    // The seats job goes over the same file again.
    expect(await run(testEnv, open, open)).toEqual({
      checked: 1,
      sent: 1,
      held: 0,
      failed: 0,
    });
    expect(await run(testEnv, open, open)).toMatchObject({ sent: 0 });
    expect(sent).toHaveLength(1);
  });

  it("starts from today's count, so a section that's open when watched waits to fill and reopen", async () => {
    const { testEnv, sent } = makeEnv();
    const student = await signIn("tstudent", testEnv);
    // CMSC351-0101 is full in the published seats; with no previous file
    // the watch's own last count (0) is the "before".
    await student.watch(SECTION);
    await notifySeatChanges(
      testEnv,
      null,
      reopen(SECTION, 4, now().toISOString()),
      { now: now() },
    );
    expect(sent).toHaveLength(1);
  });

  it("refuses unknown sections, archived terms and more than the limit", async () => {
    const { testEnv } = makeEnv();
    const student = await signIn("tstudent", testEnv);
    expect(await student.watch("CMSC351-9999")).toEqual({
      status: "unknown-section",
    });
    expect(await student.watch(SECTION, archivedFixtureTermId)).toEqual({
      status: "unknown-section",
    });
    const bad = await student.request("alerts/watch", {
      termId: fixtureTermId,
      sectionKey: SECTION,
      userId: "tclassmate",
    });
    expect(bad.status).toBe(400);

    const full = Object.entries(mockSeats.seats)
      .filter(([, s]) => s[0] === 0)
      .map(([key]) => key);
    const results = [];
    for (const key of full.slice(0, SEAT_WATCH_MAX_PER_USER + 1))
      results.push((await student.watch(key)).status);
    expect(results.slice(0, SEAT_WATCH_MAX_PER_USER)).not.toContain("too-many");
    expect(results.at(-1)).toBe("too-many");
  });

  it("needs a signed-in, same-origin request", async () => {
    const { testEnv } = makeEnv();
    const signedOut = await handleApi(
      new Request(`${ORIGIN}/api/alerts/watch`, {
        method: "POST",
        body: JSON.stringify({ termId: fixtureTermId, sectionKey: SECTION }),
        headers: { "Content-Type": "application/json", Origin: ORIGIN },
      }),
      testEnv,
      { waitUntil: () => {} },
      now(),
    );
    expect(signedOut.status).toBe(401);
    const student = await signIn("tstudent", testEnv);
    const crossSite = await student.request(
      "alerts/watch",
      { termId: fixtureTermId, sectionKey: SECTION },
      { Origin: "https://evil.example", "Sec-Fetch-Site": "cross-site" },
    );
    expect(crossSite.status).toBe(403);
  });

  it("answers unavailable while the flag is off or without EMAIL, and still stops", async () => {
    for (const overrides of [
      { SEAT_ALERTS_ENABLED: "false" },
      { EMAIL: undefined },
    ]) {
      const { testEnv, sent } = makeEnv(overrides);
      const student = await signIn("tstudent", testEnv);
      expect(await student.watch(SECTION)).toEqual({ status: "unavailable" });
      expect(await student.list()).toEqual({ status: "unavailable" });
      expect(await student.unwatch(SECTION)).toEqual({ status: "stopped" });
      expect(
        await run(testEnv, mockSeats, reopen(SECTION, 3, now().toISOString())),
      ).toEqual({
        checked: 0,
        sent: 0,
        held: 0,
        failed: 0,
        skipped: "disabled",
      });
      expect(sent).toHaveLength(0);
    }
  });
});

describe("seat watches by push (V2.md §6.5)", () => {
  /** A device of tstudent's with push on, and what its push service got. */
  async function aDevice() {
    const pair = await generateKeyPair("ECDH", true);
    const uaPublic = await exportPublicKey(pair.publicKey);
    const authSecret = crypto.getRandomValues(new Uint8Array(16));
    await saveSubscription(userDataForJob(env), {
      userId: "tstudent",
      endpoint: "https://fcm.googleapis.com/fcm/send/phone",
      p256dh: toBase64url(uaPublic),
      auth: toBase64url(authSecret),
      label: "iPhone · Safari",
      now: now(),
    });
    const received: unknown[] = [];
    const fetcher: typeof fetch = async (input, init) => {
      const body = new Uint8Array(await new Request(input, init).arrayBuffer());
      const plain = await decryptPushPayload({
        body,
        uaPrivate: pair.privateKey,
        uaPublic,
        authSecret,
      });
      received.push(payloadOf(plain));
      return new Response(null, { status: 201 });
    };
    return { received, fetcher };
  }

  const pushEnv = () =>
    makeEnv({
      PUSH_ENABLED: "true",
      VAPID_PUBLIC_KEY: TEST_VAPID_KEYS.publicKey,
      VAPID_PRIVATE_KEY: TEST_VAPID_KEYS.privateKey,
    } as Partial<ApiEnv>);

  it("pushes to the person's devices as well as emailing, once per reopen", async () => {
    const { testEnv, sent } = pushEnv();
    const student = await signIn("tstudent", testEnv);
    await student.watch(SECTION);
    const phone = await aDevice();
    const after = reopen(SECTION, 3, "2026-10-01T15:05:00.000Z");
    const go = () =>
      notifySeatChanges(testEnv, mockSeats, after, {
        now: now(),
        fetch: phone.fetcher,
      });
    expect(await go()).toEqual({ checked: 1, sent: 1, held: 0, failed: 0 });
    expect(sent).toHaveLength(1);
    expect(phone.received).toEqual([
      {
        v: 1,
        type: "seat-open",
        title: "A seat opened in CMSC351 0101",
        body: "3 of 120 open. Register on Testudo before it's gone.",
        url: `/schedule/course/CMSC351?term=${fixtureTermId}`,
        tag: `seat:${fixtureTermId}`,
        count: 1,
        badge: 1,
        renotify: true,
        // The watch's blind index, never the section it stands for.
        id: expect.stringMatching(
          new RegExp(
            `^seat-open:tstudent:${fixtureTermId}:i1\\.[A-Za-z0-9_-]{43}:2026-10-01T15:00:00\\.000Z$`,
          ),
        ),
      },
    ]);
    // A retried run sends neither again.
    expect(await go()).toMatchObject({ sent: 0 });
    expect(phone.received).toHaveLength(1);
    expect(sent).toHaveLength(1);
  });

  it("sends one push and one email for every section a run opens (V2.md §6.7)", async () => {
    const { testEnv, sent } = pushEnv();
    const student = await signIn("tstudent", testEnv);
    await student.watch(SECTION);
    await student.watch(OTHER);
    const phone = await aDevice();
    const asOf = "2026-10-01T15:05:00.000Z";
    const both: SeatsFile = {
      ...mockSeats,
      asOf,
      seats: {
        ...mockSeats.seats,
        [SECTION]: [2, 120, 0, null],
        [OTHER]: [1, mockSeats.seats[OTHER]?.[1] ?? 1, 0, null],
      },
    };
    const go = () =>
      notifySeatChanges(testEnv, mockSeats, both, {
        now: now(),
        fetch: phone.fetcher,
      });
    expect(await go()).toEqual({ checked: 2, sent: 2, held: 0, failed: 0 });
    expect(phone.received).toHaveLength(1);
    expect(phone.received[0]).toMatchObject({
      type: "seat-open",
      title: "Seats opened in 2 sections you're watching",
      tag: `seat:${fixtureTermId}`,
      count: 2,
      badge: 1,
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.subject).toBe("Seats opened in 2 sections you're watching");
    expect(sent[0]?.text).toContain("CMSC351 0101: 2 of 120 open");
    expect(sent[0]?.text).toContain("AAAS100 0101: 1 of");
    // One header can't stop two watches: it turns seat emails off instead.
    expect(sent[0]?.headers?.["List-Unsubscribe"]).toMatch(
      /^<https:\/\/terpsicle\.com\/api\/notifications\/email-off\?u=tstudent&t=seat-open&k=[0-9a-f]+>$/,
    );
    // Each section counts toward the daily cap, and starts its cooldown.
    // (by each watch's blind index, so the records don't say which).
    const sends = await env.DB.prepare(
      "SELECT section_key FROM seat_alert_sends ORDER BY section_key",
    ).all<{ section_key: string }>();
    const watched = await env.DB.prepare(
      "SELECT section_key FROM seat_watches ORDER BY section_key",
    ).all<{ section_key: string }>();
    expect(sends.results).toEqual(watched.results);
    expect(sends.results).toHaveLength(2);
    for (const { section_key } of sends.results)
      expect(section_key).toMatch(/^i1\./);
    const listed = await student.list();
    expect(
      listed.status === "ok" && listed.watches.map((w) => w.lastNotifiedAt),
    ).toEqual([now().toISOString(), now().toISOString()]);
    // A retried run sends nothing more.
    expect(await go()).toMatchObject({ sent: 0 });
    expect(phone.received).toHaveLength(1);
    expect(sent).toHaveLength(1);
  });

  it("puts a seat opening in the inbox even with push and email off", async () => {
    const { testEnv, sent } = pushEnv();
    const student = await signIn("tstudent", testEnv);
    await student.watch(SECTION);
    const phone = await aDevice();
    await writeSettings(
      env.DB,
      "tstudent",
      {
        ...DEFAULT_NOTIFICATION_SETTINGS,
        seatOpen: { push: false, email: false },
      },
      now(),
    );
    await notifySeatChanges(
      testEnv,
      mockSeats,
      reopen(SECTION, 2, now().toISOString()),
      { now: now(), fetch: phone.fetcher },
    );
    expect(phone.received).toEqual([]);
    expect(sent).toEqual([]);
    const inbox = await (
      await student.request("notifications/inbox", {})
    ).json();
    expect(inbox).toMatchObject({
      unread: 1,
      items: [
        {
          type: "seat-open",
          product: "schedule",
          title: "A seat opened in CMSC351 0101",
          body: "2 of 120 open. Register on Testudo before it's gone.",
          url: `/schedule/course/CMSC351?term=${fixtureTermId}`,
        },
      ],
    });
  });

  it("follows the person's settings: push only, or nothing", async () => {
    const { testEnv, sent } = pushEnv();
    const student = await signIn("tstudent", testEnv);
    await student.watch(SECTION);
    const phone = await aDevice();
    await writeSettings(
      env.DB,
      "tstudent",
      {
        ...DEFAULT_NOTIFICATION_SETTINGS,
        seatOpen: { push: true, email: false },
      },
      now(),
    );
    const run = (asOf: string) =>
      notifySeatChanges(testEnv, mockSeats, reopen(SECTION, 2, asOf), {
        now: now(),
        fetch: phone.fetcher,
      });
    expect(await run(now().toISOString())).toMatchObject({ sent: 1 });
    expect(sent).toEqual([]);
    expect(phone.received).toHaveLength(1);

    tick(60);
    // Full again, so the next opening is a reopening.
    await notifySeatChanges(testEnv, mockSeats, mockSeats, { now: now() });
    await writeSettings(
      env.DB,
      "tstudent",
      {
        ...DEFAULT_NOTIFICATION_SETTINGS,
        seatOpen: { push: false, email: false },
      },
      now(),
    );
    expect(await run(now().toISOString())).toMatchObject({
      checked: 1,
      sent: 0,
    });
    expect(sent).toEqual([]);
    expect(phone.received).toHaveLength(1);
  });
});

describe("delivering seat alerts dependably (DATA.md §7.1)", () => {
  /** An EMAIL binding that fails with `fail()`'s code, or sends on null. */
  function flakyEnv(fail: () => string | null) {
    const made = makeEnv();
    const send = vi.fn(async (message: Sent) => {
      const code = fail();
      if (code) throw Object.assign(new Error("send failed"), { code });
      made.sent.push(message);
      return { messageId: `msg-${made.sent.length}` };
    });
    made.testEnv.EMAIL = { send } as unknown as SendEmail;
    return made;
  }

  /** Publishes `file` as the term's newest seats; returns the undo. */
  async function publishSeats(file: SeatsFile) {
    const key = manifestKey(fixtureTermId);
    const original = await (await env.DATA.get(key))?.text();
    if (!original) throw new Error("no manifest");
    const manifest = JSON.parse(original);
    const hash = "00000000000000ab";
    await env.DATA.put(seatsKey(fixtureTermId, hash), JSON.stringify(file));
    await env.DATA.put(
      key,
      JSON.stringify({ ...manifest, seats: { ...manifest.seats, hash } }),
    );
    return () => env.DATA.put(key, original);
  }

  const outbox = () =>
    env.DB.prepare(
      "SELECT channel, status, attempts, next_attempt_at, error_code FROM seat_alert_sends ORDER BY id",
    ).all<{
      channel: string;
      status: string;
      attempts: number;
      next_attempt_at: string | null;
      error_code: string | null;
    }>();
  const retry = (testEnv: ApiEnv) => retrySeatAlerts(testEnv, { now: now() });
  const AS_OF = "2026-10-01T15:05:00.000Z";

  it("tries a failed email again after its backoff, and sends it once", async () => {
    let failures = 1;
    const { testEnv, sent } = flakyEnv(() =>
      failures-- > 0 ? "E_RATE_LIMIT_EXCEEDED" : null,
    );
    const student = await signIn("tstudent", testEnv);
    await student.watch(SECTION);
    const after = reopen(SECTION, 3, AS_OF);
    const undo = await publishSeats(after);
    try {
      expect(await run(testEnv, mockSeats, after)).toEqual({
        checked: 1,
        sent: 0,
        held: 0,
        failed: 1,
      });
      expect((await outbox()).results).toEqual([
        {
          channel: "email",
          status: "retry",
          attempts: 1,
          next_attempt_at: new Date(clock + 5 * 60_000).toISOString(),
          error_code: "E_RATE_LIMIT_EXCEEDED",
        },
      ]);
      // Not before its time, and a rerun of the same snapshot adds nothing.
      expect(await retry(testEnv)).toMatchObject({ due: 0 });
      expect(await run(testEnv, mockSeats, after)).toMatchObject({ sent: 0 });
      tick(5);
      expect(await retry(testEnv)).toEqual({
        due: 1,
        sent: 1,
        failed: 0,
        dead: 0,
        expired: 0,
        dropped: 0,
      });
      expect(sent).toHaveLength(1);
      expect(sent[0]?.subject).toBe("3 seats opened in CMSC351 0101");
      expect((await outbox()).results[0]).toMatchObject({
        status: "sent",
        attempts: 2,
      });
      tick(60);
      expect(await retry(testEnv)).toMatchObject({ due: 0 });
      expect(sent).toHaveLength(1);
    } finally {
      await undo();
    }
  });

  it("gives up after its last try, or at once on a permanent error", async () => {
    let code = "E_RATE_LIMIT_EXCEEDED";
    const { testEnv, sent } = flakyEnv(() => code);
    const student = await signIn("tstudent", testEnv);
    await student.watch(SECTION);
    const after = reopen(SECTION, 3, AS_OF);
    const undo = await publishSeats(after);
    try {
      await run(testEnv, mockSeats, after);
      // 5, 10, 20 and 40 minutes apart; the fifth try is the last.
      for (const [wait, outcome] of [
        [5, { failed: 1 }],
        [10, { failed: 1 }],
        [20, { failed: 1 }],
        [40, { dead: 1 }],
      ] as const) {
        tick(wait - 1);
        expect(await retry(testEnv)).toMatchObject({ due: 0 });
        tick(1);
        expect(await retry(testEnv)).toMatchObject({ due: 1, ...outcome });
      }
      expect((await outbox()).results[0]).toMatchObject({
        status: "dead",
        attempts: ALERT_RETRY.maxAttempts,
      });
      tick(24 * 60);
      expect(await retry(testEnv)).toMatchObject({ due: 0 });
      expect(sent).toHaveLength(0);

      // A suppressed address won't take mail: no retries at all.
      await env.DB.prepare("DELETE FROM seat_alert_sends").run();
      code = "E_RECIPIENT_SUPPRESSED";
      await run(testEnv, mockSeats, mockSeats);
      const later = reopen(SECTION, 2, now().toISOString());
      expect(await run(testEnv, mockSeats, later)).toMatchObject({
        failed: 1,
      });
      expect((await outbox()).results).toMatchObject([
        { status: "dead", attempts: 1, error_code: "E_RECIPIENT_SUPPRESSED" },
      ]);
    } finally {
      await undo();
    }
  });

  it("doesn't send a retry once the seats are gone or the watch stopped", async () => {
    let failing = true;
    const { testEnv, sent } = flakyEnv(() =>
      failing ? "E_RATE_LIMIT_EXCEEDED" : null,
    );
    const student = await signIn("tstudent", testEnv);
    await student.watch(SECTION);
    // The published seats are full again by the retry.
    await run(testEnv, mockSeats, reopen(SECTION, 3, AS_OF));
    failing = false;
    tick(5);
    expect(await retry(testEnv)).toMatchObject({ due: 1, expired: 1 });
    expect((await outbox()).results[0]?.status).toBe("expired");

    // Open, but the watch stopped first.
    await env.DB.prepare("DELETE FROM seat_alert_sends").run();
    failing = true;
    tick(60);
    const after = reopen(SECTION, 2, now().toISOString());
    const undo = await publishSeats(after);
    try {
      await run(testEnv, mockSeats, mockSeats);
      await run(testEnv, mockSeats, after);
      await student.unwatch(SECTION);
      failing = false;
      tick(5);
      expect(await retry(testEnv)).toMatchObject({ due: 1, dropped: 1 });
      expect(sent).toHaveLength(0);
    } finally {
      await undo();
    }
  });

  it("finishes an alert a run decided but never delivered", async () => {
    const { testEnv, sent } = makeEnv();
    const student = await signIn("tstudent", testEnv);
    await student.watch(SECTION);
    const after = reopen(SECTION, 3, AS_OF);
    const undo = await publishSeats(after);
    try {
      await run(testEnv, mockSeats, after);
      // As if the run stopped between deciding and sending.
      sent.length = 0;
      await env.DB.prepare(
        "UPDATE seat_alert_sends SET status = 'pending', attempts = 0",
      ).run();
      tick(5);
      expect(await retry(testEnv)).toMatchObject({ due: 0 });
      tick(6);
      expect(await retry(testEnv)).toMatchObject({ due: 1, sent: 1 });
      expect(sent).toHaveLength(1);
      expect((await outbox()).results[0]?.status).toBe("sent");
    } finally {
      await undo();
    }
  });

  it("pushes on the retry when a run failed between the inbox row and the push", async () => {
    const { testEnv } = makeEnv({
      PUSH_ENABLED: "true",
      VAPID_PUBLIC_KEY: TEST_VAPID_KEYS.publicKey,
      VAPID_PRIVATE_KEY: TEST_VAPID_KEYS.privateKey,
    } as Partial<ApiEnv>);
    const student = await signIn("tstudent", testEnv);
    await student.watch(SECTION);
    await writeSettings(
      env.DB,
      "tstudent",
      {
        ...DEFAULT_NOTIFICATION_SETTINGS,
        seatOpen: { push: true, email: false },
      },
      now(),
    );
    const pair = await generateKeyPair("ECDH", true);
    await saveSubscription(userDataForJob(env), {
      userId: "tstudent",
      endpoint: "https://fcm.googleapis.com/fcm/send/phone",
      p256dh: toBase64url(await exportPublicKey(pair.publicKey)),
      auth: toBase64url(crypto.getRandomValues(new Uint8Array(16))),
      label: "iPhone · Safari",
      now: now(),
    });
    const push = vi.fn(async () => new Response(null, { status: 201 }));
    const after = reopen(SECTION, 3, AS_OF);
    const undo = await publishSeats(after);
    try {
      const prepare = env.DB.prepare.bind(env.DB);
      const spy = vi.spyOn(env.DB, "prepare").mockImplementation((sql) => {
        if (sql.includes("FROM push_subscriptions"))
          throw new Error("D1_ERROR");
        return prepare(sql);
      });
      await notifySeatChanges(testEnv, mockSeats, after, {
        now: now(),
        fetch: push,
      }).finally(() => spy.mockRestore());
      expect(push).not.toHaveBeenCalled();
      expect((await outbox()).results).toMatchObject([
        { channel: "app", status: "retry" },
      ]);
      const again = () => retrySeatAlerts(testEnv, { now: now(), fetch: push });
      tick(11);
      expect(await again()).toMatchObject({ due: 1, sent: 1 });
      expect(push).toHaveBeenCalledTimes(1);
      tick(60);
      expect(await again()).toMatchObject({ due: 0 });
      expect(push).toHaveBeenCalledTimes(1);
    } finally {
      await undo();
    }
  });

  it("records an in-app alert as delivered once it's in the inbox", async () => {
    const { testEnv, sent } = makeEnv();
    const student = await signIn("tstudent", testEnv);
    await student.watch(SECTION);
    await writeSettings(
      env.DB,
      "tstudent",
      {
        ...DEFAULT_NOTIFICATION_SETTINGS,
        seatOpen: { push: false, email: false },
      },
      now(),
    );
    await run(testEnv, mockSeats, reopen(SECTION, 2, AS_OF));
    expect(sent).toHaveLength(0);
    expect((await outbox()).results).toMatchObject([
      { channel: "app", status: "sent", attempts: 1 },
    ]);
  });

  it("alerts for the next reopening at once when the last alert never reached them", async () => {
    let failing = true;
    const { testEnv, sent } = flakyEnv(() =>
      failing ? "E_RATE_LIMIT_EXCEEDED" : null,
    );
    const student = await signIn("tstudent", testEnv);
    await student.watch(SECTION);
    // The email fails, and the seat is taken before its retry.
    await run(testEnv, mockSeats, { ...reopen(SECTION, 1, AS_OF), asOf: null });
    failing = false;
    tick(5);
    await run(testEnv, mockSeats, mockSeats);
    expect(await retry(testEnv)).toMatchObject({ due: 1, expired: 1 });
    tick(5);
    const again = { ...reopen(SECTION, 1, AS_OF), asOf: null };
    expect(await run(testEnv, mockSeats, again)).toMatchObject({
      sent: 1,
      held: 0,
    });
    expect(sent).toHaveLength(1);
  });

  it("sends one alert when two runs go over the same reopening at once", async () => {
    const { testEnv, sent } = makeEnv();
    testEnv.EMAIL = {
      send: async (message: Sent) => {
        await new Promise((done) => setTimeout(done, 100));
        sent.push(message);
        return { messageId: `msg-${sent.length}` };
      },
    } as unknown as SendEmail;
    const student = await signIn("tstudent", testEnv);
    await student.watch(SECTION);
    const after = reopen(SECTION, 3, AS_OF);
    // The next run starts while this one's alerts are going out: it has the
    // same counts, or newer ones.
    await Promise.all([
      run(testEnv, mockSeats, after),
      run(testEnv, after, after),
    ]);
    expect(sent).toHaveLength(1);

    await run(testEnv, mockSeats, mockSeats);
    tick(60);
    await Promise.all([
      run(testEnv, mockSeats, reopen(SECTION, 2, "2026-10-01T16:00:00.000Z")),
      run(testEnv, mockSeats, reopen(SECTION, 4, "2026-10-01T16:05:00.000Z")),
    ]);
    expect(sent).toHaveLength(2);
  });

  it("alerts for a second reopening though Testudo's stamp hasn't moved", async () => {
    const { testEnv, sent } = makeEnv();
    const student = await signIn("tstudent", testEnv);
    await student.watch(SECTION);
    const open = reopen(SECTION, 2, AS_OF);
    const full = { ...mockSeats, asOf: AS_OF };
    await run(testEnv, full, open);
    tick(60);
    await run(testEnv, open, full);
    tick(60);
    await run(testEnv, full, open);
    expect(sent).toHaveLength(2);
  });

  it("does nothing while alerts are off", async () => {
    const { testEnv } = makeEnv({ SEAT_ALERTS_ENABLED: "false" });
    expect(await retry(testEnv)).toMatchObject({ skipped: "disabled" });
  });
});

describe("the one-click stop link", () => {
  const post = (url: string, testEnv: ApiEnv, method = "POST") =>
    handleApi(
      new Request(url, {
        method,
        body: method === "POST" ? "List-Unsubscribe=One-Click" : undefined,
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "CF-Connecting-IP": "203.0.113.9",
        },
      }),
      testEnv,
      { waitUntil: () => {} },
      now(),
    );

  it("stops that one watch on POST, and never on GET", async () => {
    const { testEnv, sent } = makeEnv();
    const student = await signIn("tstudent", testEnv);
    await student.watch(SECTION);
    await student.watch(OTHER);
    await run(testEnv, mockSeats, reopen(SECTION, 1, now().toISOString()));
    const header = sent[0]?.headers?.["List-Unsubscribe"] ?? "";
    const url = header.slice(1, -1);
    expect(url).toMatch(/^https:\/\/terpsicle\.com\/api\/alerts\/one-click\?/);

    // A link scanner's GET goes to Settings and changes nothing.
    const get = await post(url, testEnv, "GET");
    expect(get.status).toBe(303);
    expect(get.headers.get("Location")).toBe(`${ORIGIN}/settings/seat-alerts`);
    expect((await student.list()).status === "ok").toBe(true);
    let listed = await student.list();
    expect(listed.status === "ok" && listed.watches).toHaveLength(2);

    expect((await post(url, testEnv)).status).toBe(200);
    listed = await student.list();
    expect(
      listed.status === "ok" && listed.watches.map((w) => w.sectionKey),
    ).toEqual([OTHER]);
    // Again: still fine.
    expect((await post(url, testEnv)).status).toBe(200);
  });

  it("answers unavailable, so the mail provider tries again, without the accounts' secret", async () => {
    const { testEnv, sent } = makeEnv();
    const student = await signIn("tstudent", testEnv);
    await student.watch(SECTION);
    await run(testEnv, mockSeats, reopen(SECTION, 1, now().toISOString()));
    const url = (sent[0]?.headers?.["List-Unsubscribe"] ?? "").slice(1, -1);
    const { USER_DATA_KEY: _, ...without } = testEnv;
    expect((await post(url, without as ApiEnv)).status).toBe(503);
  });

  it("refuses a link for someone else's watch", async () => {
    const { testEnv } = makeEnv();
    const student = await signIn("tstudent", testEnv);
    const classmate = await signIn("tclassmate", testEnv);
    await classmate.watch(SECTION);
    const mine = await oneClickStopUrl(testEnv.DATA, ORIGIN, {
      userId: "tstudent",
      termId: fixtureTermId,
      sectionKey: SECTION,
    });
    const forged = mine.replace("u=tstudent", "u=tclassmate");
    expect((await post(forged, testEnv)).status).toBe(400);
    const theirs = await classmate.list();
    expect(theirs.status === "ok" && theirs.watches).toHaveLength(1);
    expect((await student.list()).status).toBe("ok");
  });
});

describe("the end of a term", () => {
  it("ends watches whose term is no longer active, and keeps the rest", async () => {
    const { testEnv } = makeEnv();
    const student = await signIn("tstudent", testEnv);
    await student.watch(SECTION);
    // A watch from a term that has since been archived.
    await env.DB.prepare(
      `INSERT INTO seat_watches (user_id, term_id, section_key, created_at)
       VALUES ('tstudent', ?1, ?2, ?3)`,
    )
      .bind(archivedFixtureTermId, SECTION, now().toISOString())
      .run();
    const terms = TermsFileSchema.parse(
      await (await env.DATA.get(TERMS_KEY))?.json(),
    );
    expect(
      terms.terms.find((t) => t.id === archivedFixtureTermId)?.status,
    ).toBe("archived");

    expect(await endPastTermWatches(testEnv)).toEqual({
      terms: 1,
      watches: 1,
    });
    const listed = await student.list();
    expect(
      listed.status === "ok" && listed.watches.map((w) => w.termId),
    ).toEqual([fixtureTermId]);
    // The daily job runs it.
    await env.DB.prepare(
      `INSERT INTO seat_watches (user_id, term_id, section_key, created_at)
       VALUES ('tstudent', ?1, ?2, ?3)`,
    )
      .bind(archivedFixtureTermId, OTHER, now().toISOString())
      .run();
    await runDailyJob({ env: env as Env, now: now() });
    const after = await student.list();
    expect(after.status === "ok" && after.watches).toHaveLength(1);
  });
});
