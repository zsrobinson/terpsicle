// push_subscriptions (migrations/0006_notifications.sql, 0027): one row per
// device. Since 0027 the device's endpoint and keys are sealed with the
// account's key (`sealed`), and `endpoint` holds only the endpoint's SHA-256
// (`h1.<hex>`), which keeps it unique without saying where it points. A push
// endpoint is a long random URL, so its plain hash can't be guessed back;
// it also lets a second account take the device over without the first
// account's key. Rows from before (sealed NULL) are read as they are until
// the daily job seals them (`sealLegacySubscriptions`).
import { z } from "zod";
import type { SendEffect } from "~/core/push";
import {
  type PushSubscriptionRow,
  PushSubscriptionRowSchema,
} from "~/core/schema/notifications";
import { randomToken, sha256Hex } from "../crypto";
import {
  type AccountKey,
  openForAccount,
  sealForAccount,
  type UserData,
} from "../security/user-keys";

/**
 * Consecutive failures (429, 5xx, network) before nothing more is sent to a
 * device. Its row stays, so its next open can tell "the push service was
 * down" (`resumeByEndpoint`) from "removed", which nothing turns on again.
 */
export const MAX_PUSH_FAILURES = 10;

/** What `endpoint` holds for a sealed row: never a URL, so never a real endpoint. */
const HASH_PREFIX = "h1.";

/** The stored stand-in for an endpoint. */
export async function endpointHash(endpoint: string): Promise<string> {
  return `${HASH_PREFIX}${await sha256Hex(endpoint)}`;
}

/** Where a device's sealed endpoint and keys live: bound to the account and the device. */
const sealedWhere = (hash: string) => ["push", hash];

const SealedDeviceSchema = z.object({
  endpoint: z.string().min(1),
  p256dh: z.string().min(1),
  auth: z.string().min(1),
});

const StoredRowSchema = PushSubscriptionRowSchema.extend({
  sealed: z.string().nullable(),
});
type StoredRow = z.infer<typeof StoredRowSchema>;

/**
 * Saves a device's subscription. The endpoint is unique, so saving it again
 * refreshes the keys, and a second account signing in on the device takes
 * the row over: the first account's notifications stop reaching it (V2 §3.3).
 */
export async function saveSubscription(
  data: UserData,
  args: {
    userId: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    label: string | null;
    now: Date;
  },
): Promise<void> {
  const account = await data.accountKey(args.userId, { create: true });
  if (!account) throw new Error("no account key after create");
  const hash = await endpointHash(args.endpoint);
  const sealed = await sealForAccount(
    account,
    sealedWhere(hash),
    JSON.stringify({
      endpoint: args.endpoint,
      p256dh: args.p256dh,
      auth: args.auth,
    }),
  );
  const db = data.db;
  await db.batch([
    // A row from before sealing, under this endpoint in plain text: another
    // account's goes (the device is this account's now), this account's is
    // sealed in place and so keeps its id and history.
    db
      .prepare(
        "DELETE FROM push_subscriptions WHERE endpoint = ?1 AND user_id <> ?2",
      )
      .bind(args.endpoint, args.userId),
    db
      .prepare(
        `UPDATE push_subscriptions SET endpoint = ?3, p256dh = '', auth = '', sealed = ?4
         WHERE endpoint = ?1 AND user_id = ?2`,
      )
      .bind(args.endpoint, args.userId, hash, sealed),
    db
      .prepare(
        `INSERT INTO push_subscriptions
           (id, user_id, endpoint, p256dh, auth, sealed, user_agent_label, created_at)
         VALUES (?1, ?2, ?3, '', '', ?4, ?5, ?6)
         ON CONFLICT (endpoint) DO UPDATE SET
           sealed = excluded.sealed,
           p256dh = '',
           auth = '',
           user_agent_label = COALESCE(excluded.user_agent_label, user_agent_label),
           failure_count = 0,
           -- Another account on this device: a new row as far as anyone sees.
           created_at = CASE WHEN user_id = excluded.user_id
             THEN created_at ELSE excluded.created_at END,
           last_success_at = CASE WHEN user_id = excluded.user_id
             THEN last_success_at ELSE NULL END,
           id = CASE WHEN user_id = excluded.user_id THEN id ELSE excluded.id END,
           user_id = excluded.user_id`,
      )
      .bind(
        randomToken(16),
        args.userId,
        hash,
        sealed,
        args.label,
        args.now.toISOString(),
      ),
  ]);
}

/**
 * A stored row as the sender needs it: the endpoint and keys opened. Null
 * when it doesn't open (the account's key is gone, or the row was moved);
 * that device is then left out, and logged by id only.
 */
async function openRow(
  account: AccountKey | null,
  row: StoredRow,
): Promise<PushSubscriptionRow | null> {
  const { sealed, ...plain } = row;
  if (sealed === null) return plain;
  if (!account) return null;
  try {
    const opened = SealedDeviceSchema.parse(
      JSON.parse(
        await openForAccount(account, sealedWhere(row.endpoint), sealed),
      ),
    );
    return { ...plain, ...opened };
  } catch {
    console.error({ push: "a subscription didn't open", id: row.id });
    return null;
  }
}

