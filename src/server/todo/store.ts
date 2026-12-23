// D1 access for Todo (docs/V3.md §3.4). Every row read is validated. Feed rows
// are always read by naming their columns: the sealed link isn't one of
// them (only crypto.ts reads or writes it).
import { z } from "zod";
import { addDays } from "~/core/ics/dates";
import {
  type CourseCode,
  CourseCodeSchema,
  type FeedItem,
  FeedItemKindSchema,
  FeedSourceSchema,
  type IsoDate,
  IsoDateSchema,
  IsoDateTimeSchema,
  SectionCodeSchema,
  TODO_WINDOW_PAST_DAYS,
  type TodoFeedState,
  TodoFeedStatusSchema,
  type TodoFetchError,
  TodoFetchErrorSchema,
  type TodoItem,
  TodoTaskUidSchema,
} from "~/core/schema";
import { newYorkDateOf } from "~/core/time/zones";
import { ownTaskItem } from "~/core/todo";
import { isSealed, UNSEALED } from "../security/seal";
import {
  type AccountKey,
  indexForAccount,
  openForAccount,
  SealedDataError,
  sealForAccount,
  type UserData,
} from "../security/user-keys";
import type { FeedOwner } from "./crypto";

export const TodoFeedRowSchema = z.object({
  user_id: z.string(),
  source: z.literal("elms"),
  status: TodoFeedStatusSchema,
  created_at: IsoDateTimeSchema,
  next_fetch_at: IsoDateTimeSchema,
  last_fetch_at: IsoDateTimeSchema.nullable(),
  last_success_at: IsoDateTimeSchema.nullable(),
  failure_count: z.number().int().min(0),
  last_error: TodoFetchErrorSchema.nullable().catch(null),
  gone_strikes: z.number().int().min(0),
  gone_at: IsoDateTimeSchema.nullable(),
  etag: z.string().nullable(),
  last_modified: z.string().nullable(),
  content_hash: z.string().nullable(),
  item_count: z.number().int().min(0),
  last_opened_at: IsoDateTimeSchema,
});
export type TodoFeedRow = z.infer<typeof TodoFeedRowSchema>;

const FEED_COLUMNS = Object.keys(TodoFeedRowSchema.shape).join(", ");

export const TodoItemRowSchema = z.object({
  user_id: z.string(),
  uid: z.string(),
  source: FeedSourceSchema,
  title: z.string(),
  course_label: z.string().nullable(),
  course_code: CourseCodeSchema.nullable(),
  section_code: SectionCodeSchema.nullable(),
  kind: FeedItemKindSchema,
  due_at: IsoDateTimeSchema.nullable(),
  due_date: IsoDateSchema,
  link: z.string().nullable(),
  first_seen_at: IsoDateTimeSchema,
  updated_at: IsoDateTimeSchema,
});
/**
 * An item as stored (0028): a sealed row keeps `title` empty and its words
 * in `sealed`; a row from before has `sealed` null and its words in place.
 */
const StoredItemRowSchema = TodoItemRowSchema.extend({
  title: z.string(),
  course_code: z.string().nullable(),
  section_code: z.string().nullable(),
  sealed: z.string().nullable(),
});
type StoredItemRow = z.infer<typeof StoredItemRowSchema>;

/** What `sealed` holds, opened. */
const SealedItemSchema = z.object({
  title: z.string().min(1),
  courseLabel: z.string().nullable(),
  courseCode: CourseCodeSchema.nullable(),
  sectionCode: SectionCodeSchema.nullable(),
  link: z.string().nullable(),
});
type SealedItem = z.infer<typeof SealedItemSchema>;

export const feedOwner = (row: TodoFeedRow): FeedOwner => ({
  userId: row.user_id,
  source: row.source,
});

export function feedState(row: TodoFeedRow): TodoFeedState {
  return {
    source: row.source,
    status: row.status,
    lastSuccessAt: row.last_success_at,
    lastFetchAt: row.last_fetch_at,
    lastError: row.last_error,
    itemCount: row.item_count,
  };
}

function toItem(row: StoredItemRow, words: SealedItem): TodoItem {
  return {
    uid: row.uid,
    source: row.source,
    kind: row.kind,
    dueAt: row.due_at,
    dueDate: row.due_date,
    ...words,
  };
}

/** Where an item's words live: bound to the account and the item's uid. */
const itemWhere = (uid: string) => ["todo-item", uid];

/** A row's words: opened when sealed, as stored otherwise. Throws if they won't open. */
async function itemWords(
  data: UserData,
  row: StoredItemRow,
): Promise<SealedItem> {
  if (row.sealed === null)
    return SealedItemSchema.parse({
      title: row.title,
      courseLabel: row.course_label,
      courseCode: row.course_code,
      sectionCode: row.section_code,
      link: row.link,
    });
  const account = await data.accountKey(row.user_id);
  if (!account) throw new SealedDataError();
  const text = await openForAccount(account, itemWhere(row.uid), row.sealed);
  return SealedItemSchema.parse(JSON.parse(text));
}

// ---------- Feeds ----------

export async function getFeed(
  db: D1Database,
  userId: string,
): Promise<TodoFeedRow | null> {
  const row = await db
    .prepare(
      `SELECT ${FEED_COLUMNS} FROM todo_feeds WHERE user_id = ?1 AND source = 'elms'`,
    )
    .bind(userId)
    .first();
  return row ? TodoFeedRowSchema.parse(row) : null;
}

