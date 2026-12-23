// One stored feed, fetched and written (docs/V3.md §3.5): shared by the cron
// and `todo/refresh`. One D1 batch per feed; an unchanged feed writes one row.
import { TODO_MAX_FEED_ITEMS } from "~/core/schema";
import { newYorkDateOf } from "~/core/time/zones";
import {
  afterFailure,
  backoffMs,
  keepInWindow,
  nextFetch,
  parseIcs,
} from "~/core/todo";
import type { UserData } from "../security/user-keys";
import type { TodoMode } from "./config";
import {
  type FeedOwner,
  loadSealedLinks,
  requireLinkStatement,
  resealStatement,
} from "./crypto";
import { fetchSealedFeed } from "./fetch";
import {
  type FeedFailure,
  feedFailureStatement,
  feedOwner,
  feedSuccessStatement,
  replaceItemsStatements,
  type TodoFeedRow,
} from "./store";

export type RefreshOutcome =
  /** New items were written. */
  | { kind: "fetched"; paused: boolean }
  /** ELMS answered 304. */
  | { kind: "not-modified"; paused: boolean }
  /** The same body as last time. */
  | { kind: "unchanged"; paused: boolean }
  | { kind: "failed"; broken: boolean }
  /** Disconnected, or given a new link, while ELMS was answering: nothing written. */
  | { kind: "superseded" };

export interface RefreshOptions {
  now: Date;
  /** In [0, 1), for the backoff's jitter. */
  random: number;
  /** The person has /todo open (a refresh from the app). */
  opened: boolean;
  /**
   * Whether the person has "Due tomorrow" on, which keeps the 20-minute
   * cadence and stops pausing.
   */
  dueTomorrowOn: boolean;
}

export async function refreshFeed(
  data: UserData,
  mode: Extract<TodoMode, { kind: "live" | "test" }>,
  row: TodoFeedRow,
  sealed: string,
  options: RefreshOptions,
): Promise<RefreshOutcome> {
  const { now, opened } = options;
  const { db } = data;
  const owner: FeedOwner = feedOwner(row);
  const { result, resealed } = await fetchSealedFeed(mode.keys, owner, sealed, {
    fetch: mode.fetch,
    etag: row.etag,
    lastModified: row.last_modified,
  });
  const statements: D1PreparedStatement[] = resealed
    ? [resealStatement(db, owner, resealed)]
    : [];
  const next = nextFetch({
    now,
    lastOpenedAt: opened ? now : new Date(row.last_opened_at),
    dueTomorrowOn: options.dueTomorrowOn,
  });
  const paused = next.status === "paused";

  // ELMS can take ten seconds to answer. A disconnect in that time promised
  // the items were gone, and a new link has its own: this answer is neither's.
  const write = async (outcome: RefreshOutcome): Promise<RefreshOutcome> => {
    try {
      await db.batch([requireLinkStatement(db, owner, sealed), ...statements]);
      return outcome;
    } catch (error) {
      const link = (await loadSealedLinks(db, [owner]))(owner);
      if (link !== sealed) return { kind: "superseded" };
      throw error;
    }
  };

  const fail = async (code: FeedFailure["code"]): Promise<RefreshOutcome> => {
    const failures = row.failure_count + 1;
    const strikes = afterFailure(
      {
        strikes: row.gone_strikes,
        at: row.gone_at === null ? null : new Date(row.gone_at),
      },
      code,
      now,
    );
    statements.push(
      feedFailureStatement(db, owner, {
        now,
        code,
        failures,
        goneStrikes: strikes.strikes,
        goneAt: strikes.at,
        broken: strikes.broken,
        nextAt: new Date(now.getTime() + backoffMs(failures, options.random)),
        opened,
      }),
    );
    return write({ kind: "failed", broken: strikes.broken });
  };

  if (!result.ok) return fail(result.code);
  if (result.notModified || result.hash === row.content_hash) {
    statements.push(
      feedSuccessStatement(db, owner, {
        now,
        next,
        body: result.notModified
          ? null
          : {
              etag: result.etag,
              lastModified: result.lastModified,
              hash: result.hash,
            },
        itemCount: null,
        opened,
      }),
    );
    return write({
      kind: result.notModified ? "not-modified" : "unchanged",
      paused,
    });
  }

  const parsed = parseIcs(result.text, "elms");
  // A page (ELMS's sign-in, or an error) isn't a calendar; a calendar cut
  // off on the way never replaces the items we have.
  if (!parsed.recognized) return fail("not-a-calendar");
  if (!parsed.complete) return fail("network");
  const { kept } = keepInWindow(
    parsed.items,
    newYorkDateOf(now.getTime()),
    TODO_MAX_FEED_ITEMS,
  );
  statements.push(
    ...(await replaceItemsStatements(data, owner.userId, "elms", kept, now)),
    feedSuccessStatement(db, owner, {
      now,
      next,
      body: {
        etag: result.etag,
        lastModified: result.lastModified,
        hash: result.hash,
      },
      itemCount: kept.length,
      opened,
    }),
  );
  return write({ kind: "fetched", paused });
}
