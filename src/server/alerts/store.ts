// D1 access for seat watches. Every row read is validated (CLAUDE.md:
// validate every boundary). SQL lives here and nowhere else.
//
// Since 0027 a watch's section is sealed with its account's key (`sealed`),
// and `section_key` holds the account's blind index of it (`i1.…`), so the
// primary key still keeps one watch per section and nobody reading the
// table sees who watches what. seat_alert_sends keeps the same index. Rows
// from before (sealed NULL) are read as they are until the daily job seals
// them (`sealLegacyWatches`). Callers get `WatchRow`s: the section opened,
// and `stored_key`, what the row is found by.
import { z } from "zod";
import {
  EmailSchema,
  type SeatWatchRow,
  SeatWatchRowSchema,
  SectionKeySchema,
} from "~/core/schema";
import {
  type AccountKey,
  indexForAccount,
  openForAccount,
  sealForAccount,
  type UserData,
} from "../security/user-keys";

/** A watch as callers see it: the section opened, and the key its row has. */
export type WatchRow = SeatWatchRow & { stored_key: string };

const StoredWatchSchema = SeatWatchRowSchema.extend({
  section_key: z.string().min(1),
  sealed: z.string().nullable().default(null),
});
type StoredWatch = z.infer<typeof StoredWatchSchema>;

/** The account's blind index of a watched section, in one term. */
export function watchIndex(
  account: AccountKey,
  termId: string,
  sectionKey: string,
): Promise<string> {
  return indexForAccount(account, ["seat-watch", termId], sectionKey);
}

const sealedWhere = (termId: string, index: string) => [
  "seat-watch",
  termId,
  index,
];

async function openWatch(
  account: AccountKey | null,
  row: StoredWatch,
): Promise<WatchRow | null> {
  const { sealed, ...rest } = row;
  if (sealed === null)
    return {
      ...SeatWatchRowSchema.parse(rest),
      stored_key: row.section_key,
    };
  if (!account) return null;
  try {
    const sectionKey = SectionKeySchema.parse(
      await openForAccount(
        account,
        sealedWhere(row.term_id, row.section_key),
        sealed,
      ),
    );
    return {
      ...SeatWatchRowSchema.parse({ ...rest, section_key: sectionKey }),
      stored_key: row.section_key,
    };
  } catch {
    // Its key is gone or the row was moved: left out, never shown wrong.
    console.error({ alerts: "a seat watch didn't open", term: row.term_id });
    return null;
  }
}

/** One account's stored rows, opened with its key (read once). */
async function openRows(
  data: UserData,
  userId: string,
  rows: StoredWatch[],
): Promise<WatchRow[]> {
  const account = rows.some((r) => r.sealed !== null)
    ? await data.accountKey(userId)
    : null;
  const opened = await Promise.all(rows.map((r) => openWatch(account, r)));
  return opened.filter((r) => r !== null);
}

export async function listWatches(
  data: UserData,
  userId: string,
  termId?: string,
): Promise<WatchRow[]> {
  const statement =
    termId === undefined
      ? data.db
          .prepare(
            "SELECT * FROM seat_watches WHERE user_id = ?1 ORDER BY created_at DESC",
          )
          .bind(userId)
      : data.db
          .prepare(
            "SELECT * FROM seat_watches WHERE user_id = ?1 AND term_id = ?2 ORDER BY created_at DESC",
          )
          .bind(userId, termId);
  const { results } = await statement.all();
  return openRows(
    data,
    userId,
    results.map((r) => StoredWatchSchema.parse(r)),
  );
}

