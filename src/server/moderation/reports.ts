// POST /api/reports/create (V2 §9.3), shared by Reviews and Chat: one report
// per person per item.
// - Reviews: every report puts the item in the owner's queue; 3 different
//   people, or 1 report of a threat, personal info or a named student, take it
//   down until a person decides.
// - Chat needs no person: a report hides the message for its reporter at once,
//   and 3 different people hide it from the room. Nothing is queued, and
//   `reports/withdraw` (the report's Undo) takes one back.
import { reportReasons, reportsAreUrgent, shouldHide } from "~/core/moderation";
import type {
  CourseCode,
  ReportCreateInput,
  ReportCreateResult,
  ReportWithdrawInput,
  ReportWithdrawResult,
} from "~/core/schema";
import { apiError } from "../api/http";
import type { IdentityRouteContext } from "../auth/api";
import { chatReportTarget } from "../chat/report-target";
import { reviewReportTarget } from "../reviews/report-target";
import type { ModerationHandlerEnv } from "./handlers";
import { logDecision, type ModerationEnv, queueForOwner } from "./service";
import { deleteReport, insertReport, openReports } from "./store";

/** What a report needs to know about the item it's about. */
export interface ReportedItem {
  /** The reporter wrote it: the only thing said about its author. */
  own: boolean;
  /** Up for readers now (not already taken down). */
  shown: boolean;
  /** What readers see: the queue snapshot (Reviews). */
  text: string;
  course: CourseCode | null;
}

/** How Reviews' reports reach a review: the owner decides what they mean. */
export interface ReportTarget {
  /** The item, if readers can see it (or just could). */
  find(
    db: D1Database,
    ref: string,
    reporterId: string,
  ): Promise<ReportedItem | null>;
  /** Notes how many people have reported the item. */
  counted(db: D1Database, ref: string, now: Date): Promise<void>;
  /** Takes the item down; false if it was already down. */
  hide(db: D1Database, ref: string, now: Date): Promise<boolean>;
}

/** How Chat's reports reach a message: they act on their own. */
export interface OwnerlessReportTarget {
  find: ReportTarget["find"];
  /** Hides it for the reporter, and from everyone at enough people; whether it's now hidden from everyone. */
  reported(
    db: D1Database,
    ref: string,
    reporterId: string,
  ): Promise<{ hidden: boolean } | null>;
  /** Takes a report back; whether that put it back in front of everyone. Null when it's gone. */
  withdrawn(
    db: D1Database,
    ref: string,
    reporterId: string,
  ): Promise<{ restored: boolean } | null>;
}

export interface ReportTargets {
  review?: ReportTarget;
  chat?: OwnerlessReportTarget;
}

export const REPORT_TARGETS: ReportTargets = { review: reviewReportTarget };

/**
 * The live targets, for this Worker's bindings: Reviews' works on D1 alone,
 * Chat's reaches the message's CourseChat object through `COURSE_CHAT`.
 */
export function reportTargets(env: ModerationHandlerEnv): ReportTargets {
  return env.COURSE_CHAT
    ? { ...REPORT_TARGETS, chat: chatReportTarget(env.COURSE_CHAT) }
    : REPORT_TARGETS;
}

export async function createReport(
  env: Pick<ModerationEnv, "DB">,
  input: ReportCreateInput,
  ctx: IdentityRouteContext,
  targets: ReportTargets = REPORT_TARGETS,
): Promise<ReportCreateResult | Response> {
  const user = ctx.session?.user;
  if (!user) return apiError("unauthorized");
  const { now } = ctx;
  if (input.surface === "chat")
    return chatReport(env, input, user.id, now, targets.chat);
  const target = targets[input.surface];
  const item = await target?.find(env.DB, input.ref, user.id);
  if (!target || !item) return { status: "not-found" };
  if (item.own) return { status: "own" };

  const note = input.note?.trim() || null;
  const recorded = await insertReport(env.DB, {
    surface: input.surface,
    ref: input.ref,
    reporterId: user.id,
    reason: input.reason,
    note,
    now,
  });
  const reports = await openReports(env.DB, input.surface, input.ref);
  // One report per person per item, and the owner has answered this one.
  if (!recorded && !reports.some((r) => r.reporterId === user.id))
    return { status: "reported" };
  // The rest runs again for a report that's still open: each step changes
  // nothing the second time, and a first try that failed partway through
  // hadn't reached the owner.
  await target.counted(env.DB, input.ref, now);

  const tookDown =
    item.shown && shouldHide(reports)
      ? await target.hide(env.DB, input.ref, now)
      : false;
  await queueForOwner(
    env,
    {
      kind: input.surface,
      targetId: input.ref,
      text: item.text,
      course: item.course,
      // Reasons only: who reported stays in `reports`, out of the queue.
      reasons: reportReasons(reports),
      urgent: reportsAreUrgent(reports),
    },
    tookDown
      ? { now, decision: { stage: "reports", verdict: "hide" } }
      : { now },
  );
  return { status: "reported" };
}

/**
 * A chat report: recorded once per person (its reason, never a note, since
 * nobody reads one), then the message is hidden for the reporter, and from
 * the room once enough people have reported it, which the decision log
 * notes without naming anyone.
 */
async function chatReport(
  env: Pick<ModerationEnv, "DB">,
  input: Extract<ReportCreateInput, { surface: "chat" }>,
  reporterId: string,
  now: Date,
  target: OwnerlessReportTarget | undefined,
): Promise<ReportCreateResult> {
  const item = await target?.find(env.DB, input.ref, reporterId);
  if (!target || !item) return { status: "not-found" };
  if (item.own) return { status: "own" };
  await insertReport(env.DB, {
    surface: "chat",
    ref: input.ref,
    reporterId,
    reason: input.reason,
    note: null,
    now,
  });
  // Again, even when it was reported before: the hide is idempotent, and
  // a report whose first try didn't reach the object still lands.
  const result = await target.reported(env.DB, input.ref, reporterId);
  if (result?.hidden)
    await logDecision(env, {
      kind: "chat",
      targetId: input.ref,
      stage: "reports",
      verdict: "hide",
      reasons: reportReasons(await openReports(env.DB, "chat", input.ref)),
      now,
    });
  return { status: "reported" };
}

/**
 * POST /api/reports/withdraw: a chat report's Undo. The report goes, the
 * message comes back for its reporter, and back to the room if that report
 * was what hid it.
 */
export async function withdrawReport(
  env: Pick<ModerationEnv, "DB">,
  input: ReportWithdrawInput,
  ctx: IdentityRouteContext,
  targets: ReportTargets = REPORT_TARGETS,
): Promise<ReportWithdrawResult | Response> {
  const user = ctx.session?.user;
  if (!user) return apiError("unauthorized");
  const target = targets.chat;
  if (!target) return { status: "not-found" };
  const removed = await deleteReport(env.DB, "chat", input.ref, user.id);
  const result = await target.withdrawn(env.DB, input.ref, user.id);
  // Only a report of yours can be taken back.
  if (!removed || !result) return { status: "not-found" };
  if (result?.restored)
    await logDecision(env, {
      kind: "chat",
      targetId: input.ref,
      stage: "reports",
      verdict: "restore",
      reasons: [],
      now: ctx.now,
    });
  return { status: "withdrawn" };
}
