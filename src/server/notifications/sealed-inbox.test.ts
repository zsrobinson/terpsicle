// The inbox's words sealed with the account's key (docs/DATA.md §7.1):
// what's stored says neither the words, the section nor a seat row's
// course, every read opens them, reading by course still works, and rows
// written before sealing read as they are until the daily job seals them.
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { findTestUser } from "~/core/auth";
import { seatTag } from "~/core/notifications";
import { fixtureTermId } from "~/fixtures";
import { upsertUser } from "../auth/store";
import { accountKeyPath, userDataForJob } from "../security/user-keys";
import {
  groupState,
  type InboxRow,
  inboxPage,
  markRead,
  sealLegacyInbox,
  unreadCount,
  unreadGroupItem,
  writeInboxRows,
} from "./inbox";

const now = new Date("2026-12-05T15:00:00.000Z");
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
const keys = () => userDataForJob(env);
const term = fixtureTermId;

beforeEach(async () => {
  await env.DB.batch(
    ["notifications", "users"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
  );
  for (const id of ["tstudent", "tclassmate"]) {
    const user = findTestUser(id);
    if (!user) throw new Error(`no test user ${id}`);
    await upsertUser(env.DB, user.identity, now);
    await env.USER_KEYS.delete(accountKeyPath(id));
  }
});

// Ids as alerts/notify.ts makes them: a sealed watch's index, never the section.

const seatRow = (
  section: string,
  id = `seat-open:${crypto.randomUUID()}`,
): InboxRow => ({
  id,
  groupKey: seatTag(term),
  title: `A seat opened in ${section}`,
  body: "Register before it's gone.",
  label: section,
  url: `/courses/${section.split("-")[0]}`,
  termId: term,
  courseCode: section.split("-")[0],
});

const stored = () =>
  env.DB.prepare(
    "SELECT id, title, body, label, url, course_code FROM notifications ORDER BY id",
  ).all<Record<string, string | null>>();

/** A row as a build from before sealing wrote it. */
const legacy = (userId: string, section: string, at: Date) =>
  env.DB.prepare(
    `INSERT INTO notifications
       (id, user_id, type, product, group_key, count, title, body, label, url,
        term_id, course_code, created_at)
     VALUES (?1, ?2, 'seat-open', 'schedule', ?3, 1, ?4, 'Old words.', ?5, '/old',
             ?6, ?7, ?8)`,
  )
    .bind(
      "old",
      userId,
      seatTag(term),
      `Old: ${section}`,
      section,
      term,
      section.split("-")[0],
      at.toISOString(),
    )
    .run();

describe("inbox words", () => {
  it("stores none of the words or the course, and opens them to show", async () => {
    await writeInboxRows(
      keys(),
      "tstudent",
      "seat-open",
      [seatRow("CMSC351-0101")],
      now,
    );
    const [row] = (await stored()).results;
    for (const column of ["title", "body", "label", "url"])
      expect(String(row?.[column])).toMatch(/^v1\.acct\./);
    expect(String(row?.course_code)).toMatch(/^i1\./);
    expect(JSON.stringify(row)).not.toContain("CMSC351");
    const page = await inboxPage(keys(), "tstudent", undefined);
    expect(page.rows).toHaveLength(1);
    expect(page.rows[0]).toMatchObject({
      title: "A seat opened in CMSC351-0101",
      body: "Register before it's gone.",
      url: "/courses/CMSC351",
      labels: ["CMSC351-0101"],
    });
  });

  it("lists a group's sections, newest first, for its push and its item", async () => {
    await writeInboxRows(
      keys(),
      "tstudent",
      "seat-open",
      [seatRow("CMSC351-0101")],
      now,
    );
    await writeInboxRows(
      keys(),
      "tstudent",
      "seat-open",
      [seatRow("MATH140-0201")],
      later(1),
    );
    const group = await groupState(keys(), "tstudent", seatTag(term), []);
    expect(group.count).toBe(2);
    expect(group.labels).toEqual(["MATH140-0201", "CMSC351-0101"]);
    const item = await unreadGroupItem(keys(), "tstudent", seatTag(term));
    expect(item?.labels).toEqual(["MATH140-0201", "CMSC351-0101"]);
    expect(item?.title).toBe("A seat opened in MATH140-0201");
  });

  it("reads a course's rows by the course, sealed or from before", async () => {
    await legacy("tstudent", "CMSC351-0201", now);
    await writeInboxRows(
      keys(),
      "tstudent",
      "seat-open",
      [seatRow("CMSC351-0101")],
      later(1),
    );
    await writeInboxRows(
      keys(),
      "tstudent",
      "seat-open",
      [seatRow("MATH140-0201")],
      later(2),
    );
    const unread = await markRead(
      keys(),
      "tstudent",
      { course: { termId: term, courseCode: "CMSC351" } },
      later(3),
    );
    expect(unread).toBe(1);
    const { results } = await env.DB.prepare(
      "SELECT id FROM notifications WHERE read_at IS NULL",
    ).all<{ id: string }>();
    expect(results).toHaveLength(1);
    const [left] = (await inboxPage(keys(), "tstudent", undefined)).rows.filter(
      (r) => r.read_at === null,
    );
    expect(left?.labels).toEqual(["MATH140-0201"]);
  });

  it("indexes a course differently for each account", async () => {
    await writeInboxRows(
      keys(),
      "tstudent",
      "seat-open",
      [seatRow("CMSC351-0101", "a")],
      now,
    );
    await writeInboxRows(
      keys(),
      "tclassmate",
      "seat-open",
      [seatRow("CMSC351-0101", "b")],
      now,
    );
    const [a, b] = (await stored()).results;
    expect(a?.course_code).not.toBe(b?.course_code);
  });

  it("leaves out a row that doesn't open, and the page still goes on", async () => {
    await writeInboxRows(
      keys(),
      "tstudent",
      "seat-open",
      [seatRow("CMSC351-0101", "seat-open:x")],
      now,
    );
    await writeInboxRows(
      keys(),
      "tstudent",
      "admin-urgent",
      [
        {
          id: "other",
          groupKey: "admin-urgent",
          title: "Held",
          body: "x",
          url: "/admin",
        },
      ],
      later(1),
    );
    // Its words moved to another row: bound to the id, they don't open there.
    await env.DB.prepare(
      `UPDATE notifications SET title = (SELECT title FROM notifications WHERE id = 'other')
       WHERE id = 'seat-open:x'`,
    ).run();
    const page = await inboxPage(keys(), "tstudent", undefined);
    expect(page.rows.map((r) => r.id)).toEqual(["other"]);
    expect(await unreadCount(env.DB, "tstudent")).toBe(2);
  });

  it("reads rows from before sealing, then seals them in place", async () => {
    await legacy("tstudent", "CMSC351-0201", now);
    await writeInboxRows(
      keys(),
      "tstudent",
      "seat-open",
      [seatRow("CMSC351-0101")],
      later(1),
    );
    const before = await inboxPage(keys(), "tstudent", undefined);
    expect(before.rows[0]?.labels).toEqual(["CMSC351-0101", "CMSC351-0201"]);

    expect(await sealLegacyInbox(keys())).toEqual({ sealed: 1, left: 0 });
    const old = (await stored()).results.find((r) => r.id === "old");
    expect(String(old?.title)).toMatch(/^v1\./);
    expect(String(old?.label)).toMatch(/^v1\./);
    expect(String(old?.course_code)).toMatch(/^i1\./);
    expect(JSON.stringify(old)).not.toContain("CMSC351");
    const after = await inboxPage(keys(), "tstudent", undefined);
    expect(after.rows[0]?.labels).toEqual(["CMSC351-0101", "CMSC351-0201"]);
    // Sealing twice changes nothing.
    expect(await sealLegacyInbox(keys())).toEqual({ sealed: 0, left: 0 });
    // Reading by course still finds it.
    await markRead(
      keys(),
      "tstudent",
      { course: { termId: term, courseCode: "CMSC351" } },
      later(2),
    );
    expect(await unreadCount(env.DB, "tstudent")).toBe(0);
  });
});
