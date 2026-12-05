// The Todo feeds cron (docs/V3.md §3.5) on real D1, with ELMS faked from the
// parser's synthetic feeds: cadence, conditional GETs, backoff, `broken`,
// pausing, batching, key rotation, and the daily job's pruning.
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { TodoConnectResultSchema } from "~/core/schema";
import { DEFAULT_NOTIFICATION_SETTINGS } from "~/core/schema/notifications";
import { type UserDataEnv, userData } from "~/server/security/user-keys";
import { dueFeeds, sealLegacyItems, todoHealth } from "~/server/todo/store";
import {
  clearTodo,
  type Device,
  ELMS_FEED,
  FakeElms,
  FEED_URL,
  openedItems,
  signIn,
  TEST_KEYS,
  todoEnv,
} from "~/server/todo/testing";
import { runDailyJob } from "./daily";
import { runTodoFeedsJob } from "./todo-feeds";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
let clock = Date.parse("2026-09-26T16:00:00.000Z");
const now = () => new Date(clock);
let elms: FakeElms;
let testEnv = todoEnv();

beforeEach(async () => {
  clock = Date.parse("2026-09-26T16:00:00.000Z");
  elms = new FakeElms();
  testEnv = todoEnv();
  await clearTodo();
});

const device = (userId = "tstudent") =>
  signIn(userId, { now, env: () => testEnv, elms });

async function connected(userId = "tstudent"): Promise<Device> {
  const phone = await device(userId);
  const answer = TodoConnectResultSchema.parse(
    await phone.call("/api/todo/connect", { url: FEED_URL }),
  );
  expect(answer.status).toBe("connected");
  return phone;
}

const run = () =>
  runTodoFeedsJob({ env: testEnv, now: now(), fetch: elms.fetch });

interface Row {
  user_id: string;
  status: string;
  next_fetch_at: string;
  last_fetch_at: string | null;
  last_success_at: string | null;
  failure_count: number;
  last_error: string | null;
  gone_strikes: number;
  url_enc: string;
  item_count: number;
}
const feed = async (userId = "tstudent") => {
  const row = await env.DB.prepare(
    "SELECT * FROM todo_feeds WHERE user_id = ?1",
  )
    .bind(userId)
    .first<Row>();
  if (!row) throw new Error("no feed row");
  return row;
};
const at = (ms: number) => new Date(ms).toISOString();
// Items are sealed (0028): their words as Todo opens them.
const titles = async () =>
  [...(await openedItems()).values()].map((i) => i.title).sort();

