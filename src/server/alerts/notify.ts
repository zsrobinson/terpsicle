// Called by the seats cron after it publishes a new seats file: tells every
// person whose watched section just reopened (DATA.md §7.1), in their inbox
// and by email and web push as their notification settings say (V2.md
// §6.5, §6.7). Every section that opened for one person in one run is one
// push and one email: "Seats opened in 3 sections you're watching".
//
// Delivery is an outbox (0030, DATA.md §7.1 "Delivery"), so an alert is
// never lost between deciding it and sending it:
// 1. A section "reopened" when its watch's own last count is 0 and it has
//    seats now. That count moves only when a run records it, so a run that
//    failed leaves it at 0 and the next run still sees the reopening.
// 2. A reopening the cooldown or the daily cap holds back stays pending
//    (the watch keeps 0), and goes once they allow it if the seats are still
//    open.
// 3. Each alert is decided in one D1 batch: the watch marked notified and
//    an outbox row written `pending`. Only then do the inbox, push and email
//    go, and each row records what came of it.
// 4. `retrySeatAlerts` (every 5 minutes) delivers again what failed, with
//    backoff, and what a run decided but never finished; it re-checks that
//    the watch is still on and the seats still open first.
import { channelOn, deliveryKey, seatTag } from "~/core/notifications";
import type { SeatsFile } from "~/core/schema";
import { captureServerEvent } from "../analytics";
import { pruneCounters } from "../counters";
import { emailOffUrl } from "../notifications/email-off";
import { countInboxEvents } from "../notifications/inbox";
import { type NotifyEnv, notify } from "../notifications/notify";
import {
  countDeliveries,
  readSettings,
  wasDelivered,
} from "../notifications/store";
import { currentSeats, findSection, memoJson } from "../published";
import { userDataForJob } from "../security/user-keys";
import {
  courseUrl,
  type OpenedSection,
  renderSeatOpenEmail,
  renderSeatsOpenEmail,
  type SectionRef,
} from "./email";
import { sendAlertEmail } from "./send";
import {
  ALERT_LIMITS,
  type AlertsEnv,
  alertsEnabled,
  oneClickStopUrl,
  sectionRef,
} from "./service";
import {
  countSends,
  dueOutboxRows,
  finishOutboxRow,
  forgetAlert,
  getWatchByStoredKey,
  insertOutboxRow,
  type OutboxChannel,
  type OutboxOutcome,
  type OutboxRow,
  outboxRowsByKey,
  pruneSends,
  recordCheck,
  type WatchRow,
  watchesInTerm,
} from "./store";

/** Links in alert emails: crons have no request, so always production. */
export const ALERTS_ORIGIN = "https://terpsicle.com";

/** How the outbox tries again (DATA.md §7.1 "Delivery"). */
export const ALERT_RETRY = {
  /** Tries in all, the first included: 5 min, 10, 20 and 40 apart (~75 min). */
  maxAttempts: 5,
  firstDelayMs: 5 * 60_000,
  /** A row still `pending` this long after its run decided it never finished. */
  staleAfterMs: 10 * 60_000,
  /** Rows one retry pass looks at. */
  limit: 100,
} as const;

export interface NotifyResult {
  checked: number;
  /** Sections whose alert went out by email or push. */
  sent: number;
  /** Reopenings the cooldown or the daily cap held back for a later run. */
  held: number;
  /** Sections whose delivery failed and waits for a retry (or gave up). */
  failed: number;
  /**
   * Set when a D1 error left this many reopenings undecided: no outbox row,
   * so no retry. The watch keeps 0, and the seats job runs this again.
   */
  undecided?: number;
  /** Set when nothing ran. */
  skipped?: "disabled";
}

type Env = AlertsEnv & Omit<NotifyEnv, "DB" | "EMAIL">;