export async function countWatches(
  db: D1Database,
  userId: string,
): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM seat_watches WHERE user_id = ?1")
    .bind(userId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** The watch on this section, sealed or from before sealing. */
export async function getWatch(
  data: UserData,
  userId: string,
  termId: string,
  sectionKey: string,
): Promise<WatchRow | null> {
  const account = await data.accountKey(userId);
  const index = account ? await watchIndex(account, termId, sectionKey) : null;
  const row = await data.db
    .prepare(
      `SELECT * FROM seat_watches
       WHERE user_id = ?1 AND term_id = ?2 AND section_key IN (?3, ?4)
       ORDER BY sealed IS NULL LIMIT 1`,
    )
    .bind(userId, termId, sectionKey, index ?? sectionKey)
    .first();
  if (!row) return null;
  return openWatch(account, StoredWatchSchema.parse(row));
}

/** The watch whose row has this key (an outbox row's `section_key`), opened. */
export async function getWatchByStoredKey(
  data: UserData,
  userId: string,
  termId: string,
  storedKey: string,
): Promise<WatchRow | null> {
  const row = await data.db
    .prepare(
      "SELECT * FROM seat_watches WHERE user_id = ?1 AND term_id = ?2 AND section_key = ?3",
    )
    .bind(userId, termId, storedKey)
    .first();
  if (!row) return null;
  const [opened] = await openRows(data, userId, [StoredWatchSchema.parse(row)]);
  return opened ?? null;
}

/** Adds the watch, sealed, unless it's on already; false when it was. */
export async function insertWatch(
  data: UserData,
  row: Pick<
    SeatWatchRow,
    "user_id" | "term_id" | "section_key" | "created_at" | "last_open"
  >,
): Promise<boolean> {
  const account = await data.accountKey(row.user_id, { create: true });
  if (!account) throw new Error("no account key after create");
  const index = await watchIndex(account, row.term_id, row.section_key);
  const sealed = await sealForAccount(
    account,
    sealedWhere(row.term_id, index),
    row.section_key,
  );
  const result = await data.db
    .prepare(
      `INSERT OR IGNORE INTO seat_watches
         (user_id, term_id, section_key, sealed, created_at, last_open, last_checked_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?5)`,
    )
    .bind(
      row.user_id,
      row.term_id,
      index,
      sealed,
      row.created_at,
      row.last_open,
    )
    .run();
  return result.meta.changes > 0;
}

/** Ends one watch, by the key its row has (`WatchRow.stored_key`). */
export async function deleteWatch(
  db: D1Database,
  userId: string,
  termId: string,
  storedKey: string,
): Promise<void> {
  await db
    .prepare(
      "DELETE FROM seat_watches WHERE user_id = ?1 AND term_id = ?2 AND section_key = ?3",
    )
    .bind(userId, termId, storedKey)
    .run();
}

/**
 * A term's watches, opened, with the address each alert goes to (the one
 * used last). A watch whose key is gone is left out.
 */
export async function watchesInTerm(
  data: UserData,
  termId: string,
): Promise<(WatchRow & { email: string })[]> {
  const { results } = await data.db
    .prepare(
      `SELECT w.*, u.email AS email FROM seat_watches w
       JOIN users u ON u.id = w.user_id
       WHERE w.term_id = ?1 AND u.status = 'active'`,
    )
    .bind(termId)
    .all();
  const byUser = new Map<string, { rows: StoredWatch[]; email: string }>();
  for (const r of results) {
    const row = StoredWatchSchema.parse(r);
    const email = EmailSchema.parse((r as { email?: unknown }).email);
    const entry = byUser.get(row.user_id) ?? { rows: [], email };
    entry.rows.push(row);
    byUser.set(row.user_id, entry);
  }
  const out: (WatchRow & { email: string })[] = [];
  for (const [userId, { rows, email }] of byUser) {
    for (const row of await openRows(data, userId, rows))
      out.push({ ...row, email });
  }
  return out;
}

/**
 * Records what a run saw, unless another run has recorded this watch since
 * `row` was read: runs can overlap, and that one's counts are newer.
 */
export function recordCheck(
  db: D1Database,
  row: Pick<WatchRow, "user_id" | "term_id" | "stored_key" | "last_checked_at">,
  open: number,
  now: string,
  notified: boolean,
): D1PreparedStatement {
  const alerted = notified
    ? ", last_notified_at = ?5, last_notified_open = ?4"
    : "";
  return db
    .prepare(
      `UPDATE seat_watches SET last_open = ?4, last_checked_at = ?5${alerted}
       WHERE user_id = ?1 AND term_id = ?2 AND section_key = ?3
         AND last_checked_at IS ?6`,
    )
    .bind(
      row.user_id,
      row.term_id,
      row.stored_key,
      open,
      now,
      row.last_checked_at,
    );
}

/**
 * Ends a watch's cooldown when the alert that started it never reached the
 * person: that alert's outbox row, whose `sent_at` is when it was decided.
 */
export function forgetAlert(
  db: D1Database,
  row: OutboxRow,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE seat_watches SET last_notified_at = NULL, last_notified_open = NULL
       WHERE user_id = ?1 AND term_id = ?2 AND section_key = ?3
         AND last_notified_at = ?4`,
    )
    .bind(row.user_id, row.term_id, row.section_key, row.sent_at);
}

/**
 * The daily job's half of 0027: watches still in plain text sealed with
 * their account's key, up to `limit` a run, and their send records keyed
 * the same way. `left` counts what's still plain.
 */
export async function sealLegacyWatches(
  data: UserData,
  limit = 500,
): Promise<{ sealed: number; left: number }> {
  const db = data.db;
  const { results } = await db
    .prepare(
      "SELECT * FROM seat_watches WHERE sealed IS NULL ORDER BY user_id, term_id, section_key LIMIT ?1",
    )
    .bind(limit)
    .all();
  let sealed = 0;
  for (const raw of results) {
    const row = StoredWatchSchema.parse(raw);
    const account = await data.accountKey(row.user_id, { create: true });
    if (!account) continue;
    const index = await watchIndex(account, row.term_id, row.section_key);
    const value = await sealForAccount(
      account,
      sealedWhere(row.term_id, index),
      row.section_key,
    );
    const [updated] = await db.batch([
      db
        .prepare(
          `UPDATE OR IGNORE seat_watches SET section_key = ?4, sealed = ?5
           WHERE user_id = ?1 AND term_id = ?2 AND section_key = ?3 AND sealed IS NULL`,
        )
        .bind(row.user_id, row.term_id, row.section_key, index, value),
      // Already watched again since, sealed: the plain duplicate goes.
      db
        .prepare(
          "DELETE FROM seat_watches WHERE user_id = ?1 AND term_id = ?2 AND section_key = ?3 AND sealed IS NULL",
        )
        .bind(row.user_id, row.term_id, row.section_key),
      db
        .prepare(
          "UPDATE seat_alert_sends SET section_key = ?4 WHERE user_id = ?1 AND term_id = ?2 AND section_key = ?3",
        )
        .bind(row.user_id, row.term_id, row.section_key, index),
    ]);
    if ((updated?.meta.changes ?? 0) > 0) sealed += 1;
  }
  const left = z
    .number()
    .int()
    .parse(
      await db
        .prepare("SELECT count(*) AS n FROM seat_watches WHERE sealed IS NULL")
        .first("n"),
    );
  return { sealed, left };
}

/** Terms that still have watches. */
export async function watchedTerms(db: D1Database): Promise<string[]> {
  const { results } = await db
    .prepare("SELECT DISTINCT term_id FROM seat_watches")
    .all<{ term_id: string }>();
  return results.map((r) => r.term_id);
}

/** Ends every watch in these terms; returns how many went. */
export async function deleteTermWatches(
  db: D1Database,
  termIds: readonly string[],
): Promise<number> {
  if (termIds.length === 0) return 0;
  const placeholders = termIds.map((_, i) => `?${i + 1}`).join(", ");
  const result = await db
    .prepare(`DELETE FROM seat_watches WHERE term_id IN (${placeholders})`)
    .bind(...termIds)
    .run();
  return result.meta.changes;
}

/** Seat-open alerts decided for this person since `since` (the daily cap). */
export async function countSends(
  db: D1Database,
  userId: string,
  since: string,
): Promise<number> {
  const row = await db
    .prepare(
      "SELECT COUNT(*) AS n FROM seat_alert_sends WHERE user_id = ?1 AND sent_at >= ?2",
    )
    .bind(userId, since)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

// ---------- the alert outbox (0030, DATA.md §7.1 "Delivery") ----------

/** Where an alert stands. `failed` is only on rows from before 0030. */
export const OutboxStatusSchema = z.enum([
  "pending",
  "sent",
  "retry",
  "failed",
  "dead",
  "expired",
  "dropped",
]);
export type OutboxStatus = z.infer<typeof OutboxStatusSchema>;

/** `email`: the inbox, push and an email. `app`: the inbox and push only. */
export const OutboxChannelSchema = z.enum(["email", "app"]);
export type OutboxChannel = z.infer<typeof OutboxChannelSchema>;

export const OutboxRowSchema = z.object({
  id: z.number().int(),
  user_id: z.string().min(1),
  term_id: z.string().min(1),
  /** The watch's stored key (its blind index), never the section. */
  section_key: z.string().min(1),
  channel: OutboxChannelSchema,
  dedupe_key: z.string().min(1),
  status: OutboxStatusSchema,
  sent_at: z.string(),
  batch_key: z.string().nullable(),
  attempts: z.number().int().min(0),
  next_attempt_at: z.string().nullable(),
});
export type OutboxRow = z.infer<typeof OutboxRowSchema>;

/**
 * One section alert, decided: written `pending` in the same batch that marks
 * its watch notified, and before it, so it's written only while the watch is
 * as this run read it. An overlapping run that decided first, or a watch
 * stopped meanwhile, leaves nothing to insert.
 */
export function insertOutboxRow(
  db: D1Database,
  row: {
    watch: Pick<
      WatchRow,
      "user_id" | "term_id" | "stored_key" | "last_checked_at"
    >;
    channel: OutboxChannel;
    dedupeKey: string;
    batchKey: string;
    decidedAt: string;
  },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT OR IGNORE INTO seat_alert_sends
         (user_id, term_id, section_key, channel, dedupe_key, status, sent_at, batch_key, attempts)
       SELECT user_id, term_id, section_key, ?4, ?5, 'pending', ?6, ?7, 0
       FROM seat_watches
       WHERE user_id = ?1 AND term_id = ?2 AND section_key = ?3
         AND last_checked_at IS ?8`,
    )
    .bind(
      row.watch.user_id,
      row.watch.term_id,
      row.watch.stored_key,
      row.channel,
      row.dedupeKey,
      row.decidedAt,
      row.batchKey,
      row.watch.last_checked_at,
    );
}

