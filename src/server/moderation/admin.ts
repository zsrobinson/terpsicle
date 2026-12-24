// The owner's side of moderation: list held items, approve or remove them
// with a reason (and maybe stop their author), and undo (DESIGN §5: undo
// instead of confirmation dialogs).
// Items carry no author, so the admin view can't show one. The routes are
// `auth: "admin"` in ./api-routes.ts (identity's session check).
import { authorStopUntil } from "~/core/moderation";
import type {
  ModerationQueueRow,
  ModerationReason,
  QueueItem,
  QueueListInput,
  QueueListResult,
  ResolveInput,
  ResolveResult,
  UndoInput,
} from "~/core/schema";
import { randomToken, sha256Hex } from "../crypto";
import { reviewQueueContexts } from "../reviews/store";
import type { AuthorActors, ModerationHandlers } from "./handlers";
import {
  activeAuthorStop,
  closeDecidedRow,
  countOpen,
  getQueueRow,
  hasLaterRow,
  insertAuthorStop,
  insertDecision,
  listQueueRows,
  markAuthorStopUndone,
  setQueueStatus,
  toQueueItem,
  updateWaitingText,
} from "./store";

export type { ModerationHandler, ModerationHandlers } from "./handlers";

export interface AdminDeps {
  now: Date;
  handlers: ModerationHandlers;
  /** How "stop this author" reaches Reviews and Chat. */
  actors: AuthorActors;
}

export async function listQueue(
  db: D1Database,
  input: QueueListInput,
): Promise<QueueListResult> {
  const [rows, open] = await Promise.all([
    listQueueRows(db, input.status, input.limit),
    countOpen(db),
  ]);
  return {
    items: await withContext(
      db,
      await Promise.all(rows.map((r) => toQueueItem(db, r))),
    ),
    open,
  };
}

/** Adds what Reviews knows about held reviews: instructor, rating, term, grade. */
async function withContext(
  db: D1Database,
  items: QueueItem[],
): Promise<QueueItem[]> {
  const contexts = await reviewQueueContexts(
    db,
    items.filter((i) => i.kind === "review").map((i) => i.targetId),
  );
  return items.map((item) =>
    item.kind === "review"
      ? { ...item, review: contexts.get(item.targetId) ?? null }
      : item,
  );
}

const STOPPED: ModerationReason = {
  code: "author-stopped",
  source: "admin",
  action: "remove",
};

/**
 * The owner's decision on an open item, about the words they read
 * (`textHash`). If the author has changed them since, nothing is decided and
 * the item waits with the new ones.
 */
export async function resolveQueueItem(
  db: D1Database,
  input: ResolveInput,
  deps: AdminDeps,
): Promise<ResolveResult> {
  const row = await getQueueRow(db, input.id);
  if (!row || row.status === "retry") return { status: "not-found" };
  if (row.status === "closed") return { status: "already-decided" };
  const text = row.snapshot?.text ?? "";
  if ((await sha256Hex(text)) !== input.textHash) return { status: "changed" };
  return decideQueueRow(db, row, input, deps, text);
}

/**
 * Applies the owner's decision to a waiting item and records it. `text`: the
 * words it's about; left out, it's about the item whatever it says.
 */