interface RunOptions {
  now: Date;
  waitUntil?: (promise: Promise<unknown>) => void;
  /** Where email links point; the harness passes its own. */
  origin?: string;
  /** Outbound fetch for push services; tests fake it. */
  fetch?: typeof fetch;
}

/** One section's alert, ready to deliver. */
interface Alert extends OpenedSection {
  /** The section opened (for the one-click stop link). */
  sectionKey: string;
  /** Its inbox row's id: `seat-open:<user>:<term>:<stored key>:<run time>`. */
  inboxId: string;
  row: OutboxRow;
}

/** Seat-open alerts this person got in the last day, on any channel (the daily cap). */
async function alertsToday(
  db: D1Database,
  userId: string,
  since: Date,
): Promise<number> {
  // Each section alert is one inbox row and one outbox row; a seats run's
  // push counts once. The busiest record is the count.
  const [alerts, pushes, inbox] = await Promise.all([
    countSends(db, userId, since.toISOString()),
    countDeliveries(db, { userId, type: "seat-open", channel: "push", since }),
    countInboxEvents(db, userId, "seat-open", since),
  ]);
  return Math.max(alerts, pushes, inbox);
}

/** The outbox key's channel suffix: the row's dedupe key minus it is the inbox id. */
const dedupeKeyOf = (inboxId: string, channel: OutboxChannel) =>
  `${inboxId}:${channel}`;
const inboxIdOf = (dedupeKey: string) => dedupeKey.replace(/:(email|app)$/, "");

/**
 * `before` is the previous seats file for the term (null on the first run);
 * `after` the one just published. A section "reopened" when its watch last
 * saw it full (or, for a watch with no count yet, `before` did) and it has
 * seats now.
 */
