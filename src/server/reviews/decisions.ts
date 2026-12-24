// Reviews' side of a moderation decision made later: the owner approving,
// removing or undoing, or a retry that finally got an answer
// (MODERATION_HANDLERS, docs/MODERATION.md §6). Idempotent: undo calls it
// again, and a retry that failed partway runs it again.
import { mainReason } from "~/core/reviews";
import { liftStopStatements } from "../auth/stops";
import type {
  AuthorActor,
  HandlerContext,
  ItemChanged,
} from "../moderation/handlers";
import { openReports } from "../moderation/store";
import {
  getReview,
  heldWords,
  publish,
  reject,
  setPendingEdit,
  setWaiting,
  stopReviewAuthor,
} from "./store";

export async function applyReviewDecision(
  reviewId: string,
  decision: "publish" | "hold" | "remove",
  { db, now, reasons, text, decided }: HandlerContext,
): Promise<ItemChanged | undefined> {
  const review = await getReview(db, reviewId);
  // Deleted by its author since: there's nothing left to decide.
  if (!review || review.status === "deleted") return;
  // An edit is stored before it's read, so the words here can be newer than
  // the ones decided about, and nobody has checked those yet.
  const words = heldWords(review);
  if (text !== undefined && words !== text) return { changedTo: words };
  const edit = review.pending_edit;

  switch (decision) {
    case "publish":
      // Publishes a held, hidden or removed review, with its waiting edit;
      // or applies the waiting edit of a published one. Already up: no-op.
      if (review.status !== "published" || edit?.state === "waiting")
        await publish(db, review, now);
      return;

    case "remove": {
      if (review.status === "rejected") return;
      const reason = mainReason(reasons, "remove");
      // A published review with an edit waiting: the edit is what was
      // checked, so only the edit goes, unless readers' reports are waiting
      // too, in which case the owner has judged the review as a whole.
      if (
        review.status === "published" &&
        edit?.state === "waiting" &&
        (await openReports(db, "review", reviewId)).length === 0
      ) {
        await setPendingEdit(
          db,
          reviewId,
          { ...edit, state: "rejected", reason },
          now,
        );
        return;
      }
      await reject(db, reviewId, reason, now);
      return;
    }

    case "hold":
      // Undo: back to waiting for a person, as before the decision.
      if (
        review.status === "published" &&
        edit?.state === "rejected" &&
        (!decided || decided.text === null || edit.body === decided.text)
      ) {
        await setPendingEdit(
          db,
          reviewId,
          { ...edit, state: "waiting", reason: null },
          now,
        );
        return;
      }
      if (review.status === "held" || review.status === "hidden") return;
      // Edited since, and up on those words' own check.
      if (
        review.status === "published" &&
        decided &&
        (decided.text === null
          ? (review.edited_at ?? "") > (decided.at ?? "")
          : review.body !== decided.text)
      )
        return { changedTo: review.body };
      // A reported review goes back to hidden; one that never reached
      // readers, or was only held by the checks, to held.
      await setWaiting(
        db,
        reviewId,
        review.report_count > 0 ? "hidden" : "held",
        null,
        now,
      );
      return;
  }
}

/**
 * Reviews' side of the owner's stop (V2 §7.5 rule 3): the store records it
 * on the review's author and puts it in force. The author never leaves the
 * store; lifting works from the stop alone.
 */
export const reviewAuthorActor: AuthorActor = {
  stop: (reviewId, stop, { db, now }) =>
    stopReviewAuthor(db, reviewId, stop, now),
  restore: async (stopId, { db, now }) => {
    await db.batch(liftStopStatements(db, "review", stopId, now));
  },
};