/**
 * "Due tomorrow" was turned on: a feed paused while it was off (V3.md
 * §3.5) is active again and fetched at the next run, so the reminder has
 * fresh items to read.
 */
export async function resumePausedFeed(
  db: D1Database,
  userId: string,
  now: Date,
): Promise<void> {
  await db
    .prepare(
      `UPDATE todo_feeds SET status = 'active', next_fetch_at = ?2
       WHERE user_id = ?1 AND status = 'paused'`,
    )
    .bind(userId, now.toISOString())
    .run();
}

/**
 * Active feeds due by `now`, the longest-waiting first, of people whose
 * account is active: one waiting to be deleted is never fetched again, as
 * seat watches and "Due tomorrow" skip it.
 */
export async function dueFeeds(
  db: D1Database,
  now: Date,
  limit: number,
): Promise<TodoFeedRow[]> {
  const { results } = await db
    .prepare(
      `SELECT ${FEED_COLUMNS.split(", ")
        .map((c) => `f.${c}`)
        .join(", ")} FROM todo_feeds f
       JOIN users u ON u.id = f.user_id AND u.status = 'active'
       WHERE f.status = 'active' AND f.next_fetch_at <= ?1
       ORDER BY f.next_fetch_at LIMIT ?2`,
    )
    .bind(now.toISOString(), limit)
    .all();
  return results.map((r) => TodoFeedRowSchema.parse(r));
}

/** What a fetch that worked changes on the feed row. */
export interface FeedSuccess {
  now: Date;
  /** `paused` stops the cron fetching it until /todo is opened. */
  next: { status: "active"; at: Date } | { status: "paused" };
  /** A new body's validators and hash; null keeps the stored ones (a 304). */
  body: {
    etag: string | null;
    lastModified: string | null;
    hash: string;
  } | null;
  /** Set when the items were rewritten. */
  itemCount: number | null;
  /** The person has /todo open: this counts as opening it. */
  opened: boolean;
}

export function feedSuccessStatement(
  db: D1Database,
  owner: FeedOwner,
  s: FeedSuccess,
): D1PreparedStatement {
  const at = s.now.toISOString();
  return db
    .prepare(
      `UPDATE todo_feeds SET
         status = ?3, next_fetch_at = ?4, last_fetch_at = ?5, last_success_at = ?5,
         failure_count = 0, last_error = NULL, gone_strikes = 0, gone_at = NULL,
         etag = CASE WHEN ?6 THEN ?7 ELSE etag END,
         last_modified = CASE WHEN ?6 THEN ?8 ELSE last_modified END,
         content_hash = CASE WHEN ?6 THEN ?9 ELSE content_hash END,
         item_count = COALESCE(?10, item_count),
         last_opened_at = CASE WHEN ?11 THEN ?5 ELSE last_opened_at END
       WHERE user_id = ?1 AND source = ?2`,
    )
    .bind(
      owner.userId,
      owner.source,
      s.next.status,
      s.next.status === "active" ? s.next.at.toISOString() : at,
      at,
      s.body ? 1 : 0,
      s.body?.etag ?? null,
      s.body?.lastModified ?? null,
      s.body?.hash ?? null,
      s.itemCount,
      s.opened ? 1 : 0,
    );
}

export interface FeedFailure {
  now: Date;
  code: TodoFetchError;
  failures: number;
  goneStrikes: number;
  goneAt: Date | null;
  broken: boolean;
  nextAt: Date;
  opened: boolean;
}

export function feedFailureStatement(
  db: D1Database,
  owner: FeedOwner,
  f: FeedFailure,
): D1PreparedStatement {
  const at = f.now.toISOString();
  return db
    .prepare(
      `UPDATE todo_feeds SET
         status = CASE WHEN ?3 THEN 'broken' ELSE status END,
         next_fetch_at = ?4, last_fetch_at = ?5, failure_count = ?6, last_error = ?7,
         gone_strikes = ?8, gone_at = ?9,
         last_opened_at = CASE WHEN ?10 THEN ?5 ELSE last_opened_at END
       WHERE user_id = ?1 AND source = ?2`,
    )
    .bind(
      owner.userId,
      owner.source,
      f.broken ? 1 : 0,
      f.nextAt.toISOString(),
      at,
      f.failures,
      f.code,
      f.goneStrikes,
      f.goneAt?.toISOString() ?? null,
      f.opened ? 1 : 0,
    );
}

/**
 * The person opened /todo: noted at most once an hour (it sets the cadence),
 * and a paused feed is active again and due at once.
 */
export async function markOpened(
  db: D1Database,
  row: TodoFeedRow,
  now: Date,
  minGapMs: number,
): Promise<TodoFeedRow> {
  const stale = now.getTime() - Date.parse(row.last_opened_at) >= minGapMs;
  if (!stale && row.status !== "paused") return row;
  const at = now.toISOString();
  const resume = row.status === "paused";
  await db
    .prepare(
      `UPDATE todo_feeds SET last_opened_at = ?3,
         status = CASE WHEN status = 'paused' THEN 'active' ELSE status END,
         next_fetch_at = CASE WHEN status = 'paused' THEN ?3 ELSE next_fetch_at END
       WHERE user_id = ?1 AND source = ?2`,
    )
    .bind(row.user_id, row.source, at)
    .run();
  return {
    ...row,
    last_opened_at: at,
    ...(resume ? { status: "active" as const, next_fetch_at: at } : {}),
  };
}