describe("the todo-feeds cron", () => {
  it("does nothing while Todo is off", async () => {
    await connected();
    clock += 20 * MINUTE;
    testEnv = todoEnv({ TODO_ENABLED: "off" });
    await run();
    expect(elms.requests).toHaveLength(1);
  });

  it("fetches due feeds every 20 minutes, conditionally", async () => {
    await connected();
    clock += 10 * MINUTE;
    await run();
    expect(elms.requests).toHaveLength(1);
    clock += 10 * MINUTE;
    await run();
    expect(elms.requests).toHaveLength(2);
    expect(elms.requests[1]?.headers.get("If-None-Match")).toBe('"v1"');
    expect(await feed()).toMatchObject({
      status: "active",
      last_success_at: now().toISOString(),
      next_fetch_at: at(clock + 20 * MINUTE),
    });
  });

  it("writes only what changed, and drops what left the feed", async () => {
    const phone = await connected();
    await phone.call("/api/todo/done", {
      uid: "event-assignment-4410003",
      done: true,
    });
    const before = await env.DB.prepare(
      "SELECT uid, updated_at FROM todo_items WHERE uid = 'event-assignment-4410002'",
    ).first();
    elms.serve(
      ELMS_FEED.replaceAll(
        "SUMMARY:Project 2 [",
        "SUMMARY:Project 2 (extended) [",
      )
        .replace("UID:event-assignment-4410003", "UID:event-assignment-4410093")
        .replace("#assignment_4410003", "#assignment_4410093"),
    );
    clock += 20 * MINUTE;
    await run();
    expect(await titles()).toContain("Project 2 (extended)");
    // An untouched item keeps its row as it was.
    expect(
      await env.DB.prepare(
        "SELECT uid, updated_at FROM todo_items WHERE uid = 'event-assignment-4410002'",
      ).first(),
    ).toEqual(before);
    expect(
      await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM todo_items WHERE uid = 'event-assignment-4410003'",
      ).first("n"),
    ).toBe(0);
    // Its done mark stays until pruning.
    expect(await env.DB.prepare("SELECT uid FROM todo_done").first("uid")).toBe(
      "event-assignment-4410003",
    );
  });

  it("writes one row for a feed whose body didn't change", async () => {
    await connected();
    elms.etag = null;
    clock += 20 * MINUTE;
    await env.DB.prepare(
      "UPDATE todo_items SET digest = 'sentinel' WHERE uid = 'event-assignment-4410001'",
    ).run();
    await run();
    // Same hash: the items weren't rewritten.
    expect(
      await env.DB.prepare(
        "SELECT digest FROM todo_items WHERE uid = 'event-assignment-4410001'",
      ).first("digest"),
    ).toBe("sentinel");
    expect((await feed()).last_success_at).toBe(now().toISOString());
  });

  it("backs off after failures, doubling from 20 minutes", async () => {
    await connected();
    elms.fail(503);
    const waits: number[] = [];
    for (let i = 0; i < 3; i++) {
      clock = Date.parse((await feed()).next_fetch_at);
      await run();
      const row = await feed();
      expect(row).toMatchObject({
        status: "active",
        failure_count: i + 1,
        last_error: "http-503",
      });
      waits.push(Date.parse(row.next_fetch_at) - clock);
    }
    for (const [i, wait] of waits.entries()) {
      const base = 20 * MINUTE * 2 ** i;
      expect(wait).toBeGreaterThanOrEqual(base * 0.9);
      expect(wait).toBeLessThanOrEqual(base * 1.1);
    }
    // A success clears it.
    elms.serve(ELMS_FEED);
    clock = Date.parse((await feed()).next_fetch_at);
    await run();
    expect(await feed()).toMatchObject({ failure_count: 0, last_error: null });
  });

  it("marks a feed broken after three gone answers an hour apart, then stops", async () => {
    await connected();
    elms.fail(404);
    for (let i = 0; i < 3; i++) {
      clock = Math.max(Date.parse((await feed()).next_fetch_at), clock + HOUR);
      await run();
    }
    expect(await feed()).toMatchObject({
      status: "broken",
      gone_strikes: 3,
      last_error: "http-404",
    });
    const fetches = elms.requests.length;
    clock += DAY;
    await run();
    expect(elms.requests).toHaveLength(fetches);
    // The admin's health numbers see it.
    expect(await todoHealth(env.DB)).toMatchObject({
      active: 0,
      paused: 0,
      broken: 1,
    });
  });

  it("breaks a feed after three of Canvas's 400s for a link it doesn't know", async () => {
    await connected();
    elms.answer = () =>
      new Response("<!DOCTYPE html><title>Invalid Feed</title>", {
        status: 400,
        headers: { "Content-Type": "text/html" },
      });
    for (let i = 0; i < 3; i++) {
      clock = Math.max(Date.parse((await feed()).next_fetch_at), clock + HOUR);
      await run();
    }
    expect(await feed()).toMatchObject({
      status: "broken",
      gone_strikes: 3,
      last_error: "http-400",
    });
  });

  it("keeps what it had when a calendar comes cut off, or as a sign-in page", async () => {
    await connected();
    const before = await titles();
    const { last_success_at } = await feed();
    for (const body of [
      ELMS_FEED.slice(0, ELMS_FEED.indexOf("BEGIN:VEVENT", 2_000)),
      "<!doctype html><title>Log in to ELMS</title>",
    ]) {
      elms.serve(body);
      clock = Math.max(Date.parse((await feed()).next_fetch_at), clock);
      await run();
      expect(await titles()).toEqual(before);
      expect(await feed()).toMatchObject({ status: "active", last_success_at });
    }
    expect((await feed()).last_error).toBe("not-a-calendar");
  });

  it("never fetches the feed of an account waiting to be deleted", async () => {
    await connected();
    await env.DB.prepare(
      "UPDATE users SET status = 'deleting', delete_after = ?1 WHERE id = 'tstudent'",
    )
      .bind(new Date(clock + DAY).toISOString())
      .run();
    clock += 20 * MINUTE;
    await run();
    expect(elms.requests).toHaveLength(1);
    expect(await dueFeeds(env.DB, now(), 10)).toEqual([]);
  });

  it("never breaks a feed for other failures", async () => {
    await connected();
    elms.fail(500);
    for (let i = 0; i < 6; i++) {
      clock = Date.parse((await feed()).next_fetch_at);
      await run();
    }
    expect(await feed()).toMatchObject({ status: "active", failure_count: 6 });
  });

  it("keeps a feed with Due tomorrow on at 20 minutes, unopened or not", async () => {
    // Connecting turned it on (V3.md §4).
    await connected();
    await env.DB.prepare("UPDATE todo_feeds SET last_opened_at = ?1")
      .bind(at(clock - 121 * DAY))
      .run();
    clock += 20 * MINUTE;
    await run();
    expect(await feed()).toMatchObject({
      status: "active",
      next_fetch_at: at(clock + 20 * MINUTE),
    });
  });

  it("slows to 6 hours after two weeks, and pauses after 120 days unopened", async () => {
    const phone = await connected();
    // With Due tomorrow off: on, it keeps the feed fresh (above).
    await phone.call("/api/notifications/settings/set", {
      settings: { ...DEFAULT_NOTIFICATION_SETTINGS, todoDue: { push: false } },
    });
    await env.DB.prepare("UPDATE todo_feeds SET last_opened_at = ?1")
      .bind(at(clock - 15 * DAY))
      .run();
    clock += 20 * MINUTE;
    await run();
    expect((await feed()).next_fetch_at).toBe(at(clock + 6 * HOUR));

    await env.DB.prepare("UPDATE todo_feeds SET last_opened_at = ?1")
      .bind(at(clock - 121 * DAY))
      .run();
    clock += 6 * HOUR;
    await run();
    expect((await feed()).status).toBe("paused");
    const fetches = elms.requests.length;
    clock += 7 * DAY;
    await run();
    expect(elms.requests).toHaveLength(fetches);
  });

  it("takes at most a batch, the longest-waiting first", async () => {
    for (const user of ["tstudent", "tadmin"]) await connected(user);
    await env.DB.prepare(
      "UPDATE todo_feeds SET next_fetch_at = CASE user_id WHEN 'tadmin' THEN ?1 ELSE ?2 END",
    )
      .bind(at(clock - 2 * HOUR), at(clock - HOUR))
      .run();
    expect((await dueFeeds(env.DB, now(), 1)).map((r) => r.user_id)).toEqual([
      "tadmin",
    ]);
    expect(await dueFeeds(env.DB, now(), 400)).toHaveLength(2);
  });

  it("seals links under the new key as it touches them during a rotation", async () => {
    await connected();
    expect((await feed()).url_enc).toMatch(/^v1\.k1\./);
    testEnv = todoEnv({
      TODO_FEED_KEY: TEST_KEYS.k2,
      TODO_FEED_KEY_ID: "k2",
      TODO_FEED_KEY_PREVIOUS: TEST_KEYS.k1,
      TODO_FEED_KEY_PREVIOUS_ID: "k1",
    });
    clock += 20 * MINUTE;
    await run();
    expect(await feed()).toMatchObject({ failure_count: 0 });
    expect((await feed()).url_enc).toMatch(/^v1\.k2\./);
    // With the old key gone, the resealed row still works.
    testEnv = todoEnv({ TODO_FEED_KEY: TEST_KEYS.k2, TODO_FEED_KEY_ID: "k2" });
    clock += 20 * MINUTE;
    await run();
    expect(await feed()).toMatchObject({ failure_count: 0 });
    expect(elms.requests).toHaveLength(3);
  });

  it("reports a link it can't open, without breaking it", async () => {
    await connected();
    testEnv = todoEnv({ TODO_FEED_KEY: TEST_KEYS.k2, TODO_FEED_KEY_ID: "k2" });
    clock += 20 * MINUTE;
    await run();
    expect(await feed()).toMatchObject({
      status: "active",
      last_error: "key",
      failure_count: 1,
    });
    expect(elms.requests).toHaveLength(1);
  });

  it("runs in test mode with the fixture feed", async () => {
    // No USER_DATA_KEY: the cron reads with the test key, as the request
    // on localhost wrote (userDataForJob's guard).
    testEnv = todoEnv({
      AUTH_TEST_MODE: "true",
      TODO_FEED_KEY: "",
      USER_DATA_KEY: "",
    });
    const phone = await device();
    const answer = await phone.request(
      "/api/todo/connect",
      {
        url: "https://elms.umd.edu/feeds/calendars/user_TerpsicleTestFeedCalendar0001.ics",
      },
      "http://localhost:3000",
    );
    expect(((await answer.json()) as { status: string }).status).toBe(
      "connected",
    );
    clock += DAY;
    await run();
    expect(await feed()).toMatchObject({
      failure_count: 0,
      url_enc: expect.stringMatching(/^v1\.test\./),
    });
    expect(elms.requests).toEqual([]);
  });
});

