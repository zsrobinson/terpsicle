import { z } from "zod";
import {
  CourseCodeSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  TermIdSchema,
} from "./primitives";

// Notifications (docs/V2.md §6, V3.md §4): the settings each person keeps,
// the push subscriptions (one per device), and their routes, all
// `auth: "user"`. D1: migrations/0006_notifications.sql.

/** The kinds of notification a person can turn on or off (V2 §6.1, V3 §4). */
export const NotificationTypeSchema = z.enum([
  "seat-open",
  "chat-mention",
  "chat-reply",
  "chat-digest",
  "todo-due",
]);
export type NotificationType = z.infer<typeof NotificationTypeSchema>;

/** Everything we send, for `notification_deliveries.type` (`admin-urgent` is the owner's). */
export const DeliveryTypeSchema = z.enum([
  ...NotificationTypeSchema.options,
  "admin-urgent",
]);
export type DeliveryType = z.infer<typeof DeliveryTypeSchema>;

export const ChannelSchema = z.enum(["push", "email"]);
export type Channel = z.infer<typeof ChannelSchema>;

/**
 * `notification_settings.settings` and the settings routes. A field added
 * later gets a `.default`, so rows saved before it still read (V3 §4:
 * "Due tomorrow" is off until ELMS is connected).
 */
export const NotificationSettingsSchema = z.object({
  v: z.literal(1),
  seatOpen: z.object({ push: z.boolean(), email: z.boolean() }),
  chatMention: z.object({ push: z.boolean() }),
  chatReply: z.object({ push: z.boolean() }),
  chatDigest: z.object({ email: z.boolean() }),
  todoDue: z.object({ push: z.boolean() }).default({ push: false }),
  /** Pushes wait from 11pm to 8am, New York (V2 §6.7). */
  quietHours: z.object({ on: z.boolean() }).default({ on: true }),
  /** Seat openings push through quiet hours: a seat can be gone by morning. */
  seatThroughQuiet: z.boolean().default(true),
  /** A chat push shows who and what; off, it reads "New mention in CMSC351". */
  showText: z.boolean().default(true),
});
export type NotificationSettings = z.infer<typeof NotificationSettingsSchema>;

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  v: 1,
  seatOpen: { push: true, email: true },
  chatMention: { push: true },
  chatReply: { push: true },
  chatDigest: { email: false },
  todoDue: { push: false },
  quietHours: { on: true },
  seatThroughQuiet: true,
  showText: true,
};

/** A subscription's public key: a base64url P-256 point (65 bytes, 87 characters). */
const P256dhSchema = z.string().regex(/^B[A-Za-z0-9_-]{86}$/);
/** Its auth secret: 16 bytes, base64url (22 characters). */
const AuthSecretSchema = z.string().regex(/^[A-Za-z0-9_-]{22}$/);

/** A push endpoint URL as the browser gives it; which hosts we accept is `isPushEndpoint`. */
export const PushEndpointSchema = z.string().min(1).max(2048);

/** "iPhone · Safari" (`deviceLabel` in ~/core/pwa). */
export const DeviceLabelSchema = z.string().trim().min(1).max(60);

// ---------- POST /api/push/subscribe, push/unsubscribe ----------

/** What `PushSubscription.toJSON()` gives, plus the device's label. */
export const PushSubscribeInputSchema = z.strictObject({
  endpoint: PushEndpointSchema,
  keys: z.object({ p256dh: P256dhSchema, auth: AuthSecretSchema }),
  label: DeviceLabelSchema.nullish(),
});
export type PushSubscribeInput = z.infer<typeof PushSubscribeInputSchema>;

export const PushSubscribeResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("ok") }),
  /** Push is switched off here (PUSH_ENABLED). */
  z.object({ status: z.literal("off") }),
  /** Not a push service we send to. */
  z.object({ status: z.literal("unsupported") }),
]);
export type PushSubscribeResult = z.infer<typeof PushSubscribeResultSchema>;

