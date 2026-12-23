// The inbox's rows in D1 (`notifications`, migrations/0016; V2.md §6.7):
// writing them (notify() does, for every type), a group's unread state for
// the grouped push, the unread count for the badge and the bar, a page of
// items, and reading them.
//
// A group's rows that are unread, or were read together (they share
// `read_at`), are one inbox item: its newest row gives the item's id and
// words, and its rows' counts add up.
//
// A row's words (title, body, label, url) are sealed with the person's
// account key, bound to the row's id and the column, and a seat row's
// course is that account's index of it (docs/DATA.md §7.1). Rows written
// before that read as they are until the daily job seals them. Chat rows
// keep their course and room plain: the digest and the course's object
// find them by those, and they hold no words.
import { z } from "zod";
import {
  type GroupedEvent,
  INBOX_PRODUCT,
  inboxCursor,
  readInboxCursor,
  todoDueTag,
} from "~/core/notifications";
import {
  INBOX_PAGE_SIZE,
  InboxProductSchema,
  type InboxType,
  InboxTypeSchema,
  type NotificationsReadInput,
} from "~/core/schema/notifications";
import { isSealed } from "../security/seal";
import {
  type AccountKey,
  INDEX_PREFIX,
  indexForAccount,
  openForAccount,
  sealForAccount,
  type UserData,
} from "../security/user-keys";
import { claimStatement, type DeliveryClaim } from "./store";

/** The sealed columns, in the order a row is sealed. */
const WORDS = ["title", "body", "label", "url"] as const;
type WordColumn = (typeof WORDS)[number];
const wordsWhere = (id: string, column: WordColumn) => ["inbox", id, column];

/** A seat row's course as stored: the account's index of it, per term. */
export function inboxCourseIndex(
  account: AccountKey,
  termId: string,
  courseCode: string,
): Promise<string> {
  return indexForAccount(account, ["inbox-course", termId], courseCode);
}

/**
 * A stored word as text: opened when sealed, as it is when written before
 * sealing (null stays null). Throws when sealed and it doesn't open.
 */
async function openWord(
  account: AccountKey | null,
  id: string,
  column: WordColumn,
  value: string | null,
): Promise<string | null> {
  if (value === null || !isSealed(value)) return value;
  if (!account) throw new Error("sealed inbox row and no account key");
  return openForAccount(account, wordsWhere(id, column), value);
}

/** The words as stored for one row: sealed, and a seat row's course indexed. */
async function sealedWords(
  account: AccountKey,
  type: InboxType,
  row: Pick<InboxRow, "id" | WordColumn | "termId" | "courseCode">,
): Promise<Record<WordColumn, string | null> & { courseCode: string | null }> {
  const seal = (column: WordColumn) => {
    const value = row[column];
    return value === undefined
      ? Promise.resolve(null)
      : sealForAccount(account, wordsWhere(row.id, column), value);
  };
  const [title, body, label, url, courseCode] = await Promise.all([
    seal("title"),
    seal("body"),
    seal("label"),
    seal("url"),
    type === "seat-open" && row.termId && row.courseCode
      ? inboxCourseIndex(account, row.termId, row.courseCode)
      : Promise.resolve(row.courseCode ?? null),
  ]);
  return { title, body, label, url, courseCode };
}

/** One row a notification writes. */
export interface InboxRow {
  /** The event's key, unique per person: a retried job writes nothing twice. */
  id: string;
  /** Its group: the push tag (`chatMentionTag`, `seatTag`, …). */
  groupKey: string;
  /** Events it stands for ("3 things due tomorrow"); 1 when absent. */
  count?: number;
  /** Words, for types whose words aren't user-written (never chat). */
  title?: string;
  body?: string;
  /** Seats: the section, for a group's list. */
  label?: string;
  /** Where it opens; chat's is built from its room when read. */
  url?: string;
  /** Chat and seats: reading the course reads its seat rows. */
  termId?: string;
  courseCode?: string;
  /** Chat: the message it's about. D1 never holds its text. */
  chat?: {
    roomId: string;
    /** The message a reply answers (stored as `thread_id`, from when replies were in threads); null otherwise. */
    threadId: string | null;
    seq: number;
    messageId: string;
    actorId: string;
  };
}

/**
 * Writes a notification's rows, their words sealed with the account's key
 * (made on the first). Returns the ids that are new (none: it was written
 * before).
 */
