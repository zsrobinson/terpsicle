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
 * The daily housekeeping job (V2.md §13, `7 13 * * *`). Today: purges
 * accounts whose week of grace after "Delete account" has ended (everything
 * of theirs: chat messages in each course's object, then every D1 row; src/server/auth/purge.ts lists each table), expired
 * sessions, deleted plans' tombstones 30 days on (V2.md §5.2), and
 * reviews' words: rejected ones cleared and deleted rows removed 30 days on
 * (V2.md §7.3), and Todo items due over 30 days ago with their stale done
 * marks (V3.md §3.4), notification deliveries after 90 days, and feedback
 * past its retention (docs/FEEDBACK.md): undo tokens after 10 minutes,
 * screenshots after 180 days or 30 after closing, items after a year or
 * once the owner's delete can't be undone. A purged author's reviews stay
 * up without one. Seat watches end once their term is no longer active
 * (V2.md §6.5). It sends the chat digest (V2.md §6.6) and prunes chat
 * mentions and replies after 30 days. It groups open feedback again with
 * Workers AI (src/server/feedback/group.ts). Until `avatars/` is empty, it
 * deletes the profile pictures kept before they were dropped
 * (src/server/auth/legacy-pictures.ts). It moves account keys still in D1
 * into R2 USER_KEYS, and after a USER_DATA_KEY rotation wraps them again
 * under the new key (src/server/security/user-keys.ts), it deletes
 * synced bodies and own tasks' titles still in plain text, and it seals
 * push devices and seat watches saved before 0027.
 */
export const runDailyJob: Job = async (context) => {
  await runJob("daily", context, async () => {
    const { env, now } = context;
    // An account that fails partway is reported and resumed tomorrow.
    const purged = await purgeDueAccounts(env, now);
    const sessionsExpired = await deleteExpiredSessions(env.DB, now);
    // Connected apps unused past their refresh token's idle lifetime: KV
    // has already let their grants lapse.
    const idleAgentGrants = await sweepIdleGrants(env.DB, now);
    const tombstonesPruned = await pruneTombstones(env.DB, now);
    const reviews = await pruneReviews(env.DB, now);
    const todo = await pruneTodo(env.DB, now);
    // A digest that fails is reported; the rest of the job still runs, and
    // tomorrow's digest picks up what wasn't sent.
    const digestErrors: string[] = [];
    const digest = await sendChatDigests(env, { now }).catch(
      (error: unknown) => {
        digestErrors.push(
          `chat digest: ${error instanceof Error ? error.name : "error"}`,
        );
        return { emailed: 0, notifications: 0 };
      },
    );
    const chatNotificationsPruned = await pruneChatNotifications(env.DB, now);
    const deliveriesPruned = await pruneDeliveries(env.DB, now);
    const watches = await endPastTermWatches(env);
    const feedback = await pruneFeedback(env.DB, env.USER_CONTENT, now);
    const legacyPicturesDeleted = await sweepLegacyPictures(env.USER_CONTENT);
    // Account keys still in D1 move to R2; after a USER_DATA_KEY rotation,
    // they're wrapped again under the new one. A failure is reported by its
    // error's name only, and the rest goes on.
    const keyErrors: string[] = [];
    const keyError = (error: unknown) => {
      keyErrors.push(
        `account keys: ${error instanceof Error ? error.name : "error"}`,
      );
    };
    const legacyKeys = await moveLegacyAccountKeys(env).catch(
      (error: unknown) => {
        keyError(error);
        return { moved: 0, left: 0 };
      },
    );
    const rewrap = await rewrapAccountKeys(env).catch((error: unknown) => {
      keyError(error);
      return { moved: 0, left: 0, stuck: 0 };
    });
    // Push devices and seat watches saved before 0027, and inbox rows
    // written before their words were sealed, sealed with their account's
    // key; until then they're read as they are.
    const data = userDataForJob(env);
    const legacyPush = await sealLegacySubscriptions(data).catch(
      (error: unknown) => {
        keyError(error);
        return { sealed: 0, left: 0 };
      },
    );
    const legacyWatches = await sealLegacyWatches(data).catch(
      (error: unknown) => {
        keyError(error);
        return { sealed: 0, left: 0 };
      },
    );
    const legacyInbox = await sealLegacyInbox(data).catch((error: unknown) => {
      keyError(error);
      return { sealed: 0, left: 0 };
    });
    // ELMS deadlines and imported items from before 0028, sealed with
    // their account's key (a feed's next refresh seals its own first).
    const legacyItems = await sealLegacyItems(data).catch((error: unknown) => {
      keyError(error);
      return { sealed: 0, left: 0 };
    });
    // Own tasks' courses and times from before they were sealed.
    const legacyTasks = await sealLegacyTaskFields(data).catch(
      (error: unknown) => {
        keyError(error);
        return { sealed: 0, left: 0 };
      },
    );
    // Anything saved in plain text by the build before sealing (between
    // 0025_sync_encryption and its deploy) that no read has deleted yet.
    const unsealedBodiesDeleted = await sweepUnsealedBodies(env.DB);
    const unsealedTasksDeleted = await sweepUnsealedTasks(env.DB);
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
      errors: [...purged.errors, ...digestErrors, ...keyErrors],
    };
  });
};