export const PushUnsubscribeInputSchema = z.strictObject({
  endpoint: PushEndpointSchema,
});
export const OkResultSchema = z.object({ status: z.literal("ok") });

// ---------- POST /api/push/devices, push/remove ----------

export const PushDevicesInputSchema = z.strictObject({
  /** This device's endpoint, if it has one, to mark it in the list. */
  endpoint: PushEndpointSchema.optional(),
});

/** A device with push on, as the settings page lists it. The endpoint stays on the server. */
export const PushDeviceSchema = z.object({
  id: z.string(),
  label: z.string().nullable(),
  createdAt: IsoDateTimeSchema,
  lastSuccessAt: IsoDateTimeSchema.nullable(),
  /** The device asking. */
  current: z.boolean(),
});
export type PushDevice = z.infer<typeof PushDeviceSchema>;

export const PushDevicesResultSchema = z.object({
  devices: z.array(PushDeviceSchema),
});
export type PushDevicesResult = z.infer<typeof PushDevicesResultSchema>;

export const PushRemoveInputSchema = z.strictObject({
  id: z.string().min(1).max(64),
});

// ---------- POST /api/push/test ----------

export const PushTestInputSchema = z.strictObject({});

export const PushTestResultSchema = z.discriminatedUnion("status", [
  /** At least one device took it; `devices` did. */
  z.object({ status: z.literal("sent"), devices: z.number().int().min(1) }),
  z.object({ status: z.literal("no-devices") }),
  /** Every device's push service refused or failed. */
  z.object({ status: z.literal("failed") }),
  z.object({ status: z.literal("off") }),
]);
export type PushTestResult = z.infer<typeof PushTestResultSchema>;

// ---------- POST /api/notifications/settings, notifications/settings/set ----------

export const NotificationSettingsInputSchema = z.strictObject({});
/**
 * What a save sends: only what changed, so it can't put back an old answer to
 * something another device or an email's own link has changed since. Written
 * out rather than `.partial()`, which would fill in the defaults.
 */
export const NotificationSettingsChangeSchema = z.strictObject({
  v: z.literal(1).optional(),
  seatOpen: z
    .strictObject({
      push: z.boolean().optional(),
      email: z.boolean().optional(),
    })
    .optional(),
  chatMention: z.strictObject({ push: z.boolean() }).optional(),
  chatReply: z.strictObject({ push: z.boolean() }).optional(),
  chatDigest: z.strictObject({ email: z.boolean() }).optional(),
  todoDue: z.strictObject({ push: z.boolean() }).optional(),
  quietHours: z.strictObject({ on: z.boolean() }).optional(),
  seatThroughQuiet: z.boolean().optional(),
  showText: z.boolean().optional(),
});
export type NotificationSettingsChange = z.infer<
  typeof NotificationSettingsChangeSchema
>;

export const NotificationSettingsSetInputSchema = z.strictObject({
  settings: NotificationSettingsChangeSchema,
});
export const NotificationSettingsResultSchema = z.object({
  settings: NotificationSettingsSchema,
  /**
   * An ELMS feed is connected in Todo: "Due tomorrow" shows its switch only
   * then (V3.md §4). Only `notifications/settings` says.
   */
  todoConnected: z.boolean().optional(),
});
export type NotificationSettingsResult = z.infer<
  typeof NotificationSettingsResultSchema
>;

// ---------- POST /api/notifications/inbox, notifications/read, notifications/unread ----------
// The inbox (V2 §6.7): every notification, pushed or not, newest first.

/** What an inbox row is about; the bell shows its product's mark. */
export const InboxProductSchema = z.enum(["schedule", "chat", "todo", "admin"]);
export type InboxProduct = z.infer<typeof InboxProductSchema>;