describe("done marks as ELMS changes", () => {
  const done = async () =>
    (
      await env.DB.prepare("SELECT uid FROM todo_done ORDER BY uid").all<{
        uid: string;
      }>()
    ).results.map((r) => r.uid);
  const item = async (uid: string) => (await openedItems()).get(uid) ?? null;
  const refetch = async (body: string) => {
    elms.serve(body);
    clock = Math.max(Date.parse((await feed()).next_fetch_at), clock);
    await run();
  };

  it("stay when an assignment is moved or renamed", async () => {
    const phone = await connected();
    await phone.call("/api/todo/done", {
      uid: "event-assignment-4410001",
      done: true,
    });
    await refetch(
      ELMS_FEED.replaceAll("20260930T035900Z", "20261002T035900Z").replaceAll(
        "SUMMARY:Project 2 [",
        "SUMMARY:Project 2: the shell [",
      ),
    );
    expect(await item("event-assignment-4410001")).toEqual({
      title: "Project 2: the shell",
      due_date: "2026-10-01",
      due_at: "2026-10-02T03:59:00.000Z",
    });
    expect(await done()).toEqual(["event-assignment-4410001"]);
  });

  it("stay when an assignment gets an extension, and when it's taken back", async () => {
    const phone = await connected();
    await phone.call("/api/todo/done", {
      uid: "event-assignment-4410001",
      done: true,
    });
    // An extension: Canvas sends the override's UID and name instead.
    const extended = ELMS_FEED.replaceAll(
      "UID:event-assignment-4410001",
      "UID:event-assignment-override-990001",
    )
      .replaceAll("SUMMARY:Project 2 [", "SUMMARY:Project 2 (1 student) [")
      .replaceAll("20260930T035900Z", "20261003T035900Z");
    await refetch(extended);
    expect(await item("event-assignment-4410001")).toMatchObject({
      title: "Project 2",
      due_date: "2026-10-02",
    });
    expect(await done()).toEqual(["event-assignment-4410001"]);
    await refetch(ELMS_FEED);
    expect(await item("event-assignment-4410001")).toMatchObject({
      due_date: "2026-09-29",
    });
    expect(await done()).toEqual(["event-assignment-4410001"]);
  });

  it("move to the assignment from an override's UID stored before overrides were read as their assignment", async () => {
    await connected();
    // What an earlier build stored: the override's UID, and its mark.
    await env.DB.batch([
      env.DB.prepare(
        "DELETE FROM todo_items WHERE uid = 'event-assignment-4410015'",
      ),
      env.DB.prepare(
        `INSERT INTO todo_items (user_id, uid, source, title, course_label, course_code,
           section_code, kind, due_at, due_date, link, first_seen_at, updated_at)
         VALUES ('tstudent', 'event-assignment-override-770001', 'elms',
           'Essay 2 draft (Section 0501) (1 student)', 'ENGL101-0501: Academic Writing',
           'ENGL101', '0501', 'assignment', NULL, '2026-10-09',
           'https://umd.instructure.com/calendar?include_contexts=course_1300003&month=10&year=2026#assignment_4410015',
           ?1, ?1)`,
      ).bind(now().toISOString()),
      env.DB.prepare(
        "INSERT INTO todo_done (user_id, uid, done_at) VALUES ('tstudent', 'event-assignment-override-770001', ?1)",
      ).bind(now().toISOString()),
      env.DB.prepare("UPDATE todo_feeds SET content_hash = NULL"),
    ]);
    await refetch(ELMS_FEED);
    expect(await item("event-assignment-override-770001")).toBeNull();
    expect(await item("event-assignment-4410015")).toMatchObject({
      title: "Essay 2 draft (Section 0501)",
    });
    expect(await done()).toContain("event-assignment-4410015");
  });

  it("don't jump to a different assignment", async () => {
    const phone = await connected();
    await phone.call("/api/todo/done", {
      uid: "event-assignment-4410003",
      done: true,
    });
    await refetch(
      ELMS_FEED.replace(
        "UID:event-assignment-4410003",
        "UID:event-assignment-4410093",
      ).replace("#assignment_4410003", "#assignment_4410093"),
    );
    expect(await done()).toEqual(["event-assignment-4410003"]);
  });
});

