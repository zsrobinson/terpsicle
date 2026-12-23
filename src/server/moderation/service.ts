// moderate(): the one entry point Reviews and Chat call before showing anything
// a person wrote. It runs the pipeline in classify.ts, records the decision
// (never the author), and queues what needs more:
// - a review held for a real reason waits for the owner; one held only because
//   a check couldn't run waits as `retry`, and retryHeld() (every 5 minutes,
//   src/jobs/moderation.ts) screens it again before the owner ever sees it;
// - chat never reaches the owner. A message the models couldn't read went out
//   on the rules alone; it waits as `retry` too, and the cron reads it again
//   and takes it down if it shouldn't be up.
//
// API and flow: docs/MODERATION.md.
import { isUrgent, needsRetry, uncheckedBy } from "~/core/moderation";
import {
  type CourseCode,
  type ModerationDecision,
  type ModerationInput,
  ModerationInputSchema,
  type ModerationKind,
  type ModerationReason,
  type ModerationResult,
  type QueueSnapshot,
} from "~/core/schema";
import { hit } from "../counters";
import {
  type Classified,
  classify,
  type ModerationConfig,
  resolveConfig,
} from "./classify";
import {
  type ModerationHandlerEnv,
  type ModerationHandlers,
  moderationHandlers,
} from "./handlers";
import { moderationModels } from "./offline-models";
import {
  autoVerdict,
  blankOldSnapshots,
  decisionOf,
  decisionsFor,
  deleteRetryRow,
  dropWaitingQueueItem,
  getWaitingRow,
  insertDecision,
  listRetryRows,
  queueOpenItem,
  retryUnchanged,
  setQueueStatus,
  updateRetryRow,
  updateWaitingText,
  upsertQueueItem,
} from "./store";

export interface ModerationEnv extends ModerationHandlerEnv {
  DB: D1Database;
  AI: Ai;
  /** Model calls per UTC day, at most (Workers AI cost). */
  MODERATION_DAILY_CAP?: string;
  /** Optional JSON overrides for models and thresholds (ModerationConfigOverridesSchema). */
  MODERATION_CONFIG?: string;
  /** "true" in `pnpm dev:mock` only: offline stand-ins for the models (./offline-models). */
  MODERATION_OFFLINE?: string;
  AUTH_TEST_MODE?: string;
}

/** V2 §13. Every attempt counts, hedges and retries included. */
export const DEFAULT_DAILY_CAP = 2_000;
/** The `counters` row that counts model attempts per UTC day. */
export const CAP_COUNTER = "moderation";
export const CAP_WINDOW = { seconds: 86_400 };

/** MODERATION_DAILY_CAP, or the default when it's unset or not a number. */
export function dailyCap(env: Pick<ModerationEnv, "MODERATION_DAILY_CAP">) {
  return (
    Number(env.MODERATION_DAILY_CAP ?? DEFAULT_DAILY_CAP) || DEFAULT_DAILY_CAP
  );
}

/**
 * Automatic re-screens before a failed check goes to the owner. The cron
 * runs every 5 minutes, so the first comes within 5 minutes and the last
 * within 10; two ride out a short Workers AI blip.
 */
export const MAX_RETRIES = 2;
/** Retry rows screened per cron run, to bound its wall time. */
const RETRY_BATCH = 25;

export interface ModerationDeps {
  now: Date;
  /** Overrides MODERATION_CONFIG, for tests. */
  config?: ModerationConfig;
}

function classifier(env: ModerationEnv, deps: ModerationDeps) {
  const cap = dailyCap(env);
  const config = deps.config ?? resolveConfig(env.MODERATION_CONFIG);
  return (input: ModerationInput) =>
    classify(input, {
      ai: moderationModels(env, input.kind),
      config,
      budget: async () =>
        (await hit(env.DB, CAP_COUNTER, CAP_WINDOW, deps.now)) <= cap,
    });
}

const publicResult = (c: Classified): ModerationResult => ({
  decision: c.decision,
  reasons: c.reasons,
  model: c.model,
  scores: c.scores,
});

