// notification_settings and notification_deliveries
// (migrations/0006_notifications.sql).
import { changeSettings } from "~/core/notifications";
import {
  type Channel,
  DEFAULT_NOTIFICATION_SETTINGS,
  type DeliveryStatus,
  type DeliveryType,
  type NotificationSettings,
  type NotificationSettingsChange,
  NotificationSettingsSchema,
} from "~/core/schema/notifications";

/** Deliveries are kept this long, for dedupe and the admin's counts. */
const DELIVERIES_KEPT_MS = 90 * 86_400_000;

/** This person's settings; the defaults when they've saved none (or a row no longer reads). */
export async function readSettings(
  db: D1Database,
  userId: string,
): Promise<NotificationSettings> {
  const row = await db
    .prepare("SELECT settings FROM notification_settings WHERE user_id = ?1")
    .bind(userId)
    .first<{ settings: string }>();
  if (!row) return DEFAULT_NOTIFICATION_SETTINGS;
  try {
    const parsed = NotificationSettingsSchema.safeParse(
      JSON.parse(row.settings),
    );
    if (parsed.success) return parsed.data;
  } catch {
    // Fall through to the defaults.
  }
  console.warn({ notifications: "unreadable settings row" });
  return DEFAULT_NOTIFICATION_SETTINGS;
}

/**
 * Saves what `change` names and leaves the rest as it's stored, in one
 * statement, so two saves at once both land. A row that isn't settings starts
 * again from the defaults.
 */
export async function writeSettings(
  db: D1Database,
  userId: string,
  change: NotificationSettingsChange,
  now: Date,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO notification_settings (user_id, settings, updated_at)
       VALUES (?1, ?2, ?4)
       ON CONFLICT (user_id) DO UPDATE SET
         settings = CASE
           WHEN CASE WHEN json_valid(settings) THEN json_extract(settings, '$.v') END = 1
           THEN json_patch(json_patch(?5, settings), ?3)
           ELSE excluded.settings
         END,
         updated_at = excluded.updated_at`,
    )
    .bind(
      userId,
      JSON.stringify(changeSettings(DEFAULT_NOTIFICATION_SETTINGS, change)),
      JSON.stringify(change),
      now.toISOString(),
      JSON.stringify(DEFAULT_NOTIFICATION_SETTINGS),
    )
    .run();
}

export interface DeliveryClaim {
  userId: string;
  type: DeliveryType;
  channel: Channel;
  dedupeKey: string;
  status: DeliveryStatus;
  now: Date;
}

/**
 * Claims a delivery's dedupe key before sending. Null when it was already
 * claimed: that notification went (or was tried) before.
 */
export async function claimDelivery(
  db: D1Database,
  args: DeliveryClaim,
): Promise<number | null> {
  const row = await claimStatement(db, args).first<{ id: number }>();
  return row?.id ?? null;
}

/** `claimDelivery` as a statement, for a claim that's only right with something else. */
export function claimStatement(
  db: D1Database,
  args: DeliveryClaim,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO notification_deliveries
         (user_id, type, channel, dedupe_key, status, sent_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT (dedupe_key) DO NOTHING
       RETURNING id`,
    )
    .bind(
      args.userId,
      args.type,
      args.channel,
      args.dedupeKey,
      args.status,
      args.now.toISOString(),
    );
}

export async function finishDelivery(
  db: D1Database,
  id: number,
  status: DeliveryStatus,
  providerId: string | null,
): Promise<void> {
  await db
    .prepare(
      "UPDATE notification_deliveries SET status = ?2, provider_id = ?3 WHERE id = ?1",
    )
    .bind(id, status, providerId)
    .run();
}

/** Whether the delivery with this dedupe key reached them. */
export async function wasDelivered(
  db: D1Database,
  dedupeKey: string,
): Promise<boolean> {
  const row = await db
    .prepare(
      "SELECT 1 FROM notification_deliveries WHERE dedupe_key = ?1 AND status = 'sent'",
    )
    .bind(dedupeKey)
    .first();
  return row !== null;
}

/** Deliveries of `type` to this person since `since`, sent or tried (for caps). */
export async function countDeliveries(
  db: D1Database,
  args: { userId: string; type: DeliveryType; channel: Channel; since: Date },
): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM notification_deliveries
       WHERE user_id = ?1 AND type = ?2 AND channel = ?3 AND sent_at >= ?4
         AND status != 'skipped'`,
    )
    .bind(args.userId, args.type, args.channel, args.since.toISOString())
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** The daily job: deliveries older than 90 days go. */
export async function pruneDeliveries(
  db: D1Database,
  now: Date,
): Promise<number> {
  const { meta } = await db
    .prepare("DELETE FROM notification_deliveries WHERE sent_at < ?1")
    .bind(new Date(now.getTime() - DELIVERIES_KEPT_MS).toISOString())
    .run();
  return meta.changes;
}