describe("items sealed with the account's key (0028)", () => {
  it("stores no title, course, section or link, only sealed words", async () => {
    await connected();
    const { results } = await env.DB.prepare("SELECT * FROM todo_items").all<
      Record<string, unknown>
    >();
    expect(results.length).toBeGreaterThan(0);
    for (const row of results) {
      expect(row).toMatchObject({
        title: "",
        course_label: null,
        course_code: null,
        section_code: null,
        link: null,
        sealed: expect.stringMatching(/^v1\.acct\./),
        digest: expect.stringMatching(/^i1\./),
      });
    }
    const stored = JSON.stringify(results);
    expect(stored).not.toMatch(/CMSC|ENGL|instructure|Project/);
    // Every item still opens, words and all.
    expect(await titles()).toContain("Project 2");
  });

  it("reads rows from before, and seals them in place without losing any", async () => {
    await connected();
    const before = await openedItems();
    // What a build before 0028 stored, for a file's item.
    await env.DB.prepare(
      `INSERT INTO todo_items (user_id, uid, source, title, course_label, course_code,
         section_code, kind, due_at, due_date, link, first_seen_at, updated_at)
       VALUES ('tstudent', 'file-legacy-1', 'file', 'Lab report', 'CHEM135-0101: General Chemistry',
         'CHEM135', '0101', 'assignment', NULL, '2026-10-01', NULL, ?1, ?1)`,
    )
      .bind(now().toISOString())
      .run();
    expect((await openedItems()).get("file-legacy-1")?.title).toBe(
      "Lab report",
    );
    const data = userData(env as unknown as UserDataEnv, { testMode: false });
    expect(await sealLegacyItems(data)).toEqual({ sealed: 1, left: 0 });
    const row = await env.DB.prepare(
      "SELECT * FROM todo_items WHERE uid = 'file-legacy-1'",
    ).first<Record<string, unknown>>();
    expect(JSON.stringify(row)).not.toContain("CHEM135");
    const after = await openedItems();
    expect(after.get("file-legacy-1")?.title).toBe("Lab report");
    expect(after.size).toBe(before.size + 1);
    expect(await sealLegacyItems(data)).toEqual({ sealed: 0, left: 0 });
  });

  it("leaves out an item whose words won't open, and lists the rest", async () => {
    await connected();
    const count = (await openedItems()).size;
    // Words moved to another row: bound to their uid, they won't open there.
    await env.DB.prepare(
      `UPDATE todo_items SET sealed = (SELECT sealed FROM todo_items
         WHERE uid = 'event-assignment-4410002')
       WHERE uid = 'event-assignment-4410001'`,
    ).run();
    const items = await openedItems();
    expect(items.size).toBe(count - 1);
    expect(items.has("event-assignment-4410001")).toBe(false);
  });
});