function decisionStatement(
  env: ModerationEnv,
  surface: ModerationKind,
  ref: string,
  c: Classified,
  now: Date,
): D1PreparedStatement {
  const ranModels = c.model.guard !== null || c.model.policy !== null;
  return insertDecision(env.DB, {
    surface,
    ref,
    stage: ranModels ? "model" : "rules",
    verdict: autoVerdict(c.decision),
    labels: c.reasons,
    guard: c.guard,
    policy: c.model.policy ? c.scores : null,
    models: ranModels ? c.model : null,
    latencyMs: ranModels ? c.latencyMs : null,
    decidedBy: "system",
    reason: null,
    now,
  });
}

/**
 * What waits after a decision: a held review (for the owner, or for a
 * retry), or a chat message posted on the rules alone (for a retry). Chat
 * never waits for the owner.
 */
function waitingStatus(
  kind: ModerationKind,
  c: Classified,
): "retry" | "open" | null {
  if (kind === "chat")
    return c.decision === "publish" && uncheckedBy(c.reasons) ? "retry" : null;
  if (c.decision !== "hold") return null;
  return needsRetry(c.reasons) ? "retry" : "open";
}

/**
 * Decides whether `text` can be shown, records the decision (never the
 * author), and queues what needs more (`waitingStatus`). Throws only when
 * the input is malformed or D1 fails; model trouble holds a review, and
 * posts a chat message on the rules alone, both read again automatically.
 */
export async function moderate(
  env: ModerationEnv,
  input: ModerationInput,
  deps: ModerationDeps,
): Promise<ModerationResult> {
  const parsed = ModerationInputSchema.parse(input);
  const { kind, text, context } = parsed;
  const c = await classifier(env, deps)(parsed);
  const snapshot: QueueSnapshot = {
    text,
    course: context.course ?? null,
    activeAssignments: context.activeAssignments ?? false,
    scores: c.scores,
    retries: 0,
  };
  const status = waitingStatus(kind, c);
  // What a person was asked for reasons that aren't the text's stays asked,
  // whatever the models make of new words.
  const waiting =
    kind === "review"
      ? await getWaitingRow(env.DB, kind, context.targetId)
      : null;
  const asked = (waiting?.labels ?? []).filter((r) =>
    // Words that are never fine settle a burst: there's nothing to publish.
    r.code === "burst" ? c.decision !== "remove" : r.code === "reported",
  );
  const decided = decisionStatement(env, kind, context.targetId, c, deps.now);
  if (status || asked.some((r) => r.code === "burst"))
    await env.DB.batch([
      decided,
      upsertQueueItem(env.DB, {
        surface: kind,
        ref: context.targetId,
        snapshot,
        labels: mergeReasons(c.reasons, asked),
        urgent:
          kind === "review" &&
          (isUrgent(c.reasons) || (asked.length > 0 && !!waiting?.urgent)),
        status: asked.length > 0 ? "open" : (status ?? "open"),
        now: deps.now,
      }),
    ]);
  // Only reports wait: they're about the words the row already holds.
  else if (asked.length > 0) await decided.run();
  else
    await env.DB.batch([
      decided,
      dropWaitingQueueItem(env.DB, kind, context.targetId),
    ]);
  return publicResult(c);
}

/** Something a feature sends to the owner without a model deciding it. */
export interface OwnerItem {
  kind: ModerationKind;
  targetId: string;
  /** What readers see (or would see): the snapshot for a new queue row. */
  text: string;
  course: CourseCode | null;
  /** Why: `reported` from reports, `burst` from Reviews' limits. */
  reasons: readonly ModerationReason[];
  urgent: boolean;
}

const reasonKey = (r: ModerationReason) =>
  `${r.code}|${r.source}|${r.report ?? ""}|${r.category ?? ""}`;

/** Old labels with new ones added; a newer label replaces its same-kind twin. */
function mergeReasons(
  old: readonly ModerationReason[],
  added: readonly ModerationReason[],
): ModerationReason[] {
  const merged = new Map(old.map((r) => [reasonKey(r), r]));
  for (const r of added) merged.set(reasonKey(r), r);
  return [...merged.values()];
}

/**
 * Puts an item in the owner's queue for a reason that isn't the text's:
 * readers reported it (V2 §9.3), or Reviews saw a burst (V2 §7.4). An item
 * already waiting keeps its place and snapshot, gains the reasons, and
 * becomes the owner's (a retry wouldn't answer a report). `decision` also
 * logs what the feature did: `hide` when reports took it down, `hold` for a
 * burst. Like moderate(), nothing here names an author.
 */