/** The outbox rows of these dedupe keys (what one run just decided). */
export async function outboxRowsByKey(
  db: D1Database,
  dedupeKeys: readonly string[],
): Promise<OutboxRow[]> {
  if (dedupeKeys.length === 0) return [];
  const placeholders = dedupeKeys.map((_, i) => `?${i + 1}`).join(", ");
  const { results } = await db
    .prepare(
      `SELECT * FROM seat_alert_sends WHERE dedupe_key IN (${placeholders})`,
    )
    .bind(...dedupeKeys)
    .all();
  return results.map((r) => OutboxRowSchema.parse(r));
}

/**
 * Alerts to deliver again, oldest first: failed ones whose time has come,
 * and pending ones a run decided but never finished (it stopped between the
 * decision and the send).
 */
export async function dueOutboxRows(
  db: D1Database,
  now: Date,
  options: { staleAfterMs: number; limit: number },
): Promise<OutboxRow[]> {
  const stale = new Date(now.getTime() - options.staleAfterMs).toISOString();
  const { results } = await db
    .prepare(
      `SELECT * FROM seat_alert_sends
       WHERE (status = 'retry' AND next_attempt_at <= ?1)
          OR (status = 'pending' AND sent_at <= ?2)
       ORDER BY sent_at ASC, id ASC LIMIT ?3`,
    )
    .bind(now.toISOString(), stale, options.limit)
    .all();
  return results.map((r) => OutboxRowSchema.parse(r));
}