export async function decideQueueRow(
  db: D1Database,
  row: ModerationQueueRow,
  input: Omit<ResolveInput, "id" | "textHash">,
  deps: AdminDeps,
  text?: string,
): Promise<ResolveResult> {
  const decision = input.action === "approve" ? "publish" : "remove";
  // The feature acts first: if it fails, nothing is recorded and the owner
  // can try again.
  const changed = await deps.handlers[row.surface]?.(row.ref, decision, {
    db,
    now: deps.now,
    reasons:
      decision === "remove"
        ? [
            {
              code: "admin",
              source: "admin",
              action: "remove",
              adminReason: input.reason,
            },
          ]
        : [],
    ...(text !== undefined ? { text } : {}),
  });
  if (changed) {
    // Edited, and the edit's own check hasn't reached the queue: the owner
    // reads the new words here instead.
    await updateWaitingText(db, row, changed.changedTo).run();
    return { status: "changed" };
  }
  // Then the author, if asked: only the feature knows who, so it records
  // the stop under an id from here and answers only whether anyone was
  // there to stop (not a purged account or a sample).
  const actor = deps.actors[row.surface];
  const asked =
    input.authorAction === "stop" && decision === "remove" && actor
      ? {
          id: randomToken(16),
          until: authorStopUntil(row.surface, deps.now),
        }
      : null;
  const stop =
    asked && (await actor?.stop(row.ref, asked, { db, now: deps.now }))
      ? asked
      : null;
  try {
    await db.batch([
      closeDecidedRow(db, row, deps.now),
      ...(stop ? [insertAuthorStop(db, row.id, stop, deps.now)] : []),
      insertDecision(db, {
        surface: row.surface,
        ref: row.ref,
        stage: "human",
        verdict: decision === "publish" ? "allow" : "remove",
        labels: stop ? [STOPPED] : [],
        guard: null,
        policy: null,
        models: null,
        latencyMs: null,
        decidedBy: "admin",
        reason: input.reason,
        now: deps.now,
      }),
    ]);
  } catch (error) {
    // Nothing recorded: take the stop back too, so none is left that the
    // panel can't show or undo. The owner can try again.
    if (stop) await actor?.restore(stop.id, { db, now: deps.now });
    throw error;
  }
  return ok(db, row.id);
}

/**
 * Puts a closed item back in the queue, held, as it was before. Where it
 * can't go back, the stop its author got with it is lifted all the same.
 */
export async function undoQueueItem(
  db: D1Database,
  input: UndoInput,
  deps: AdminDeps,
): Promise<ResolveResult> {
  const row = await getQueueRow(db, input.id);
  if (!row || row.status === "retry") return { status: "not-found" };
  // Still open, or the item was held again since (an edit), decided or not:
  // nothing to put back.
  if (row.status !== "closed") return { status: "nothing-to-undo" };
  if (await hasLaterRow(db, row)) return liftStopOnly(db, row, deps);
  const undo = { code: "undo", source: "admin", action: "hold" } as const;
  const changed = await deps.handlers[row.surface]?.(row.ref, "hold", {
    db,
    now: deps.now,
    reasons: [undo],
    decided: { at: row.closed_at, text: row.snapshot?.text ?? null },
  });
  // Up with other words now, which this decision wasn't about.
  if (changed) return liftStopOnly(db, row, deps);
  // The author's stop goes with the decision it came with; any other stop
  // on the same person stays.
  const stop = await activeAuthorStop(db, row.id);
  if (stop)
    await deps.actors[row.surface]?.restore(stop.id, { db, now: deps.now });
  await db.batch([
    setQueueStatus(db, row.id, "open", null),
    ...(stop ? [markAuthorStopUndone(db, stop.id, deps.now)] : []),
    insertDecision(db, {
      surface: row.surface,
      ref: row.ref,
      stage: "human",
      verdict: "hold",
      labels: [undo],
      guard: null,
      policy: null,
      models: null,
      latencyMs: null,
      decidedBy: "admin",
      reason: null,
      now: deps.now,
    }),
  ]);
  return ok(db, row.id);
}

/** Undo where the words have moved on: only the author's stop is left to lift. */
async function liftStopOnly(
  db: D1Database,
  row: ModerationQueueRow,
  deps: AdminDeps,
): Promise<ResolveResult> {
  const stop = await activeAuthorStop(db, row.id);
  if (!stop) return { status: "nothing-to-undo" };
  await deps.actors[row.surface]?.restore(stop.id, { db, now: deps.now });
  await markAuthorStopUndone(db, stop.id, deps.now).run();
  return { status: "stop-lifted" };
}

async function ok(db: D1Database, id: string): Promise<ResolveResult> {
  // The row was just read and only updated since, so it's there.
  const updated = await getQueueRow(db, id);
  if (!updated) return { status: "not-found" };
  const [item] = await withContext(db, [await toQueueItem(db, updated)]);
  return item ? { status: "ok", item } : { status: "not-found" };
}