export async function queueForOwner(
  env: Pick<ModerationEnv, "DB">,
  item: OwnerItem,
  deps: {
    now: Date;
    decision?: { stage: "rules" | "reports"; verdict: "hold" | "hide" };
  },
): Promise<void> {
  const waiting = await getWaitingRow(env.DB, item.kind, item.targetId);
  const labels = mergeReasons(waiting?.labels ?? [], item.reasons);
  const statements = [
    queueOpenItem(env.DB, {
      surface: item.kind,
      ref: item.targetId,
      snapshot: {
        text: item.text,
        course: item.course,
        activeAssignments: false,
        scores: {},
        retries: 0,
      },
      labels,
      urgent: item.urgent || isUrgent(item.reasons),
      now: deps.now,
    }),
  ];
  if (deps.decision)
    statements.push(
      insertDecision(env.DB, {
        surface: item.kind,
        ref: item.targetId,
        stage: deps.decision.stage,
        verdict: deps.decision.verdict,
        labels: item.reasons,
        guard: null,
        policy: null,
        models: null,
        latencyMs: null,
        decidedBy: "system",
        reason: null,
        now: deps.now,
      }),
    );
  await env.DB.batch(statements);
}

/**
 * Logs what a feature decided on its own, without the models: chat's spam
 * guard (`rules`, `reject`), and chat's reports hiding a message from its
 * room or a withdrawn report putting it back (`reports`, `hide` or
 * `restore`). Text-free and author-free, like every decision row; nothing
 * is queued.
 */
export async function logDecision(
  env: Pick<ModerationEnv, "DB">,
  d: {
    kind: ModerationKind;
    targetId: string;
    stage: "rules" | "reports";
    verdict: "reject" | "hide" | "restore";
    reasons: readonly ModerationReason[];
    now: Date;
  },
): Promise<void> {
  await insertDecision(env.DB, {
    surface: d.kind,
    ref: d.targetId,
    stage: d.stage,
    verdict: d.verdict,
    labels: d.reasons,
    guard: null,
    policy: null,
    models: null,
    latencyMs: null,
    decidedBy: "system",
    reason: null,
    now: d.now,
  }).run();
}

/**
 * Takes an item out of the queue because it's gone (its author deleted it).
 * The decision log keeps its history.
 */
export async function withdrawFromQueue(
  db: D1Database,
  kind: ModerationKind,
  targetId: string,
): Promise<void> {
  await dropWaitingQueueItem(db, kind, targetId).run();
}

export interface RetryReport {
  retried: number;
  published: number;
  /** Removed (a review), or taken down as not allowed (a chat message). */
  removed: number;
  /** A review held for a real reason, or still failing after MAX_RETRIES: now the owner's. */
  toOwner: number;
  /** Chat messages still unread by the models after MAX_RETRIES: they stay up on the rules. */
  gaveUp: number;
  /** Still failing; tried again next run. */
  waiting: number;
  /** The owning feature's handler threw; left as it was, tried again next run. */
  handlerErrors: number;
}

/**
 * Screens `retry` items again.
 * - A review that passes is published (and never reached the owner); one
 *   that fails a real check, or keeps hitting a failed check MAX_RETRIES
 *   times, goes to the owner's queue.
 * - A chat message that went out on the rules alone stays up if it passes
 *   and comes down if it doesn't. If the models still can't read it after
 *   MAX_RETRIES, it stays up and nothing waits any more: chat never reaches
 *   the owner.
 */