/** What became of one delivery attempt of an outbox row. */
export type OutboxOutcome =
  | { status: "sent"; providerId: string | null }
  | { status: "retry"; nextAttemptAt: string; errorCode: string }
  | { status: "dead"; errorCode: string }
  | { status: "expired" | "dropped" };

/** Records an attempt: `attempts` counts every delivery tried. */
export function finishOutboxRow(
  db: D1Database,
  id: number,
  outcome: OutboxOutcome,
): D1PreparedStatement {
  const tried = outcome.status === "expired" || outcome.status === "dropped";
  return db
    .prepare(
      `UPDATE seat_alert_sends
       SET status = ?2,
           provider_id = COALESCE(?3, provider_id),
           next_attempt_at = ?4,
           error_code = ?5,
           attempts = attempts + ?6
       WHERE id = ?1`,
    )
    .bind(
      id,
      outcome.status,
      outcome.status === "sent" ? outcome.providerId : null,
      outcome.status === "retry" ? outcome.nextAttemptAt : null,
      outcome.status === "retry" || outcome.status === "dead"
        ? outcome.errorCode.slice(0, 64)
        : null,
      tried ? 0 : 1,
    );
}

/**
 * The outbox in numbers, for the ops metrics and the admin page: rows
 * decided since `since` by status, and what's still waiting to go.
 */
export async function outboxStats(
  db: D1Database,
  since: string,
): Promise<{
  byStatus: Record<OutboxStatus, number>;
  waiting: number;
  oldestWaitingAt: string | null;
}> {
  const [byStatus, waiting] = await db.batch<{
    status?: string;
    n: number;
    oldest?: string | null;
  }>([
    db
      .prepare(
        "SELECT status, COUNT(*) AS n FROM seat_alert_sends WHERE sent_at >= ?1 GROUP BY status",
      )
      .bind(since),
    db.prepare(
      "SELECT COUNT(*) AS n, MIN(sent_at) AS oldest FROM seat_alert_sends WHERE status IN ('pending', 'retry')",
    ),
  ]);
  const counts = Object.fromEntries(
    OutboxStatusSchema.options.map((s) => [s, 0]),
  ) as Record<OutboxStatus, number>;
  for (const r of byStatus?.results ?? []) {
    const status = OutboxStatusSchema.safeParse(r.status);
    if (status.success) counts[status.data] = r.n;
  }
  const w = waiting?.results[0];
  return {
    byStatus: counts,
    waiting: w?.n ?? 0,
    oldestWaitingAt: w?.oldest ?? null,
  };
}

/** Drops send records older than a week (the cap looks back one day). */
export async function pruneSends(db: D1Database, now: Date): Promise<void> {
  const cutoff = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  await db
    .prepare("DELETE FROM seat_alert_sends WHERE sent_at < ?1")
    .bind(cutoff)
    .run();
}
