import { runSeats } from "~/ingest/seats";
import { notifySeatChanges, retrySeatAlerts } from "~/server/alerts/notify";
import { type Job, jobHttp, jobLog, runJob } from "./job";
import { createR2BlobStore } from "./r2-blob-store";

/**
 * Under the 5 minutes between runs: the jobs that share the cron (alerts,
 * moderation, notifications) wait for it, however slow Testudo is.
 */
export const SEATS_REQUESTS_MS = 4 * 60_000;

/**
 * Sections for every department of every active term → seats + changes.
 * Every 5 minutes, so it has 30 s of CPU; a term whose "Open Seats as of"
 * stamp hasn't moved is skipped (refreshed at least hourly anyway). When a
 * term's counts change, watchers of reopened sections get an email (M7).
 */
export const runSeatsJob: Job = async (context) => {
  await runJob("seats", context, async () => {
    let alertsSent = 0;
    let alertsHeld = 0;
    let alertsFailed = 0;
    const result = await runSeats({
      http: jobHttp(context, SEATS_REQUESTS_MS),
      store: createR2BlobStore(context.env.DATA),
      now: context.now,
      log: jobLog,
      onSeatsPublished: async (before, after) => {
        const result = await notifySeatChanges(context.env, before, after, {
          now: context.now,
        });
        alertsSent += result.sent;
        alertsHeld += result.held;
        alertsFailed += result.failed;
        // Not done with these counts: the next run goes over them again.
        if (result.undecided)
          throw new Error(`${result.undecided} left for the next run`);
      },
    });
    const counts = {
      alertsSent,
      alertsHeld,
      alertsFailed,
      refreshed: result.terms.filter((t) => t.status === "refreshed").length,
      unchanged: result.terms.filter((t) => t.status === "unchanged").length,
      skipped: result.terms.filter((t) => t.status === "skipped").length,
      sections: sum(result.terms.map((t) => t.sections)),
      changes: sum(result.terms.map((t) => t.changes)),
      rewrittenDepartments: sum(
        result.terms.map((t) => t.rewrittenDepartments),
      ),
      failedDepartments: sum(result.terms.map((t) => t.failedDepartments)),
    };
    return { counts, errors: result.errors };
  });
};

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

/**
 * The seat-alert outbox's retry pass (DATA.md §7.1 "Delivery"): its own job
 * on the seats cron, so alerts that failed still go when the seats job
 * itself fails.
 */
export const runSeatAlertsJob: Job = async (context) => {
  await runJob("seat-alerts", context, async () => {
    const result = await retrySeatAlerts(context.env, {
      now: context.now,
      ...(context.fetch ? { fetch: context.fetch } : {}),
    });
    const { skipped: _, ...counts } = result;
    return { counts, errors: [] };
  });
};