/** Disconnecting: the feed, its items, and done marks for anything but file items. */
export function disconnectStatements(
  db: D1Database,
  userId: string,
): D1PreparedStatement[] {
  return [
    db
      .prepare("DELETE FROM todo_feeds WHERE user_id = ?1 AND source = 'elms'")
      .bind(userId),
    db
      .prepare("DELETE FROM todo_items WHERE user_id = ?1 AND source = 'elms'")
      .bind(userId),
    // Own tasks keep theirs: they aren't ELMS's.
    db
      .prepare(
        `DELETE FROM todo_done WHERE user_id = ?1
         AND uid NOT IN (SELECT uid FROM todo_items WHERE user_id = ?1)
         AND uid NOT IN (SELECT uid FROM todo_tasks WHERE user_id = ?1)`,
      )
      .bind(userId),
  ];
}

// ---------- Items ----------

/** The words an item keeps sealed, in a fixed order (the digest hashes this text). */
const itemWordsJson = (item: FeedItem): string =>
  JSON.stringify({
    title: item.title,
    courseLabel: item.courseLabel,
    courseCode: item.courseCodes[0] ?? null,
    sectionCode: item.sectionCode,
    link: item.link,
  } satisfies SealedItem);

/** The `#assignment_<id>` end of an ELMS link, or '' without one. */
function assignmentOf(link: string | null): string {
  const at = link?.indexOf("#assignment_") ?? -1;
  return link && at >= 0 ? link.slice(at) : "";
}

/** An item's stored columns: its words sealed, and the indexes the SQL compares. */
async function storedItem(
  account: AccountKey,
  item: {
    uid: string;
    kind: string;
    dueAt: string | null;
    dueDate: string;
    words: string;
    link: string | null;
  },
) {
  const assignment = assignmentOf(item.link);
  const [sealed, digest, assignmentIndex] = await Promise.all([
    sealForAccount(account, itemWhere(item.uid), item.words),
    indexForAccount(account, itemWhere(item.uid), item.words),
    assignment === ""
      ? Promise.resolve("")
      : indexForAccount(account, ["todo-assignment"], assignment),
  ]);
  return {
    uid: item.uid,
    sealed,
    digest,
    assignment: assignmentIndex,
    kind: item.kind,
    due_at: item.dueAt,
    due_date: item.dueDate,
  };
}

/** Compared to decide whether a stored row changed. */
const CHANGED = ["digest", "kind", "due_at", "due_date"];
/** Written with them (`digest` differs whenever these do). */
const WRITTEN = [...CHANGED, "sealed", "assignment"];

/**
 * Statements that seal, in place, this person's rows of `source` from
 * before 0028 (only while they're still as read), so the statements after
 * them compare and match sealed rows only.
 */
async function sealLegacyItemsStatements(
  data: UserData,
  account: AccountKey,
  userId: string,
  source: "elms" | "file" | null,
): Promise<D1PreparedStatement[]> {
  const { db } = data;
  const { results } = await db
    .prepare(
      `SELECT * FROM todo_items WHERE user_id = ?1 AND sealed IS NULL
       AND (?2 IS NULL OR source = ?2)`,
    )
    .bind(userId, source)
    .all();
  const statements: D1PreparedStatement[] = [];
  for (const raw of results) {
    const parsed = StoredItemRowSchema.safeParse(raw);
    if (!parsed.success) continue;
    const row = parsed.data;
    const words = await itemWords(data, row).catch(() => null);
    if (!words) continue;
    const stored = await storedItem(account, {
      uid: row.uid,
      kind: row.kind,
      dueAt: row.due_at,
      dueDate: row.due_date,
      words: JSON.stringify(words),
      link: words.link,
    });
    statements.push(
      db
        .prepare(
          `UPDATE todo_items SET sealed = ?3, digest = ?4, assignment = ?5,
             title = '', course_label = NULL, course_code = NULL,
             section_code = NULL, link = NULL
           WHERE user_id = ?1 AND uid = ?2 AND sealed IS NULL AND title = ?6`,
        )
        .bind(
          userId,
          row.uid,
          stored.sealed,
          stored.digest,
          stored.assignment,
          row.title,
        ),
    );
  }
  return statements;
}

/**
 * Makes a source's items exactly `items`: this person's rows from before
 * sealing sealed in place, done marks carried to a new UID, an upsert that
 * writes only rows that changed, and a delete of the ones that are gone.
 * Done marks aren't deleted (pruning takes them later). Feed items replace
 * a file item with the same UID; file items never replace a feed item.
 * Every item's words are sealed with the account's key (made on the first).
 *
 * A Canvas assignment whose UID changed (it was stored under an override's
 * UID before `parseIcs` read overrides as their assignment) keeps its done
 * mark: an item that comes in under a new UID takes the mark of the item
 * it replaces, matched by the assignment its ELMS link points at (its
 * blind index, `assignment`).
 */