describe("the daily job's Todo pruning", () => {
  it("drops items due over 30 days ago and stale marks of gone items", async () => {
    const phone = await connected();
    await phone.call("/api/todo/done", {
      uid: "event-assignment-4410012",
      done: true,
    });
    await phone.call("/api/todo/done", {
      uid: "event-assignment-4410001",
      done: true,
    });
    // An orphan mark: its item left the feed long ago.
    await env.DB.prepare(
      "INSERT INTO todo_done (user_id, uid, done_at) VALUES ('tstudent', 'gone', ?1)",
    )
      .bind(at(clock - 40 * DAY))
      .run();
    // "Syllabus quiz" (2026-08-31) is over 30 days old by October 5th.
    clock = Date.parse("2026-10-05T13:07:00.000Z");
    await runDailyJob({ env: testEnv, now: now() });
    expect(await titles()).not.toContain("Syllabus quiz");
    const marks = await env.DB.prepare(
      "SELECT uid FROM todo_done ORDER BY uid",
    ).all<{ uid: string }>();
    // The quiz's mark is only days old, so it waits; the orphan goes.
    expect(marks.results.map((r) => r.uid)).toEqual([
      "event-assignment-4410001",
      "event-assignment-4410012",
    ]);
  });

  it("drops own tasks due over 30 days ago, and keeps undated ones with their marks", async () => {
    const phone = await connected();
    const save = (uid: string, dueDate: string | null) =>
      phone.call("/api/todo/save-task", {
        uid,
        title: uid,
        courseCode: null,
        dueDate,
        dueTime: null,
      });
    await save("own-old-reading-01", "2026-09-01");
    await save("own-this-week-001", "2026-09-30");
    await save("own-someday-00001", null);
    await phone.call("/api/todo/done", {
      uid: "own-someday-00001",
      done: true,
    });
    // Marked done long ago: its task is still here, so the mark stays.
    await env.DB.prepare("UPDATE todo_done SET done_at = ?1")
      .bind(at(clock - 40 * DAY))
      .run();
    clock = Date.parse("2026-10-05T13:07:00.000Z");
    await runDailyJob({ env: testEnv, now: now() });
    const tasks = await env.DB.prepare(
      "SELECT uid FROM todo_tasks ORDER BY uid",
    ).all<{ uid: string }>();
    expect(tasks.results.map((r) => r.uid)).toEqual([
      "own-someday-00001",
      "own-this-week-001",
    ]);
    expect(await env.DB.prepare("SELECT uid FROM todo_done").first("uid")).toBe(
      "own-someday-00001",
    );
  });
});
