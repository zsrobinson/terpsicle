import { endPastTermWatches } from "~/server/alerts/service";
import { sealLegacyWatches } from "~/server/alerts/store";
import { sweepIdleGrants } from "~/server/auth/agent-grants";
import { sweepLegacyPictures } from "~/server/auth/legacy-pictures";
import { deleteExpiredSessions, purgeDueAccounts } from "~/server/auth/purge";
import { groupOpenFeedback } from "~/server/feedback/group";
import { pruneFeedback } from "~/server/feedback/store";
import {
  pruneChatNotifications,
  sendChatDigests,
} from "~/server/notifications/digest";
import { sealLegacyInbox } from "~/server/notifications/inbox";
import { pruneDeliveries } from "~/server/notifications/store";
import { sealLegacySubscriptions } from "~/server/push/store";
import { pruneReviews } from "~/server/reviews/store";
import {
  moveLegacyAccountKeys,
  rewrapAccountKeys,
  userDataForJob,
} from "~/server/security/user-keys";
import { pruneTombstones, sweepUnsealedBodies } from "~/server/sync/store";
import {
  pruneTodo,
  sealLegacyItems,
  sealLegacyTaskFields,
  sweepUnsealedTasks,
} from "~/server/todo/store";
import { type Job, runJob } from "./job";

/**
 * The daily housekeeping job (V2.md §13, `7 13 * * *`):
 *
 * - Accounts whose week of grace after "Delete account" has ended: everything
 *   of theirs goes (src/server/auth/purge.ts lists each table). A purged
 *   author's reviews stay up without one.
 * - Past their time: expired sessions; deleted plans' tombstones, rejected
 *   reviews' words and deleted reviews' rows, 30 days on (V2.md §5.2, §7.3);
 *   Todo items due over 30 days ago with their done marks (V3.md §3.4); chat
 *   mentions and replies after 30 days; notification deliveries after 90;
 *   feedback by its retention (docs/FEEDBACK.md).
 * - Seat watches end once their term is no longer active (V2.md §6.5).
 * - The chat digest goes out (V2.md §6.6), and open feedback is grouped again
 *   with Workers AI (src/server/feedback/group.ts).
 * - Keys: after a USER_DATA_KEY rotation, account keys are wrapped again under
 *   the new one, and keys still in D1 move into R2 USER_KEYS
 *   (src/server/security/user-keys.ts).
 * - Until nothing old is left: profile pictures in `avatars/`
 *   (src/server/auth/legacy-pictures.ts), synced bodies and own tasks' titles
 *   still in plain text, and push devices and seat watches saved unsealed.
 */