export async function notifySeatChanges(
  env: Env,
  before: SeatsFile | null,
  after: SeatsFile,
  options: RunOptions,
): Promise<NotifyResult> {
  if (!alertsEnabled(env))
    return { checked: 0, sent: 0, held: 0, failed: 0, skipped: "disabled" };
  const { now } = options;
  const origin = options.origin ?? ALERTS_ORIGIN;
  const nowIso = now.toISOString();
  const since = new Date(now.getTime() - 86_400_000);
  const catalog = memoJson(env.DATA);

  const watches = await watchesInTerm(userDataForJob(env), after.termId);
  const opened = new Map<
    string,
    { email: string; alerts: Omit<Alert, "row">[]; watches: WatchRow[] }
  >();
  const counts = new Map<string, number>();
  /** The count each other watch's row should hold after this run. */
  const settled: [WatchRow, number][] = [];
  let held = 0;
  for (const w of watches) {
    const seats = after.seats[w.section_key];
    if (!seats) continue; // No counts ("Seats unknown"): nothing to compare.
    const [open, total, waitlist] = seats;
    const previous = w.last_open ?? before?.seats[w.section_key]?.[0] ?? null;
    if (previous !== 0 || open === 0) {
      if (w.last_open !== open) settled.push([w, open]);
      continue;
    }
    // Reopened. Held back: the watch keeps 0, so a later run sends it.
    const hold = () => {
      held += 1;
      if (w.last_open !== 0) settled.push([w, 0]);
    };
    const coolingDown =
      w.last_notified_at !== null &&
      now.getTime() - Date.parse(w.last_notified_at) <
        ALERT_LIMITS.alertCooldownMs;
    if (coolingDown) {
      hold();
      continue;
    }
    // This run's sections count toward the cap as they're found.
    const sentToday =
      counts.get(w.user_id) ?? (await alertsToday(env.DB, w.user_id, since));
    counts.set(w.user_id, sentToday);
    if (sentToday >= ALERT_LIMITS.alertsPerUserPerDay) {
      hold();
      continue;
    }
    const found = await findSection(catalog, w.term_id, w.section_key);
    if (!found) {
      hold();
      continue;
    }
    counts.set(w.user_id, sentToday + 1);
    const person = opened.get(w.user_id) ?? {
      email: w.email,
      alerts: [],
      watches: [],
    };
    person.alerts.push({
      ref: sectionRef(found),
      seats: { open, total, waitlist, asOf: after.asOf },
      sectionKey: w.section_key,
      // The stored key: a sealed watch's index, never the section. The run's
      // time, not Testudo's stamp, which can stand still between reopenings.
      inboxId: `seat-open:${w.user_id}:${w.term_id}:${w.stored_key}:${nowIso}`,
    });
    person.watches.push(w);
    opened.set(w.user_id, person);
  }

  // Every other watch's count first, so a failure below can't leave one
  // stale (a stale count could hide its next reopening).
  if (settled.length > 0)
    await env.DB.batch(
      settled.map(([w, open]) => recordCheck(env.DB, w, open, nowIso, false)),
    );

  let sent = 0;
  let failed = 0;
  let undecided = 0;
  for (const [userId, person] of opened) {
    let decided = false;
    try {
      const emailOn = channelOn(
        await readSettings(env.DB, userId),
        "seat-open",
        "email",
      );
      const channel: OutboxChannel = emailOn ? "email" : "app";
      const batchKey = `seat-open:${userId}:${after.termId}:${nowIso}`;
      const keys = person.alerts.map((a) => dedupeKeyOf(a.inboxId, channel));
      // The decision, in one transaction: alerts pending, watches notified.
      const decisions = await env.DB.batch([
        ...person.watches.map((watch, i) =>
          insertOutboxRow(env.DB, {
            watch,
            channel,
            dedupeKey: keys[i] ?? "",
            batchKey,
            decidedAt: nowIso,
          }),
        ),
        ...person.watches.map((w, i) =>
          recordCheck(
            env.DB,
            w,
            person.alerts[i]?.seats.open ?? 0,
            nowIso,
            true,
          ),
        ),
      ]);
      decided = true;
      // Only what this run inserted: a run overlapping this one sends its own.
      const mine = keys.filter((_, i) => decisions[i]?.meta.changes === 1);
      const rows = new Map(
        (await outboxRowsByKey(env.DB, mine)).map((r) => [r.dedupe_key, r]),
      );
      const alerts = person.alerts.flatMap((a, i) => {
        const row = rows.get(keys[i] ?? "");
        return row?.status === "pending" ? [{ ...a, row }] : [];
      });
      if (alerts.length === 0) continue;
      const result = await deliver(env, userId, person.email, alerts, {
        ...options,
        origin,
        batchKey,
        emailOn,
      });
      sent += result.sent;
      failed += result.failed;
    } catch (error) {
      // Rows already written stay `pending`; the retry pass finishes them.
      if (decided) failed += person.alerts.length;
      else undecided += person.alerts.length;
      console.error({
        alerts: "seat alert delivery failed",
        term: after.termId,
        error: error instanceof Error ? error.name : "unknown",
      });
    }
  }

  await Promise.all([pruneCounters(env.DB, now), pruneSends(env.DB, now)]);
  if (sent > 0) {
    options.waitUntil?.(
      captureServerEvent(env, "alert_sent", {
        termId: after.termId,
        count: sent,
      }),
    );
  }
  return {
    checked: watches.length,
    sent,
    held,
    failed,
    ...(undecided > 0 ? { undecided } : {}),
  };
}

/** "CMSC351 0101". */
const labelOf = (ref: SectionRef) => `${ref.courseCode} ${ref.sectionCode}`;

/** A failed try: again later with backoff, or given up. */
function failure(
  row: OutboxRow,
  code: string,
  permanent: boolean,
  now: Date,
): OutboxOutcome {
  const attempt = row.attempts + 1;
  if (permanent || attempt >= ALERT_RETRY.maxAttempts)
    return { status: "dead", errorCode: code };
  return {
    status: "retry",
    errorCode: code,
    nextAttemptAt: new Date(
      now.getTime() + ALERT_RETRY.firstDelayMs * 2 ** (attempt - 1),
    ).toISOString(),
  };
}