export async function replaceItemsStatements(
  data: UserData,
  userId: string,
  source: "elms" | "file",
  items: readonly FeedItem[],
  now: Date,
): Promise<D1PreparedStatement[]> {
  const { db } = data;
  const account = await data.accountKey(userId, { create: true });
  if (!account) throw new SealedDataError();
  const legacy = await sealLegacyItemsStatements(data, account, userId, null);
  const stored = await Promise.all(
    items.map((item) =>
      storedItem(account, {
        uid: item.uid,
        kind: item.kind,
        dueAt: item.dueAt,
        dueDate: item.dueDate,
        words: itemWordsJson(item),
        link: item.link,
      }),
    ),
  );
  const json = JSON.stringify(stored);
  const col = (name: string) => `json_extract(value, '$.${name}')`;
  const fromFile = source === "file";
  const carry = db
    .prepare(
      `INSERT OR IGNORE INTO todo_done (user_id, uid, done_at)
       SELECT ?1, ${col("uid")}, MIN(d.done_at)
       FROM json_each(?3)
       JOIN todo_items o ON o.user_id = ?1 AND o.source = ?2
         AND o.uid <> ${col("uid")}
         AND o.assignment = ${col("assignment")}
       JOIN todo_done d ON d.user_id = ?1 AND d.uid = o.uid
       WHERE ${col("assignment")} <> ''
       GROUP BY ${col("uid")}`,
    )
    .bind(userId, source, json);
  const upsert = db
    .prepare(
      `INSERT INTO todo_items (user_id, uid, source, title, ${WRITTEN.join(", ")}, first_seen_at, updated_at)
       SELECT ?1, ${col("uid")}, ?2, '', ${WRITTEN.map(col).join(", ")}, ?3, ?3
       FROM json_each(?4)
       WHERE ${
         fromFile
           ? `NOT EXISTS (SELECT 1 FROM todo_items t WHERE t.user_id = ?1 AND t.uid = ${col("uid")} AND t.source = 'elms')`
           : "true"
       }
       ON CONFLICT (user_id, uid) DO UPDATE SET
         source = excluded.source,
         ${WRITTEN.map((c) => `${c} = excluded.${c}`).join(", ")},
         title = '', course_label = NULL, course_code = NULL,
         section_code = NULL, link = NULL,
         updated_at = excluded.updated_at
       WHERE ${fromFile ? "todo_items.source = 'file' AND " : ""}(todo_items.source IS NOT excluded.source OR ${CHANGED.map(
         (c) => `todo_items.${c} IS NOT excluded.${c}`,
       ).join(" OR ")})`,
    )
    .bind(userId, source, now.toISOString(), json);
  const prune = db
    .prepare(
      `DELETE FROM todo_items WHERE user_id = ?1 AND source = ?2
       AND uid NOT IN (SELECT ${col("uid")} FROM json_each(?3))`,
    )
    .bind(userId, source, json);
  return [...legacy, carry, upsert, prune];
}

/**
 * Seals up to `limit` people's items from before 0028 in place (the daily
 * job; a refresh seals its person's first). Returns how many rows were
 * sealed and how many are still plain.
 */
export async function sealLegacyItems(
  data: UserData,
  limit = 50,
): Promise<{ sealed: number; left: number }> {
  const { db } = data;
  const { results } = await db
    .prepare(
      "SELECT DISTINCT user_id FROM todo_items WHERE sealed IS NULL LIMIT ?1",
    )
    .bind(limit)
    .all<{ user_id: string }>();
  let sealed = 0;
  for (const { user_id: userId } of results) {
    const account = await data.accountKey(userId, { create: true });
    if (!account) continue;
    const statements = await sealLegacyItemsStatements(
      data,
      account,
      userId,
      null,
    );
    if (statements.length === 0) continue;
    const done = await db.batch(statements);
    sealed += done.reduce((n, d) => n + (d.meta.changes ?? 0), 0);
  }
  // A build from before 0028, still serving while a deploy rolls out, may
  // have written words in place over a sealed row: the sealed value wins
  // on every read, so the plain copy goes.
  const cleared = await db
    .prepare(
      `UPDATE todo_items SET title = '', course_label = NULL, course_code = NULL,
         section_code = NULL, link = NULL
       WHERE sealed IS NOT NULL AND (title <> '' OR course_label IS NOT NULL
         OR course_code IS NOT NULL OR section_code IS NOT NULL OR link IS NOT NULL)`,
    )
    .run();
  sealed += cleared.meta.changes ?? 0;
  const left = await db
    .prepare("SELECT COUNT(*) AS n FROM todo_items WHERE sealed IS NULL")
    .first<{ n: number }>();
  return { sealed, left: left?.n ?? 0 };
}

/** The UIDs of a person's feed items. */
export async function feedItemUids(
  db: D1Database,
  userId: string,
): Promise<Set<string>> {
  const { results } = await db
    .prepare(
      "SELECT uid FROM todo_items WHERE user_id = ?1 AND source = 'elms'",
    )
    .bind(userId)
    .all<{ uid: unknown }>();
  return new Set(
    results.flatMap((r) => (typeof r.uid === "string" ? [r.uid] : [])),
  );
}