export const runDailyJob: Job = async (context) => {
  await runJob("daily", context, async () => {
    const { env, now } = context;
    const errors: string[] = [];
    /**
     * One step. A failure is reported by its error's name only, and the
     * steps after it still run; tomorrow's job tries it again.
     */
    const step = async <T>(
      name: string,
      run: () => Promise<T>,
      failed: T,
    ): Promise<T> => {
      try {
        return await run();
      } catch (error) {
        errors.push(
          `${name}: ${error instanceof Error ? error.name : "error"}`,
        );
        return failed;
      }
    };
    // An account that fails partway is reported and resumed tomorrow.
    const purged = await step(
      "account purge",
      () => purgeDueAccounts(env, now),
      { accounts: 0, chatCourses: 0, chatMessages: 0, errors: [] },
    );
    const sessionsExpired = await step(
      "sessions",
      () => deleteExpiredSessions(env.DB, now),
      0,
    );
    // Connected apps unused past their refresh token's idle lifetime: KV
    // has already let their grants lapse.
    const idleAgentGrants = await step(
      "agent grants",
      () => sweepIdleGrants(env.DB, now),
      0,
    );
    const tombstonesPruned = await step(
      "tombstones",
      () => pruneTombstones(env.DB, now),
      0,
    );
    const reviews = await step("reviews", () => pruneReviews(env.DB, now), {
      blanked: 0,
      removed: 0,
    });
    const todo = await step("todo", () => pruneTodo(env.DB, now), {
      items: 0,
      tasks: 0,
      doneMarks: 0,
    });
    // Tomorrow's digest picks up what wasn't sent.
    const digest = await step(
      "chat digest",
      () => sendChatDigests(env, { now }),
      { emailed: 0, notifications: 0 },
    );
    const chatNotificationsPruned = await step(
      "chat notifications",
      () => pruneChatNotifications(env.DB, now),
      0,
    );
    const deliveriesPruned = await step(
      "deliveries",
      () => pruneDeliveries(env.DB, now),
      0,
    );
    const watches = await step("seat watches", () => endPastTermWatches(env), {
      terms: 0,
      watches: 0,
    });
    const feedback = await step(
      "feedback",
      () => pruneFeedback(env.DB, env.USER_CONTENT, now),
      { undoCleared: 0, shotsExpired: 0, removed: 0 },
    );
    const legacyPicturesDeleted = await step(
      "legacy pictures",
      () => sweepLegacyPictures(env.USER_CONTENT),
      0,
    );
    // Account keys still in D1 move to R2; after a USER_DATA_KEY rotation,
    // they're wrapped again under the new one.
    const legacyKeys = await step(
      "account keys",
      () => moveLegacyAccountKeys(env),
      { moved: 0, left: 0 },
    );
    const rewrap = await step("account keys", () => rewrapAccountKeys(env), {
      moved: 0,
      left: 0,
      stuck: 0,
    });
    // Push devices and seat watches saved before 0027, and inbox rows
    // written before their words were sealed, sealed with their account's
    // key; until then they're read as they are.
    const data = userDataForJob(env);
    const unsealed = { sealed: 0, left: 0 };
    const legacyPush = await step(
      "account keys",
      () => sealLegacySubscriptions(data),
      unsealed,
    );
    const legacyWatches = await step(
      "account keys",
      () => sealLegacyWatches(data),
      unsealed,
    );
    const legacyInbox = await step(
      "account keys",
      () => sealLegacyInbox(data),
      unsealed,
    );
    // ELMS deadlines and imported items from before 0028, sealed with
    // their account's key (a feed's next refresh seals its own first).
    const legacyItems = await step(
      "account keys",
      () => sealLegacyItems(data),
      unsealed,
    );
    // Own tasks' courses and times from before they were sealed.
    const legacyTasks = await step(
      "account keys",
      () => sealLegacyTaskFields(data),
      unsealed,
    );
    // Anything saved in plain text by the build before sealing (between
    // 0025_sync_encryption and its deploy) that no read has deleted yet.
    const unsealedBodiesDeleted = await step(
      "unsealed bodies",
      () => sweepUnsealedBodies(env.DB),
      0,
    );
    const unsealedTasksDeleted = await step(
      "unsealed tasks",
      () => sweepUnsealedTasks(env.DB),
      0,
    );
    // Grouping is a convenience: a model that doesn't answer leaves
    // yesterday's groups, and the job goes on.
    const grouping = await groupOpenFeedback(env, now).catch(() => null);
    return {
      counts: {
        accountsPurged: purged.accounts,
        chatCoursesPurged: purged.chatCourses,
        chatMessagesPurged: purged.chatMessages,
        sessionsExpired,
        idleAgentGrants,
        tombstonesPruned,
        rejectedReviewsBlanked: reviews.blanked,
        deletedReviewsRemoved: reviews.removed,
        todoItemsPruned: todo.items,
        todoTasksPruned: todo.tasks,
        todoDoneMarksPruned: todo.doneMarks,
        chatDigestsEmailed: digest.emailed,
        chatNotificationsDigested: digest.notifications,
        chatNotificationsPruned,
        deliveriesPruned,
        seatWatchesEnded: watches.watches,
        pushDevicesSealed: legacyPush.sealed,
        pushDevicesUnsealed: legacyPush.left,
        seatWatchesSealed: legacyWatches.sealed,
        seatWatchesUnsealed: legacyWatches.left,
        inboxRowsSealed: legacyInbox.sealed,
        inboxRowsUnsealed: legacyInbox.left,
        todoItemsSealed: legacyItems.sealed,
        todoItemsUnsealed: legacyItems.left,
        taskFieldsSealed: legacyTasks.sealed,
        taskFieldsUnsealed: legacyTasks.left,
        feedbackUndoCleared: feedback.undoCleared,
        feedbackShotsExpired: feedback.shotsExpired,
        feedbackRemoved: feedback.removed,
        legacyPicturesDeleted,
        accountKeysMovedToR2: legacyKeys.moved,
        accountKeysLeftInD1: legacyKeys.left,
        accountKeysRewrapped: rewrap.moved,
        accountKeysLeft: rewrap.left,
        accountKeysStuck: rewrap.stuck,
        unsealedBodiesDeleted,
        unsealedTasksDeleted,
        feedbackGroups: grouping?.groups ?? 0,
        feedbackGrouped: grouping?.grouped ?? 0,
      },
      errors: [...purged.errors, ...errors],
    };
  });
};