/**
 * One person's alerts from one run (or one retry): an inbox row each, one
 * push for the group and one email, then each outbox row's outcome. The
 * inbox and push dedupe on their keys, so delivering again never repeats
 * them. An `email` row is sent once its email went; an `app` row once its
 * inbox row is in.
 */
async function deliver(
  env: Env & { EMAIL: SendEmail },
  userId: string,
  to: string,
  alerts: readonly Alert[],
  options: {
    now: Date;
    origin: string;
    batchKey: string;
    emailOn: boolean;
    fetch?: typeof fetch;
  },
): Promise<{ sent: number; failed: number }> {
  const { now, origin } = options;
  const [first] = alerts;
  if (!first) return { sent: 0, failed: 0 };
  const termId = first.row.term_id;
  const rows = alerts.map((a) => {
    const link = new URL(courseUrl(origin, a.ref));
    const label = labelOf(a.ref);
    return {
      id: a.inboxId,
      groupKey: seatTag(termId),
      title: `A seat opened in ${label}`,
      body: `${a.seats.open} of ${a.seats.total} open. Register on Testudo before it's gone.`,
      label,
      url: `${link.pathname}${link.search}`,
      termId,
      courseCode: a.ref.courseCode,
    };
  });
  const [newest] = rows;
  if (!newest) return { sent: 0, failed: 0 };

  let inboxIn = false;
  let pushed = false;
  try {
    const result = await notify(
      env,
      userId,
      {
        type: "seat-open",
        key: options.batchKey,
        inbox: rows,
        push: {
          event: { type: "seat-open", title: newest.title, body: newest.body },
          url: newest.url,
        },
      },
      { now, ...(options.fetch ? { fetch: options.fetch } : {}) },
    );
    inboxIn = result.inbox !== "none";
    pushed = result.push === "sent";
  } catch (error) {
    console.error({
      alerts: "seat alert inbox or push failed",
      error: error instanceof Error ? error.name : "unknown",
    });
  }

  // Seat emails switched off since the alert was decided: none goes.
  const emailAlerts = options.emailOn
    ? alerts.filter((a) => a.row.channel === "email")
    : [];
  const emailed =
    emailAlerts.length === 0
      ? null
      : await sendAlertEmail(env, {
          to,
          email:
            emailAlerts.length === 1 && emailAlerts[0]
              ? renderSeatOpenEmail(
                  origin,
                  emailAlerts[0].ref,
                  emailAlerts[0].seats,
                  await oneClickStopUrl(env.DATA, origin, {
                    userId,
                    termId,
                    sectionKey: emailAlerts[0].sectionKey,
                  }),
                )
              : renderSeatsOpenEmail(
                  origin,
                  emailAlerts,
                  await emailOffUrl(env.DATA, origin, userId, "seat-open"),
                ),
        });

  let failed = 0;
  const outcomes = alerts.map(({ row }): OutboxOutcome => {
    if (emailed && row.channel === "email") {
      if (emailed.ok) return { status: "sent", providerId: emailed.providerId };
      failed += 1;
      return failure(row, emailed.code, emailed.permanent, now);
    }
    if (inboxIn) return { status: "sent", providerId: null };
    failed += 1;
    return failure(row, "inbox", false, now);
  });
  await env.DB.batch(
    alerts.map(({ row }, i) =>
      finishOutboxRow(
        env.DB,
        row.id,
        outcomes[i] ?? { status: "sent", providerId: null },
      ),
    ),
  );
  return {
    sent: emailed?.ok || pushed ? alerts.length : 0,
    failed,
  };
}

export interface RetryResult {
  /** Rows looked at. */
  due: number;
  sent: number;
  /** Failed again: waiting for their next try. */
  failed: number;
  /** Given up: a permanent error, or the last try failed. */
  dead: number;
  /** The seats filled again (or the section went) before a retry. */
  expired: number;
  /** The watch or the account ended first. */
  dropped: number;
  skipped?: "disabled";
}