/** Items due from `from` through `to` (all of them without a range), soonest first. */
export async function listItems(
  data: UserData,
  userId: string,
  range: { from: IsoDate; to: IsoDate } | null,
): Promise<TodoItem[]> {
  const { results } = await data.db
    .prepare(
      `SELECT * FROM todo_items WHERE user_id = ?1
       AND (?2 IS NULL OR due_date BETWEEN ?2 AND ?3)`,
    )
    .bind(userId, range?.from ?? null, range?.to ?? null)
    .all();
  const rows = results.map((r) => StoredItemRowSchema.parse(r));
  // An item whose words won't open (its key is gone) is left out and
  // counted in the log, never named; the rest still show.
  let unreadable = 0;
  const items = (
    await Promise.all(
      rows.map((row) =>
        itemWords(data, row).then(
          (words) => toItem(row, words),
          () => {
            unreadable++;
            return null;
          },
        ),
      ),
    )
  ).flatMap((item) => item ?? []);
  if (unreadable > 0) console.warn({ todo: "items didn't open", unreadable });
  return items.sort(compareItems);
}

/** Whether a person has any item or task, whenever it's due. */
export async function hasAny(db: D1Database, userId: string): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT EXISTS (SELECT 1 FROM todo_items WHERE user_id = ?1)
         OR EXISTS (SELECT 1 FROM todo_tasks WHERE user_id = ?1) AS has`,
    )
    .bind(userId)
    .first<{ has: number }>();
  return row?.has === 1;
}

/** Whether a person has this item or own task, whenever it's due. */
export async function hasItem(
  db: D1Database,
  userId: string,
  uid: string,
): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT EXISTS (SELECT 1 FROM todo_items WHERE user_id = ?1 AND uid = ?2)
         OR EXISTS (SELECT 1 FROM todo_tasks WHERE user_id = ?1 AND uid = ?2) AS has`,
    )
    .bind(userId, uid)
    .first<{ has: number }>();
  return row?.has === 1;
}

/** Soonest first: by date, an all-day item before timed ones, then time, title and uid. */
function compareItems(a: TodoItem, b: TodoItem): number {
  return (
    compareNullable(a.dueDate, b.dueDate) ||
    Number(a.dueAt !== null) - Number(b.dueAt !== null) ||
    compareNullable(a.dueAt, b.dueAt) ||
    compareNullable(a.title, b.title) ||
    compareNullable(a.uid, b.uid)
  );
}

/** Of these items, the ones marked done. */
export async function doneAmong(
  db: D1Database,
  userId: string,
  uids: readonly string[],
): Promise<string[]> {
  if (uids.length === 0) return [];
  const { results } = await db
    .prepare(
      `SELECT uid FROM todo_done WHERE user_id = ?1
       AND uid IN (SELECT value FROM json_each(?2)) ORDER BY uid`,
    )
    .bind(userId, JSON.stringify(uids))
    .all<{ uid: unknown }>();
  return results.flatMap((r) => (typeof r.uid === "string" ? [r.uid] : []));
}

/** Marks an item or own task done (only one the person has) or not done. */
export async function setDone(
  db: D1Database,
  userId: string,
  uid: string,
  done: boolean,
  now: Date,
): Promise<void> {
  const statement = done
    ? db
        .prepare(
          `INSERT INTO todo_done (user_id, uid, done_at)
           SELECT ?1, ?2, ?3 WHERE
             EXISTS (SELECT 1 FROM todo_items WHERE user_id = ?1 AND uid = ?2)
             OR EXISTS (SELECT 1 FROM todo_tasks WHERE user_id = ?1 AND uid = ?2)
           ON CONFLICT (user_id, uid) DO NOTHING`,
        )
        .bind(userId, uid, now.toISOString())
    : db
        .prepare("DELETE FROM todo_done WHERE user_id = ?1 AND uid = ?2")
        .bind(userId, uid);
  await statement.run();
}

// ---------- Own tasks ----------

// A task's title is what the person typed, so it's sealed with their
// account's key, bound to the task (docs/DATA.md §7.7), and so are its
// course and its time. Only the date stays plain: the due-tomorrow job
// picks people by it and the retention sweep deletes by it. A title in
// plain text (saved by the build before sealing, between the migration and
// the deploy) is never read: the task is deleted on sight. A course or a
// time in plain text (saved before they were sealed) is read as it is,
// until the daily job seals it in place (`sealLegacyTaskFields`).

/** A task as stored: its course and time sealed, or plain from before. */
const StoredTaskRowSchema = z.object({
  user_id: z.string(),
  uid: TodoTaskUidSchema,
  title: z.string().min(1),
  course_code: z.string().min(1).nullable(),
  due_at: z.string().min(1).nullable(),
  due_date: IsoDateSchema.nullable(),
  created_at: IsoDateTimeSchema,
  updated_at: IsoDateTimeSchema,
});
type StoredTaskRow = z.infer<typeof StoredTaskRowSchema>;

/** A task opened: what `listTasks` and `upsertTask` hand on. */
export const TodoTaskRowSchema = z.object({
  user_id: z.string(),
  uid: TodoTaskUidSchema,
  title: z.string().min(1),
  course_code: CourseCodeSchema.nullable(),
  due_at: IsoDateTimeSchema.nullable(),
  due_date: IsoDateSchema.nullable(),
  created_at: IsoDateTimeSchema,
  updated_at: IsoDateTimeSchema,
});
export type TodoTaskRow = z.infer<typeof TodoTaskRowSchema>;