export async function retryHeld(
  env: ModerationEnv,
  deps: ModerationDeps & { handlers?: ModerationHandlers },
): Promise<RetryReport> {
  const handlers = deps.handlers ?? moderationHandlers(env);
  const report: RetryReport = {
    retried: 0,
    published: 0,
    removed: 0,
    toOwner: 0,
    gaveUp: 0,
    waiting: 0,
    handlerErrors: 0,
  };
  const screen = classifier(env, deps);
  for (const row of await listRetryRows(env.DB, RETRY_BATCH)) {
    // Only closed items are ever blanked, so this can't happen; if it does,
    // there's nothing to screen and the owner decides.
    if (!row.snapshot) {
      await setQueueStatus(env.DB, row.id, "open", null).run();
      report.toOwner++;
      continue;
    }
    report.retried++;
    const s = row.snapshot;
    const c = await screen({
      kind: row.surface,
      text: s.text,
      context: {
        targetId: row.ref,
        ...(s.course ? { course: s.course } : {}),
        activeAssignments: s.activeAssignments,
      },
    });
    // Edited, reported or deleted while the models read it: this answer is
    // about something else. What's waiting now gets its own.
    if (!(await retryUnchanged(env.DB, row.id, s.text))) {
      report.waiting++;
      continue;
    }
    const retries = s.retries + 1;
    // Chat: up or down, never the owner's. Still unread and tries left: wait.
    if (row.surface === "chat") {
      const unread = c.decision === "publish" && uncheckedBy(c.reasons);
      if (unread && retries < MAX_RETRIES) {
        await env.DB.batch([
          decisionStatement(env, row.surface, row.ref, c, deps.now),
          updateRetryRow(env.DB, row.id, {
            status: "retry",
            snapshot: { ...s, scores: c.scores, retries },
            labels: c.reasons,
            urgent: false,
          }),
        ]);
        report.waiting++;
        continue;
      }
      try {
        // Idempotent for a message that's up already; an old one still
        // `checking` goes up now.
        await handlers.chat?.(row.ref, c.decision, {
          db: env.DB,
          now: deps.now,
          reasons: c.reasons,
          text: s.text,
          retry: true,
        });
      } catch (error) {
        console.warn({
          moderation: "retry handler error",
          surface: row.surface,
          error: String(error),
        });
        report.handlerErrors++;
        continue;
      }
      await env.DB.batch([
        decisionStatement(env, row.surface, row.ref, c, deps.now),
        deleteRetryRow(env.DB, row.id, s.text),
      ]);
      if (c.decision !== "publish") report.removed++;
      else if (unread) report.gaveUp++;
      else report.published++;
      continue;
    }
    if (c.decision !== "hold") {
      try {
        const changed = await handlers[row.surface]?.(row.ref, c.decision, {
          db: env.DB,
          now: deps.now,
          reasons: c.reasons,
          text: s.text,
          retry: true,
        });
        if (changed) {
          // An edit whose own check hasn't answered yet: this answer isn't
          // about it. The next run reads the new words, should that check
          // never finish.
          await updateWaitingText(env.DB, row, changed.changedTo).run();
          report.waiting++;
          continue;
        }
      } catch (error) {
        console.warn({
          moderation: "retry handler error",
          surface: row.surface,
          error: String(error),
        });
        report.handlerErrors++;
        continue;
      }
      await env.DB.batch([
        decisionStatement(env, row.surface, row.ref, c, deps.now),
        deleteRetryRow(env.DB, row.id, s.text),
      ]);
      if (c.decision === "publish") report.published++;
      else report.removed++;
      continue;
    }
    const stillFailing = needsRetry(c.reasons);
    const status = stillFailing && retries < MAX_RETRIES ? "retry" : "open";
    await env.DB.batch([
      decisionStatement(env, row.surface, row.ref, c, deps.now),
      updateRetryRow(env.DB, row.id, {
        status,
        snapshot: { ...s, scores: c.scores, retries },
        labels: c.reasons,
        urgent: isUrgent(c.reasons),
      }),
    ]);
    if (status === "open") report.toOwner++;
    else report.waiting++;
  }
  return report;
}

/** Blanks held text 30 days after its item closed (V2 §9.4). */
export const blankClosedSnapshots = (env: ModerationEnv, now: Date) =>
  blankOldSnapshots(env.DB, now);

/**
 * The latest decision with its reasons, so a feature can tell a hold that
 * waits for a retry (`needsRetry`) from one that waits for the owner.
 */
export async function latestDecision(
  db: D1Database,
  kind: ModerationKind,
  targetId: string,
): Promise<{
  decision: ModerationDecision;
  reasons: ModerationReason[];
  /** When it was decided, ISO: an edit after it hasn't been screened. */
  decidedAt: string;
} | null> {
  const decisions = await decisionsFor(db, kind, targetId);
  const latest = decisions.at(-1);
  return latest
    ? {
        decision: decisionOf(latest.verdict),
        reasons: latest.labels,
        decidedAt: latest.created_at,
      }
    : null;
}