/** This person's subscriptions that get pushes, oldest first, opened. */
export async function subscriptionsOf(
  data: UserData,
  userId: string,
): Promise<PushSubscriptionRow[]> {
  const { results } = await data.db
    .prepare(
      `SELECT * FROM push_subscriptions
       WHERE user_id = ?1 AND failure_count < ?2 ORDER BY created_at, id`,
    )
    .bind(userId, MAX_PUSH_FAILURES)
    .all();
  const rows = results.map((row) => StoredRowSchema.parse(row));
  if (rows.length === 0) return [];
  const account = rows.some((r) => r.sealed !== null)
    ? await data.accountKey(userId)
    : null;
  const opened = await Promise.all(rows.map((row) => openRow(account, row)));
  return opened.filter((row) => row !== null);
}

/** Removes a device of this person's, by endpoint; true when one went. */
export async function deleteByEndpoint(
  db: D1Database,
  userId: string,
  endpoint: string,
): Promise<boolean> {
  const { meta } = await db
    .prepare(
      "DELETE FROM push_subscriptions WHERE user_id = ?1 AND endpoint IN (?2, ?3)",
    )
    .bind(userId, endpoint, await endpointHash(endpoint))
    .run();
  return meta.changes > 0;
}

/**
 * Sends to a device of this person's again after too many failures: it's
 * open now, still subscribed.
 */
export async function resumeByEndpoint(
  db: D1Database,
  userId: string,
  endpoint: string,
): Promise<void> {
  await db
    .prepare(
      `UPDATE push_subscriptions SET failure_count = 0
       WHERE user_id = ?1 AND endpoint IN (?2, ?3) AND failure_count >= ?4`,
    )
    .bind(userId, endpoint, await endpointHash(endpoint), MAX_PUSH_FAILURES)
    .run();
}

/**
 * The daily job's half of 0027: rows still in plain text sealed with their
 * account's key, up to `limit` a run. `left` counts what's still plain.
 */
export async function sealLegacySubscriptions(
  data: UserData,
  limit = 500,
): Promise<{ sealed: number; left: number }> {
  const db = data.db;
  const { results } = await db
    .prepare(
      "SELECT * FROM push_subscriptions WHERE sealed IS NULL ORDER BY id LIMIT ?1",
    )
    .bind(limit)
    .all();
  let sealed = 0;
  for (const raw of results) {
    const row = StoredRowSchema.parse(raw);
    const account = await data.accountKey(row.user_id, { create: true });
    if (!account) continue;
    const hash = await endpointHash(row.endpoint);
    const value = await sealForAccount(
      account,
      sealedWhere(hash),
      JSON.stringify({
        endpoint: row.endpoint,
        p256dh: row.p256dh,
        auth: row.auth,
      }),
    );
    // Only while the row is still the plain one read: a save meanwhile wins.
    const { meta } = await db
      .prepare(
        `UPDATE push_subscriptions SET endpoint = ?3, p256dh = '', auth = '', sealed = ?4
         WHERE id = ?1 AND endpoint = ?2 AND sealed IS NULL`,
      )
      .bind(row.id, row.endpoint, hash, value)
      .run();
    if (meta.changes > 0) sealed += 1;
  }
  const left = z
    .number()
    .int()
    .parse(
      await db
        .prepare(
          "SELECT count(*) AS n FROM push_subscriptions WHERE sealed IS NULL",
        )
        .first("n"),
    );
  return { sealed, left };
}

/** Removes a device of this person's, by id; true when one went. */
export async function deleteById(
  db: D1Database,
  userId: string,
  id: string,
): Promise<boolean> {
  const { meta } = await db
    .prepare("DELETE FROM push_subscriptions WHERE user_id = ?1 AND id = ?2")
    .bind(userId, id)
    .run();
  return meta.changes > 0;
}

/** Every device of this person's (account deletion). */
export function deleteAllOf(
  db: D1Database,
  userId: string,
): D1PreparedStatement {
  return db
    .prepare("DELETE FROM push_subscriptions WHERE user_id = ?1")
    .bind(userId);
}

/** What a send did to a subscription (V2 §6.4, "Results"), from core. */
export type { SendEffect };

/**
 * 201 → `last_success_at`, failures reset; 404/410 → gone; anything else
 * counts, and after the 10th in a row nothing more is sent.
 */
export function recordSend(
  db: D1Database,
  id: string,
  effect: SendEffect,
  now: Date,
): D1PreparedStatement[] {
  if (effect === "success")
    return [
      db
        .prepare(
          "UPDATE push_subscriptions SET last_success_at = ?2, failure_count = 0 WHERE id = ?1",
        )
        .bind(id, now.toISOString()),
    ];
  if (effect === "gone")
    return [
      db.prepare("DELETE FROM push_subscriptions WHERE id = ?1").bind(id),
    ];
  return [
    db
      .prepare(
        "UPDATE push_subscriptions SET failure_count = failure_count + 1 WHERE id = ?1",
      )
      .bind(id),
  ];
}