/** Where a title lives: what it's bound to, after the account's id. */
export const titleWhere = (uid: string) => ["todo-task", uid];
/** Where a task's course and its time live, the same way. */
const courseWhere = (uid: string) => ["todo-task-course", uid];
const timeWhere = (uid: string) => ["todo-task-time", uid];

/** A task's course or time as stored: sealed for its row; null stays null. */
const sealField = (
  account: AccountKey,
  where: readonly string[],
  value: string | null,
): Promise<string | null> =>
  value === null
    ? Promise.resolve(null)
    : sealForAccount(account, where, value);

/** A course or time as text: opened when sealed, as it is from before. */
const openField = (
  account: AccountKey,
  where: readonly string[],
  value: string | null,
): Promise<string | null> =>
  value === null || !isSealed(value)
    ? Promise.resolve(value)
    : openForAccount(account, where, value);

/** A task's title sealed for its row, as `upsertTask` stores it. */
export function sealTaskTitle(
  account: AccountKey,
  uid: string,
  title: string,
): Promise<string> {
  return sealForAccount(account, titleWhere(uid), title);
}

/**
 * Deletes these tasks, whose titles no one can read (in plain text, or
 * sealed under a key that's gone), with their done marks (each only while
 * its title is still the one read). Logs how many, never what.
 */
async function dropUnreadableTasks(
  db: D1Database,
  userId: string,
  rows: readonly StoredTaskRow[],
  why: "plain text" | "key gone" = "plain text",
): Promise<void> {
  const results = await db.batch(
    rows.flatMap((r) => [
      db
        .prepare(
          `DELETE FROM todo_done WHERE user_id = ?1 AND uid = ?2
           AND EXISTS (SELECT 1 FROM todo_tasks WHERE user_id = ?1 AND uid = ?2 AND title = ?3)`,
        )
        .bind(userId, r.uid, r.title),
      db
        .prepare(
          "DELETE FROM todo_tasks WHERE user_id = ?1 AND uid = ?2 AND title = ?3",
        )
        .bind(userId, r.uid, r.title),
    ]),
  );
  const dropped = results
    .filter((_, i) => i % 2 === 1)
    .reduce((n, r) => n + (r.meta.changes ?? 0), 0);
  console.warn({ todo: `deleted tasks: ${why}`, dropped });
}

/**
 * After a save made the account's first key: deletes the tasks whose
 * titles don't open under it, sealed under a key that's gone (the purge
 * deleted it after a save had read it; the account was kept). A first save
 * racing this one stored its key before its task, so that task stays.
 */
async function dropOrphanedTasks(
  db: D1Database,
  account: AccountKey,
): Promise<void> {
  const { results } = await db
    .prepare("SELECT * FROM todo_tasks WHERE user_id = ?1")
    .bind(account.userId)
    .all();
  const lost: StoredTaskRow[] = [];
  for (const r of results) {
    const row = StoredTaskRowSchema.parse(r);
    if (!isSealed(row.title)) continue;
    const opened = await openTask(account, row)
      .then(() => true)
      .catch((error: unknown) => {
        if (error instanceof SealedDataError) return false;
        throw error;
      });
    if (!opened) lost.push(row);
  }
  if (lost.length > 0)
    await dropUnreadableTasks(db, account.userId, lost, "key gone");
}

/**
 * The daily job's sweep for plain-text titles nobody has listed since: the
 * same as on sight, for everyone. Returns how many tasks went.
 */
export async function sweepUnsealedTasks(db: D1Database): Promise<number> {
  const [, deleted] = await db.batch([
    db.prepare(
      `DELETE FROM todo_done WHERE EXISTS (
         SELECT 1 FROM todo_tasks t
         WHERE t.user_id = todo_done.user_id AND t.uid = todo_done.uid
           AND ${UNSEALED("t.title")})`,
    ),
    db.prepare(`DELETE FROM todo_tasks WHERE ${UNSEALED("title")}`),
  ]);
  return deleted?.meta.changes ?? 0;
}

/** A task whose course or time is still in plain text (from before sealing). */
const LEGACY_TASK = `title GLOB 'v1.*' AND (
  (course_code IS NOT NULL AND course_code NOT GLOB 'v1.*')
  OR (due_at IS NOT NULL AND due_at NOT GLOB 'v1.*'))`;

/**
 * The daily job's pass over own tasks saved before their course and time
 * were sealed: seals them in place with the account's key, each row only
 * while it's still as read (a save in between wrote sealed values itself).
 * A row whose title won't open is left for the reads that delete it.
 */