/** The types with inbox rows: all but the digest (an email about rows already here). */
export const InboxTypeSchema = z.enum([
  "seat-open",
  "chat-mention",
  "chat-reply",
  "todo-due",
  "admin-urgent",
]);
export type InboxType = z.infer<typeof InboxTypeSchema>;

/** An inbox row's id, as `notifications/inbox` gives it. */
export const InboxIdSchema = z.string().min(1).max(200);

/**
 * One item of the inbox. A group's rows (a room's mentions, the replies
 * to a message, a term's seat openings) that are unread, or were read
 * together, are one item: `count` is how many events it stands for, and
 * the words say so ("3 mentions in CMSC351"). `id` is its newest row's;
 * reading it reads the whole item.
 */
export const InboxItemSchema = z.object({
  id: InboxIdSchema,
  type: InboxTypeSchema,
  product: InboxProductSchema,
  title: z.string(),
  body: z.string(),
  url: z.string(),
  count: z.number().int().min(1),
  createdAt: IsoDateTimeSchema,
  readAt: IsoDateTimeSchema.nullable(),
});
export type InboxItem = z.infer<typeof InboxItemSchema>;

/** Items per page of the inbox. */
export const INBOX_PAGE_SIZE = 30;

export const NotificationsInboxInputSchema = z.strictObject({
  /** The previous page's `next`. */
  before: z.string().min(1).max(300).optional(),
});
export const NotificationsInboxResultSchema = z.object({
  /** Newest first. */
  items: z.array(InboxItemSchema),
  /** Unread items: the bell's count and the app badge. */
  unread: z.number().int().min(0),
  /** Pass as `before` for the next page; null on the last. */
  next: z.string().nullable(),
});
export type NotificationsInboxResult = z.infer<
  typeof NotificationsInboxResultSchema
>;

/**
 * What to mark read: items by id (each reads its whole item), everything,
 * or what a page is about. Reading the thing itself reads its rows (V2
 * §6.7): a course in Schedule reads its seat openings, Todo's day reads
 * that day's "Due tomorrow". Chat reads over its socket.
 */
export const NotificationsReadInputSchema = z
  .strictObject({
    ids: z.array(InboxIdSchema).min(1).max(100).optional(),
    all: z.literal(true).optional(),
    course: z
      .strictObject({ termId: TermIdSchema, courseCode: CourseCodeSchema })
      .optional(),
    day: IsoDateSchema.optional(),
  })
  .refine(
    (input) =>
      input.ids !== undefined ||
      input.all !== undefined ||
      input.course !== undefined ||
      input.day !== undefined,
    { message: "Say what to read" },
  );
export type NotificationsReadInput = z.infer<
  typeof NotificationsReadInputSchema
>;

export const NotificationsUnreadInputSchema = z.strictObject({});
/** `notifications/read` and `notifications/unread`: unread items, after. */
export const NotificationsUnreadResultSchema = z.object({
  unread: z.number().int().min(0),
});
export type NotificationsUnreadResult = z.infer<
  typeof NotificationsUnreadResultSchema
>;

// ---------- POST /api/notifications/email-off?u&t&k (RFC 8058 one-click) ----------

/** The signed link's query: whose email, which type, and the key that signs both. */
export const EmailOffQuerySchema = z.object({
  u: z.string().min(1).max(64),
  t: NotificationTypeSchema,
  k: z.string().regex(/^[0-9a-f]{64}$/),
});

// ---------- D1 rows ----------

export const PushSubscriptionRowSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  endpoint: z.string(),
  p256dh: z.string(),
  auth: z.string(),
  user_agent_label: z.string().nullable(),
  created_at: IsoDateTimeSchema,
  last_success_at: IsoDateTimeSchema.nullable(),
  failure_count: z.number().int(),
});
export type PushSubscriptionRow = z.infer<typeof PushSubscriptionRowSchema>;

export const DeliveryStatusSchema = z.enum(["sent", "failed", "skipped"]);
export type DeliveryStatus = z.infer<typeof DeliveryStatusSchema>;