export async function writeInboxRows(
  data: UserData,
  userId: string,
  type: InboxType,
  rows: readonly InboxRow[],
  now: Date,
): Promise<string[]> {
  if (rows.length === 0) return [];
  const { db } = data;
  const account = await data.accountKey(userId, { create: true });
  if (!account) throw new Error("no account key for the inbox");
  const at = now.toISOString();
  const sealed = await Promise.all(
    rows.map((row) => sealedWords(account, type, row)),
  );
  const results = await db.batch<{ id: string }>(
    rows.map((row, i) =>
      db
        .prepare(
          `INSERT INTO notifications
             (id, user_id, type, product, group_key, count, title, body, label, url,
              term_id, course_code, room_id, thread_id, seq, message_id, actor_id, created_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18)
           ON CONFLICT (id) DO NOTHING
           RETURNING id`,
        )
        .bind(
          row.id,
          userId,
          type,
          INBOX_PRODUCT[type],
          row.groupKey,
          row.count ?? 1,
          sealed[i]?.title ?? null,
          sealed[i]?.body ?? null,
          sealed[i]?.label ?? null,
          sealed[i]?.url ?? null,
          row.termId ?? null,
          sealed[i]?.courseCode ?? null,
          row.chat?.roomId ?? null,
          row.chat?.threadId ?? null,
          row.chat?.seq ?? null,
          row.chat?.messageId ?? null,
          row.chat?.actorId ?? null,
          at,
        ),
    ),
  );
  return results.flatMap((r) => r.results.map((x) => x.id));
}

