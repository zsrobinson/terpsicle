import { FeatureVarsSchema, PREVIEW_REVIEWS } from "~/core/schema";
import { runPlanetTerp } from "~/ingest/planetterp/planetterp";
import { type Job, jobHttp, jobLog, runJob } from "./job";
import { createPlanetTerpReviewSink } from "./planetterp-reviews";
import { createR2BlobStore } from "./r2-blob-store";

/**
 * Grade requests per nightly run: about 4 minutes of wall time at PlanetTerp's
 * pace, so the whole catalog's grades refresh roughly weekly.
 */
export const NIGHTLY_GRADE_REQUESTS = 700;

/**
 * How long after it starts the run may ask PlanetTerp anything. Publishing every department
 * after it takes up to four minutes more, and Cloudflare ends a run at 15:
 * with ten minutes of requests, nights when PlanetTerp slowed us down were
 * ended before anything was published or reported.
 */
export const PLANETTERP_REQUESTS_MS = 7 * 60_000;

/**
 * PlanetTerp ratings, review metadata and grade distributions (daily). When
 * PlanetTerp answers with an empty or truncated list, `runPlanetTerp` keeps
 * the last good files, marks the source stale and throws a
 * `SourceFailureError`, which `runJob` reports as `cron_job_failed`.
 */
export const runPlanetTerpJob: Job = async (context) => {
  await runJob("planetterp", context, async () => {
    const {
      errors,
      latestReviewAt: _,
      source,
      matchedBy,
      ...totals
    } = await runPlanetTerp({
      http: jobHttp(context, PLANETTERP_REQUESTS_MS),
      store: createR2BlobStore(context.env.DATA),
      now: context.now,
      log: jobLog,
      gradeRequests: NIGHTLY_GRADE_REQUESTS,
      // While our Reviews pages are off, only what the preview shows.
      reviewSink: await createPlanetTerpReviewSink(
        context.env.DB,
        context.now,
        FeatureVarsSchema.parse(context.env).REVIEWS_PAGES_ENABLED
          ? undefined
          : PREVIEW_REVIEWS,
      ),
    });
    const counts: Record<string, number> = {
      ...totals,
      // 1 while PlanetTerp has stopped publishing reviews (DATA.md §4.1).
      sourceStale: source.status === "ok" ? 0 : 1,
    };
    for (const [rule, n] of Object.entries(matchedBy))
      counts[`matchedBy.${rule}`] = n;
    return { counts, errors };
  });
};
