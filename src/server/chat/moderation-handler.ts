// Chat's side of moderation's later decisions (docs/MODERATION.md §6): a
// retry that passes, or the owner, reaches the message's CourseChat object,
// which shows, holds or removes it and tells the room.
import {
  ChatMessageIdSchema,
  CourseCodeSchema,
  courseRoomId,
  type ModerationReason,
  TermIdSchema,
} from "~/core/schema";
import { liftStopStatements } from "../auth/stops";
import type { AuthorActor } from "../moderation/handlers";
import type { CourseChatNamespace } from "./course-chat";

/** What a chat message is called in moderation: `<termId>:<courseCode>:<messageId>`. */
export function chatTargetId(
  termId: string,
  courseCode: string,
  messageId: string,
): string {
  return `${termId}:${courseCode}:${messageId}`;
}

export function parseChatTargetId(
  targetId: string,
): { termId: string; courseCode: string; messageId: string } | null {
  const [termId, courseCode, messageId, ...rest] = targetId.split(":");
  if (
    rest.length > 0 ||
    !TermIdSchema.safeParse(termId).success ||
    !CourseCodeSchema.safeParse(courseCode).success ||
    !ChatMessageIdSchema.safeParse(messageId).success
  )
    return null;
  // The checks above guarantee all three are strings.
  return {
    termId: termId as string,
    courseCode: courseCode as string,
    messageId: messageId as string,
  };
}

/**
 * Chat's handler: the owner's own tools (the owner's `admin` reason makes a
 * removal "removed"), and chat's re-reads, which carry the text they read
 * (`retriedText`) so a stale answer never lands on newer words or a message
 * the spam guard or reports kept out.
 */
export function chatModerationHandler(namespace: CourseChatNamespace) {
  return async (
    targetId: string,
    decision: "publish" | "hold" | "remove",
    ctx?: { reasons?: readonly ModerationReason[]; retriedText?: string },
  ): Promise<void> => {
    const target = parseChatTargetId(targetId);
    // Not one of ours (a malformed ref): nothing to deliver.
    if (!target) return;
    const stub = namespace.get(
      namespace.idFromName(courseRoomId(target.termId, target.courseCode)),
    );
    await stub.applyDecision({
      ...target,
      decision,
      ...(ctx?.reasons ? { reasons: [...ctx.reasons] } : {}),
      ...(ctx?.retriedText !== undefined
        ? { retriedText: ctx.retriedText }
        : {}),
    });
  };
}

/**
 * Chat's side of the owner's stop (V2.md §10): the message's object knows
 * its author and records the stop; lifting it needs only D1.
 */
export function chatAuthorActor(namespace: CourseChatNamespace): AuthorActor {
  return {
    async stop(targetId, stop) {
      const target = parseChatTargetId(targetId);
      if (!target) return false;
      return namespace
        .get(
          namespace.idFromName(courseRoomId(target.termId, target.courseCode)),
        )
        .stopAuthor({ ...target, stop });
    },
    async restore(stopId, { db, now }) {
      await db.batch(liftStopStatements(db, "chat", stopId, now));
    },
  };
}