/**
 * Delivers again what's due in the outbox: alerts whose delivery failed,
 * after their backoff, and alerts a run decided but never finished. Each is
 * re-checked first, and an alert whose watch ended or whose seats filled
 * again isn't sent: nobody gets told about a seat that's gone.
 */
export async function retrySeatAlerts(
  env: Env,
  options: Omit<RunOptions, "waitUntil">,
): Promise<RetryResult> {
  const result: RetryResult = {
    due: 0,
    sent: 0,
    failed: 0,
    dead: 0,
    expired: 0,
    dropped: 0,
  };
  if (!alertsEnabled(env)) return { ...result, skipped: "disabled" };
  const { now } = options;
  const origin = options.origin ?? ALERTS_ORIGIN;
  const due = await dueOutboxRows(env.DB, now, ALERT_RETRY);
  result.due = due.length;
  if (due.length === 0) return result;

  const batches = new Map<string, OutboxRow[]>();
  for (const row of due) {
    const key = row.batch_key ?? `row:${row.id}`;
    batches.set(key, [...(batches.get(key) ?? []), row]);
  }
  const data = userDataForJob(env);
  const catalog = memoJson(env.DATA);
  for (const [batchKey, rows] of batches) {
    const [first] = rows;
    if (!first) continue;
    const userId = first.user_id;
    try {
      const user = await env.DB.prepare(
        "SELECT email, status FROM users WHERE id = ?1",
      )
        .bind(userId)
        .first<{ email: string | null; status: string }>();
      const ended: D1PreparedStatement[] = [];
      const pushed = await wasDelivered(env.DB, deliveryKey(batchKey, "push"));
      const alerts: Alert[] = [];
      for (const row of rows) {
        const watch =
          user?.status === "active" && user.email
            ? await getWatchByStoredKey(
                data,
                userId,
                row.term_id,
                row.section_key,
              )
            : null;
        if (!watch) {
          result.dropped += 1;
          ended.push(finishOutboxRow(env.DB, row.id, { status: "dropped" }));
          continue;
        }
        const [seats, found] = await Promise.all([
          currentSeats(catalog, row.term_id, watch.section_key),
          findSection(catalog, row.term_id, watch.section_key),
        ]);
        if (!seats || seats.open === 0 || !found) {
          result.expired += 1;
          ended.push(finishOutboxRow(env.DB, row.id, { status: "expired" }));
          // Its email never went, so without a push they heard nothing: the
          // next opening doesn't wait out this one's cooldown.
          if (!pushed) ended.push(forgetAlert(env.DB, row));
          continue;
        }
        alerts.push({
          ref: sectionRef(found),
          seats,
          sectionKey: watch.section_key,
          inboxId: inboxIdOf(row.dedupe_key),
          row,
        });
      }
      if (ended.length > 0) await env.DB.batch(ended);
      if (alerts.length === 0 || !user?.email) continue;
      const emailOn = channelOn(
        await readSettings(env.DB, userId),
        "seat-open",
        "email",
      );
      const delivered = await deliver(env, userId, user.email, alerts, {
        ...options,
        origin,
        batchKey,
        emailOn,
      });
      result.sent += alerts.length - delivered.failed;
      // Rows past their last try are dead; the rest wait for their next.
      const after = await outboxRowsByKey(
        env.DB,
        alerts.map((a) => a.row.dedupe_key),
      );
      for (const r of after) {
        if (r.status === "dead") result.dead += 1;
        else if (r.status === "retry") result.failed += 1;
      }
    } catch (error) {
      // Left as they were; the next pass tries them again.
      result.failed += rows.length;
      console.error({
        alerts: "seat alert retry failed",
        error: error instanceof Error ? error.name : "unknown",
      });
    }
  }
  return result;
}