/** Which of these rows are still unread. */
export async function unreadOf(
  db: D1Database,
  userId: string,
  ids: readonly string[],
): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT id FROM notifications
       WHERE user_id = ?1 AND read_at IS NULL
         AND id IN (SELECT value FROM json_each(?2))`,
    )
    .bind(userId, JSON.stringify(ids))
    .all<{ id: string }>();
  return results.map((r) => r.id);
}

const GroupRowSchema = z.object({
  id: z.string(),
  count: z.number().int(),
  label: z.string().nullable(),
  actor_id: z.string().nullable(),
  created_at: z.string(),
});

/** A group's rows unread at once, at most (a group this big is words, not a list). */
const GROUP_ROWS_MAX = 500;

/**
 * A group's unread state now, for its push: how many events it stands for,
 * its sections (newest first), and its events other than `newIds`.
 */
export async function groupState(
  data: UserData,
  userId: string,
  groupKey: string,
  newIds: readonly string[],
): Promise<{
  count: number;
  labels: string[];
  events: GroupedEvent[];
  others: GroupedEvent[];
}> {
  const { results } = await data.db
    .prepare(
      `SELECT id, count, label, actor_id, created_at FROM notifications
       WHERE user_id = ?1 AND group_key = ?2 AND read_at IS NULL
       ORDER BY created_at DESC, id DESC LIMIT ?3`,
    )
    .bind(userId, groupKey, GROUP_ROWS_MAX)
    .all();
  const rows = results.map((r) => GroupRowSchema.parse(r));
  const account = rows.some((r) => r.label !== null && isSealed(r.label))
    ? await data.accountKey(userId)
    : null;
  // A label that doesn't open is left out of the list, not fatal.
  const labels = await Promise.all(
    rows.map((r) =>
      openWord(account, r.id, "label", r.label).catch(() => null),
    ),
  );
  const fresh = new Set(newIds);
  const event = (r: z.infer<typeof GroupRowSchema>): GroupedEvent => ({
    actorId: r.actor_id,
    createdAt: r.created_at,
  });
  return {
    count: rows.reduce((n, r) => n + r.count, 0),
    labels: labels.flatMap((label) => (label === null ? [] : [label])),
    events: rows.filter((r) => fresh.has(r.id)).map(event),
    others: rows.filter((r) => !fresh.has(r.id)).map(event),
  };
}

/** Events of `type` this person's inbox got since `since`, read or not (seat alerts' daily cap). */
export async function countInboxEvents(
  db: D1Database,
  userId: string,
  type: InboxType,
  since: Date,
): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM notifications
       WHERE user_id = ?1 AND type = ?2 AND created_at >= ?3`,
    )
    .bind(userId, type, since.toISOString())
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** Unread items (groups with an unread row): the bell's count and the app badge. Cheap. */
export async function unreadCount(
  db: D1Database,
  userId: string,
): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COUNT(DISTINCT group_key) AS n FROM notifications
       WHERE user_id = ?1 AND read_at IS NULL`,
    )
    .bind(userId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

const ItemRowSchema = z.object({
  id: z.string(),
  type: InboxTypeSchema,
  product: InboxProductSchema,
  group_key: z.string(),
  title: z.string().nullable(),
  body: z.string().nullable(),
  url: z.string().nullable(),
  term_id: z.string().nullable(),
  course_code: z.string().nullable(),
  room_id: z.string().nullable(),
  thread_id: z.string().nullable(),
  message_id: z.string().nullable(),
  actor_name: z.string().nullable(),
  created_at: z.string(),
  read_at: z.string().nullable(),
  n: z.number().int(),
  labels: z.string(),
});
export type InboxItemRow = Omit<z.infer<typeof ItemRowSchema>, "labels"> & {
  labels: string[];
};

/** Each row's id and label, as the item's query lists them. */
const LabelsSchema = z.array(z.tuple([z.string(), z.string()]));

/**
 * The item as stored, opened: null when it doesn't read or its words
 * don't open (left out, not fatal; the log has its id only).
 */
async function itemRow(
  data: UserData,
  userId: string,
  r: unknown,
): Promise<InboxItemRow | null> {
  const row = ItemRowSchema.safeParse(r);
  if (!row.success) return null;
  const listed = LabelsSchema.safeParse(JSON.parse(row.data.labels));
  const pairs = listed.success ? listed.data : [];
  const { id, title, body, url } = row.data;
  const sealed = [title, body, url, ...pairs.map(([, l]) => l)].some(
    (v) => v !== null && isSealed(v),
  );
  try {
    const account = sealed ? await data.accountKey(userId) : null;
    const [t, b, u, ...labels] = await Promise.all([
      openWord(account, id, "title", title),
      openWord(account, id, "body", body),
      openWord(account, id, "url", url),
      ...pairs.map(([rowId, label]) =>
        openWord(account, rowId, "label", label),
      ),
    ]);
    return {
      ...row.data,
      title: t ?? null,
      body: b ?? null,
      url: u ?? null,
      labels: labels.flatMap((l) => (l === null || l === undefined ? [] : [l])),
    };
  } catch {
    console.warn({ inbox: "row didn't open", id });
    return null;
  }
}

/**
 * One page of the inbox, newest first: each group's unread rows as one
 * item, and its rows read together as another. `before` is the previous
 * page's cursor. One more than a page is read, to know there's a next.
 */
export async function inboxPage(
  data: UserData,
  userId: string,
  before: string | undefined,
): Promise<{ rows: InboxItemRow[]; next: string | null }> {
  const cursor = before === undefined ? null : readInboxCursor(before);
  const { db } = data;
  // A single max() makes SQLite take the other bare columns from the
  // newest row of each group (https://sqlite.org/lang_select.html#bareagg).
  const { results } = await db
    .prepare(
      `WITH items AS (
         SELECT id, type, product, group_key, title, body, url, term_id,
                course_code, room_id, thread_id, message_id, actor_id,
                MAX(created_at) AS created_at, read_at, SUM(count) AS n,
                json_group_array(json_array(id, label)) FILTER (WHERE label IS NOT NULL) AS labels
         FROM (SELECT * FROM notifications WHERE user_id = ?1
               ORDER BY created_at DESC, id DESC)
         GROUP BY group_key, COALESCE(read_at, '')
       )
       SELECT i.*, u.name AS actor_name FROM items i
       LEFT JOIN users u ON u.id = i.actor_id
       WHERE ?2 IS NULL OR i.created_at < ?2 OR (i.created_at = ?2 AND i.id < ?3)
       ORDER BY i.created_at DESC, i.id DESC
       LIMIT ?4`,
    )
    .bind(
      userId,
      cursor?.createdAt ?? null,
      cursor?.id ?? null,
      INBOX_PAGE_SIZE + 1,
    )
    .all();
  // A row that doesn't read is left out, not fatal: the rest still show.
  // The cursor and whether there's a next go by what was read, so an item
  // left out never ends the list early.
  const page = results.slice(0, INBOX_PAGE_SIZE);
  const last = ItemRowSchema.pick({ id: true, created_at: true }).safeParse(
    page.at(-1),
  );
  const rows = (
    await Promise.all(page.map((r) => itemRow(data, userId, r)))
  ).flatMap((r) => r ?? []);
  return {
    rows,
    next:
      results.length > INBOX_PAGE_SIZE && last.success
        ? inboxCursor({ createdAt: last.data.created_at, id: last.data.id })
        : null,
  };
}

/**
 * Marks rows read, all at the same time, so each read item stays one
 * item. Ids read their whole item: the group's unread rows up to the
 * newest the id names (not one that arrived since). Returns unread after.
 */
export async function markRead(
  data: UserData,
  userId: string,
  input: NotificationsReadInput,
  now: Date,
): Promise<number> {
  const { db } = data;
  const at = now.toISOString();
  const statements: D1PreparedStatement[] = [];
  const update = (where: string, ...args: unknown[]) =>
    statements.push(
      db
        .prepare(
          `UPDATE notifications SET read_at = ?2
           WHERE user_id = ?1 AND read_at IS NULL AND ${where}`,
        )
        .bind(userId, at, ...args),
    );
  if (input.all) update("1 = 1");
  if (input.ids)
    update(
      `EXISTS (SELECT 1 FROM notifications r
               WHERE r.user_id = ?1 AND r.id IN (SELECT value FROM json_each(?3))
                 AND r.group_key = notifications.group_key
                 AND r.created_at >= notifications.created_at)`,
      JSON.stringify(input.ids),
    );
  if (input.course) {
    // Its rows hold the account's index of the course; older ones, the code.
    const account = await data.accountKey(userId);
    const { termId, courseCode } = input.course;
    const index = account
      ? await inboxCourseIndex(account, termId, courseCode)
      : courseCode;
    update(
      "type = 'seat-open' AND term_id = ?3 AND course_code IN (?4, ?5)",
      termId,
      courseCode,
      index,
    );
  }
  if (input.day) update("group_key = ?3", todoDueTag(input.day));
  if (statements.length > 0) await db.batch(statements);
  return unreadCount(db, userId);
}

// ---------- Quiet hours (V2 §6.7) ----------

/** Marks rows whose push waits for 8am. */
export async function holdPush(
  db: D1Database,
  userId: string,
  ids: readonly string[],
  now: Date,
): Promise<void> {
  if (ids.length === 0) return;
  await db
    .prepare(
      `UPDATE notifications SET push_held_at = ?3
       WHERE user_id = ?1 AND id IN (SELECT value FROM json_each(?2))`,
    )
    .bind(userId, JSON.stringify(ids), now.toISOString())
    .run();
}

/**
 * Holds an event's rows and claims its delivery, both or neither: claimed
 * alone, a retry would take the push for one that's waiting. False when it
 * was claimed before, and nothing is held again.
 */
export async function claimAndHold(
  db: D1Database,
  claim: DeliveryClaim,
  ids: readonly string[],
): Promise<boolean> {
  const [, claimed] = await db.batch([
    db
      .prepare(
        `UPDATE notifications SET push_held_at = ?3
         WHERE user_id = ?1 AND id IN (SELECT value FROM json_each(?2))
           AND NOT EXISTS (SELECT 1 FROM notification_deliveries
                           WHERE dedupe_key = ?4)`,
      )
      .bind(
        claim.userId,
        JSON.stringify(ids),
        claim.now.toISOString(),
        claim.dedupeKey,
      ),
    claimStatement(db, claim),
  ]);
  return (claimed?.results.length ?? 0) > 0;
}

const HeldGroupSchema = z.object({
  user_id: z.string(),
  group_key: z.string(),
});

/** Groups with a push waiting, at most `limit` (a later run takes the rest). */
export async function heldGroups(
  db: D1Database,
  limit: number,
): Promise<{ userId: string; groupKey: string }[]> {
  const { results } = await db
    .prepare(
      `SELECT DISTINCT user_id, group_key FROM notifications
       WHERE push_held_at IS NOT NULL LIMIT ?1`,
    )
    .bind(limit)
    .all();
  return results.flatMap((r) => {
    const row = HeldGroupSchema.safeParse(r);
    return row.success
      ? [{ userId: row.data.user_id, groupKey: row.data.group_key }]
      : [];
  });
}

const TakenRowSchema = z.object({
  id: z.string(),
  created_at: z.string(),
  read_at: z.string().nullable(),
});

/**
 * Takes a group's waiting push: clears its marks in one statement, so two
 * runs can't both send it. The rows still unread, to mark again if the push
 * can't be tried; none when it was read since, and sends nothing.
 */
export async function takeHeldGroup(
  db: D1Database,
  userId: string,
  groupKey: string,
): Promise<{ id: string; createdAt: string }[]> {
  const { results } = await db
    .prepare(
      `UPDATE notifications SET push_held_at = NULL
       WHERE user_id = ?1 AND group_key = ?2 AND push_held_at IS NOT NULL
       RETURNING id, created_at, read_at`,
    )
    .bind(userId, groupKey)
    .all();
  return results.flatMap((r) => {
    const row = TakenRowSchema.parse(r);
    return row.read_at === null
      ? [{ id: row.id, createdAt: row.created_at }]
      : [];
  });
}

/** A group's unread rows as one inbox item (as `inboxPage` makes it), or null. */
export async function unreadGroupItem(
  data: UserData,
  userId: string,
  groupKey: string,
): Promise<InboxItemRow | null> {
  const row = await data.db
    .prepare(
      `WITH items AS (
         SELECT id, type, product, group_key, title, body, url, term_id,
                course_code, room_id, thread_id, message_id, actor_id,
                MAX(created_at) AS created_at, read_at, SUM(count) AS n,
                json_group_array(json_array(id, label)) FILTER (WHERE label IS NOT NULL) AS labels
         FROM (SELECT * FROM notifications
               WHERE user_id = ?1 AND group_key = ?2 AND read_at IS NULL
               ORDER BY created_at DESC, id DESC)
         GROUP BY group_key
       )
       SELECT i.*, u.name AS actor_name FROM items i
       LEFT JOIN users u ON u.id = i.actor_id`,
    )
    .bind(userId, groupKey)
    .first();
  return row ? itemRow(data, userId, row) : null;
}

// ---------- Sealing rows written before sealing ----------

/** SQL for a row the daily job still has to seal. */
const LEGACY_ROW = `(${WORDS.map((c) => `${c} NOT GLOB 'v1.*'`).join(" OR ")}
  OR (type = 'seat-open' AND course_code NOT GLOB 'i1.*'))`;

const LegacyRowSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  type: InboxTypeSchema,
  title: z.string().nullable(),
  body: z.string().nullable(),
  label: z.string().nullable(),
  url: z.string().nullable(),
  term_id: z.string().nullable(),
  course_code: z.string().nullable(),
});

/**
 * Seals up to `limit` rows written before sealing, in place: their words,
 * and a seat row's course as the account's index. A row changed since it
 * was read (read, or sealed by another run) is left for the next run.
 * Returns how many were sealed and how many are still plain.
 */
export async function sealLegacyInbox(
  data: UserData,
  limit = 500,
): Promise<{ sealed: number; left: number }> {
  const { db } = data;
  const { results } = await db
    .prepare(
      `SELECT id, user_id, type, title, body, label, url, term_id, course_code
       FROM notifications WHERE ${LEGACY_ROW} ORDER BY id LIMIT ?1`,
    )
    .bind(limit)
    .all();
  const statements: D1PreparedStatement[] = [];
  for (const raw of results) {
    const row = LegacyRowSchema.safeParse(raw);
    if (!row.success) continue;
    const r = row.data;
    const account = await data.accountKey(r.user_id, { create: true });
    if (!account) continue;
    const plain = (v: string | null) =>
      v === null || isSealed(v) ? undefined : v;
    const next = await sealedWords(account, r.type, {
      id: r.id,
      title: plain(r.title),
      body: plain(r.body),
      label: plain(r.label),
      url: plain(r.url),
      termId: r.term_id ?? undefined,
      courseCode:
        r.course_code !== null && !r.course_code.startsWith(INDEX_PREFIX)
          ? r.course_code
          : undefined,
    });
    const keep = (column: WordColumn) => next[column] ?? r[column];
    statements.push(
      db
        .prepare(
          `UPDATE notifications
           SET title = ?3, body = ?4, label = ?5, url = ?6, course_code = ?7
           WHERE id = ?1 AND user_id = ?2 AND title IS ?8 AND body IS ?9
             AND label IS ?10 AND url IS ?11 AND course_code IS ?12`,
        )
        .bind(
          r.id,
          r.user_id,
          keep("title"),
          keep("body"),
          keep("label"),
          keep("url"),
          next.courseCode ?? r.course_code,
          r.title,
          r.body,
          r.label,
          r.url,
          r.course_code,
        ),
    );
  }
  const done = statements.length === 0 ? [] : await db.batch(statements);
  const sealed = done.reduce((n, d) => n + (d.meta.changes ?? 0), 0);
  const left = await db
    .prepare(`SELECT COUNT(*) AS n FROM notifications WHERE ${LEGACY_ROW}`)
    .first<{ n: number }>();
  return { sealed, left: left?.n ?? 0 };
}