export async function sealLegacyTaskFields(
  data: UserData,
  limit = 500,
): Promise<{ sealed: number; left: number }> {
  const { db } = data;
  const { results } = await db
    .prepare(`SELECT * FROM todo_tasks WHERE ${LEGACY_TASK} LIMIT ?1`)
    .bind(limit)
    .all();
  const rows = results.map((r) => StoredTaskRowSchema.parse(r));
  const statements: D1PreparedStatement[] = [];
  for (const row of rows) {
    const account = await data.accountKey(row.user_id);
    if (!account) continue;
    const opened = await openTask(account, row).catch((error: unknown) => {
      if (error instanceof SealedDataError) return null;
      throw error;
    });
    if (!opened) continue;
    const [course, time] = await Promise.all([
      sealField(account, courseWhere(row.uid), opened.course_code),
      sealField(account, timeWhere(row.uid), opened.due_at),
    ]);
    statements.push(
      db
        .prepare(
          `UPDATE todo_tasks SET course_code = ?3, due_at = ?4
           WHERE user_id = ?1 AND uid = ?2
             AND course_code IS ?5 AND due_at IS ?6 AND title = ?7`,
        )
        .bind(
          row.user_id,
          row.uid,
          course,
          time,
          row.course_code,
          row.due_at,
          row.title,
        ),
    );
  }
  let sealed = 0;
  if (statements.length > 0) {
    const done = await db.batch(statements);
    sealed = done.reduce((n, d) => n + (d.meta.changes ?? 0), 0);
  }
  const left = await db
    .prepare(`SELECT COUNT(*) AS n FROM todo_tasks WHERE ${LEGACY_TASK}`)
    .first<{ n: number }>();
  return { sealed, left: left?.n ?? 0 };
}

/** The row with its title, course and time opened; throws if one won't. */
async function openTask(
  account: AccountKey | null,
  row: StoredTaskRow,
): Promise<TodoTaskRow> {
  if (!account) throw new SealedDataError();
  const [title, course, time] = await Promise.all([
    openForAccount(account, titleWhere(row.uid), row.title),
    openField(account, courseWhere(row.uid), row.course_code),
    openField(account, timeWhere(row.uid), row.due_at),
  ]);
  return TodoTaskRowSchema.parse({
    ...row,
    title,
    course_code: course,
    due_at: time,
  });
}

const toTaskItem = (row: TodoTaskRow): TodoItem =>
  ownTaskItem({
    uid: row.uid,
    title: row.title,
    courseCode: row.course_code,
    dueAt: row.due_at,
    dueDate: row.due_date,
  });

/** SQLite's order for these columns: nulls first, then by code unit. */
const compareNullable = (a: string | null, b: string | null) =>
  a === b ? 0 : a === null ? -1 : b === null ? 1 : a < b ? -1 : 1;

/**
 * Soonest first: dated before undated, then by date, untimed before timed,
 * by time, then by title (only readable once opened) and uid.
 */
function compareTasks(a: TodoTaskRow, b: TodoTaskRow): number {
  return (
    Number(a.due_date === null) - Number(b.due_date === null) ||
    compareNullable(a.due_date, b.due_date) ||
    Number(a.due_at !== null) - Number(b.due_at !== null) ||
    compareNullable(a.due_at, b.due_at) ||
    compareNullable(a.title, b.title) ||
    compareNullable(a.uid, b.uid)
  );
}

/**
 * A person's own tasks due from `from` through `to` (all dated ones without
 * a range), and with `undated`, the ones with no date too. Soonest first.
 */
export async function listTasks(
  data: UserData,
  userId: string,
  range: { from: IsoDate; to: IsoDate } | null,
  { undated }: { undated: boolean },
): Promise<TodoItem[]> {
  const { results } = await data.db
    .prepare(
      `SELECT * FROM todo_tasks WHERE user_id = ?1
       AND ((due_date IS NOT NULL AND (?2 IS NULL OR due_date BETWEEN ?2 AND ?3))
            OR (?4 AND due_date IS NULL))`,
    )
    .bind(userId, range?.from ?? null, range?.to ?? null, undated ? 1 : 0)
    .all();
  const all = results.map((r) => StoredTaskRowSchema.parse(r));
  const plain = all.filter((r) => !isSealed(r.title));
  if (plain.length > 0) await dropUnreadableTasks(data.db, userId, plain);
  const sealed = all.filter((r) => isSealed(r.title));
  if (sealed.length === 0) return [];
  const account = await data.accountKey(userId);
  // No key at all: they were sealed under one that's gone.
  if (!account) {
    await dropUnreadableTasks(data.db, userId, sealed, "key gone");
    return [];
  }
  const rows = await Promise.all(sealed.map((r) => openTask(account, r)));
  return rows.sort(compareTasks).map(toTaskItem);
}

/** A task as it's saved: its New York date and the instant, when it has a time. */
export interface TaskToSave {
  uid: string;
  title: string;
  courseCode: CourseCode | null;
  dueAt: string | null;
  dueDate: IsoDate | null;
}

/**
 * Adds a task or changes the person's task with that uid. A new one past
 * `max` isn't added: the answer is null then. The account's key is made
 * with its first task if it has none yet.
 */
export async function upsertTask(
  data: UserData,
  userId: string,
  task: TaskToSave,
  now: Date,
  max: number,
): Promise<TodoItem | null> {
  const at = now.toISOString();
  let account = await data.accountKey(userId);
  if (!account) {
    account = await data.accountKey(userId, { create: true });
    if (account) await dropOrphanedTasks(data.db, account);
  }
  if (!account) throw new SealedDataError();
  const [title, course, time] = await Promise.all([
    sealTaskTitle(account, task.uid, task.title),
    sealField(account, courseWhere(task.uid), task.courseCode),
    sealField(account, timeWhere(task.uid), task.dueAt),
  ]);
  const row = await data.db
    .prepare(
      `INSERT INTO todo_tasks (user_id, uid, title, course_code, due_at, due_date, created_at, updated_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7
       WHERE (SELECT COUNT(*) FROM todo_tasks WHERE user_id = ?1) < ?8
          OR EXISTS (SELECT 1 FROM todo_tasks WHERE user_id = ?1 AND uid = ?2)
       ON CONFLICT (user_id, uid) DO UPDATE SET
         title = excluded.title, course_code = excluded.course_code,
         due_at = excluded.due_at, due_date = excluded.due_date,
         updated_at = excluded.updated_at
       RETURNING *`,
    )
    .bind(userId, task.uid, title, course, time, task.dueDate, at, max)
    .first();
  return row
    ? toTaskItem(await openTask(account, StoredTaskRowSchema.parse(row)))
    : null;
}

/** Deletes one of the person's tasks, and its done mark with it. */
export function deleteTaskStatements(
  db: D1Database,
  userId: string,
  uid: string,
): D1PreparedStatement[] {
  return [
    // The mark first, and only for a task that's theirs: a uid can't
    // reach an ELMS item's mark.
    db
      .prepare(
        `DELETE FROM todo_done WHERE user_id = ?1 AND uid = ?2
         AND EXISTS (SELECT 1 FROM todo_tasks WHERE user_id = ?1 AND uid = ?2)`,
      )
      .bind(userId, uid),
    db
      .prepare("DELETE FROM todo_tasks WHERE user_id = ?1 AND uid = ?2")
      .bind(userId, uid),
  ];
}

// ---------- Hidden courses ----------

/** The course groups a person hid, by key. */
export async function hiddenCourses(
  db: D1Database,
  userId: string,
): Promise<string[]> {
  const { results } = await db
    .prepare(
      "SELECT course_key FROM todo_hidden WHERE user_id = ?1 ORDER BY course_key",
    )
    .bind(userId)
    .all<{ course_key: unknown }>();
  return results.flatMap((r) =>
    typeof r.course_key === "string" ? [r.course_key] : [],
  );
}

/** Hides a course group (at most `max` of them) or shows it again. */
export async function setCourseHidden(
  db: D1Database,
  userId: string,
  key: string,
  hidden: boolean,
  now: Date,
  max: number,
): Promise<void> {
  const statement = hidden
    ? db
        .prepare(
          `INSERT INTO todo_hidden (user_id, course_key, hidden_at)
           SELECT ?1, ?2, ?3
           WHERE (SELECT COUNT(*) FROM todo_hidden WHERE user_id = ?1) < ?4
           ON CONFLICT (user_id, course_key) DO NOTHING`,
        )
        .bind(userId, key, now.toISOString(), max)
    : db
        .prepare(
          "DELETE FROM todo_hidden WHERE user_id = ?1 AND course_key = ?2",
        )
        .bind(userId, key);
  await statement.run();
}

// ---------- The daily job and the admin ----------

/**
 * Items and own tasks due more than 30 days ago (a task with no date stays),
 * and done marks whose item or task is gone and that are over 30 days old
 * (we don't record when an item left the feed, so the mark's own age stands
 * in for it).
 */
export async function pruneTodo(
  db: D1Database,
  now: Date,
): Promise<{ items: number; tasks: number; doneMarks: number }> {
  const cutoff = addDays(newYorkDateOf(now.getTime()), -TODO_WINDOW_PAST_DAYS);
  const markCutoff = new Date(
    now.getTime() - TODO_WINDOW_PAST_DAYS * 86_400_000,
  ).toISOString();
  const [items, tasks, marks] = await db.batch([
    db.prepare("DELETE FROM todo_items WHERE due_date < ?1").bind(cutoff),
    db.prepare("DELETE FROM todo_tasks WHERE due_date < ?1").bind(cutoff),
    db
      .prepare(
        `DELETE FROM todo_done WHERE done_at < ?1
         AND NOT EXISTS (SELECT 1 FROM todo_items i WHERE i.user_id = todo_done.user_id AND i.uid = todo_done.uid)
         AND NOT EXISTS (SELECT 1 FROM todo_tasks t WHERE t.user_id = todo_done.user_id AND t.uid = todo_done.uid)`,
      )
      .bind(markCutoff),
  ]);
  return {
    items: items?.meta.changes ?? 0,
    tasks: tasks?.meta.changes ?? 0,
    doneMarks: marks?.meta.changes ?? 0,
  };
}

export const TodoHealthSchema = z.object({
  active: z.number().int(),
  paused: z.number().int(),
  broken: z.number().int(),
  /** The latest fetch of any feed: the cron's last run that did something. */
  lastFetchAt: IsoDateTimeSchema.nullable(),
});
export type TodoHealth = z.infer<typeof TodoHealthSchema>;

/** The admin health header's Todo numbers (V3 §3.5). */
export async function todoHealth(db: D1Database): Promise<TodoHealth> {
  const row = await db
    .prepare(
      `SELECT
         COALESCE(SUM(status = 'active'), 0) AS active,
         COALESCE(SUM(status = 'paused'), 0) AS paused,
         COALESCE(SUM(status = 'broken'), 0) AS broken,
         MAX(last_fetch_at) AS lastFetchAt
       FROM todo_feeds`,
    )
    .first();
  return TodoHealthSchema.parse(row);
}
