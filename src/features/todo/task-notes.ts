import type { IsoDate } from "~/core/schema";
import { formatTime } from "~/core/time";
import { dayLabel } from "~/core/todo";
import { dismissToast, noteToast, toastIsUp } from "~/ui/toast";

/** One toast for tasks: a new change's Undo replaces the last one's. */
export const TASK_TOAST_ID = "todo-task";

/** Deletes have their own, so a move or an edit never takes their Undo. */
export const DELETE_TOAST_ID = "todo-delete";

/** A delete that didn't go through, beside the Undo for any that did. */
const DELETE_FAILED_TOAST_ID = "todo-delete-failed";

/** Deletes that didn't go through, by task, while the note that says so is up. */
const undeleted = new Map<string, () => void>();

function showUndeleted(): void {
  const again = [...undeleted.values()];
  noteToast(
    again.length === 1
      ? "That didn't delete"
      : `${again.length} tasks didn't delete`,
    {
      id: DELETE_FAILED_TOAST_ID,
      description: "Check your connection and try again.",
      retry: () => {
        undeleted.clear();
        for (const each of again) each();
      },
    },
  );
}

/** Says a task didn't delete; "Try again" is for every one the note is about. */
export function deleteFailedNote(uid: string, retry: () => void): void {
  if (!toastIsUp(DELETE_FAILED_TOAST_ID)) undeleted.clear();
  undeleted.set(uid, retry);
  showUndeleted();
}

/** A task is being deleted again from its own menu: the note isn't about it now. */
export function deletingAgain(uid: string): void {
  if (!undeleted.delete(uid) || !toastIsUp(DELETE_FAILED_TOAST_ID)) return;
  if (undeleted.size > 0) showUndeleted();
  else dismissToast(DELETE_FAILED_TOAST_ID);
}

/** A new task's uid: the app makes it, so Undo can put a deleted task back as itself. */
export function newTaskUid(): string {
  return `own-${crypto.randomUUID()}`;
}

/** Why a save didn't go through, said once, in a note. */
export function saveFailedNote(
  status: "too-many" | "out-of-range" | "signed-out" | "failed",
  retry: () => void,
  signIn: () => void,
): void {
  if (status === "too-many")
    noteToast("You have 500 tasks, the most Todo keeps", {
      id: TASK_TOAST_ID,
      description: "Delete some you've finished, then add this one.",
    });
  else if (status === "out-of-range")
    noteToast("Todo keeps dates from a month back to a year ahead", {
      id: TASK_TOAST_ID,
      description: "Pick a date in that range, or leave it empty.",
    });
  else if (status === "signed-out")
    noteToast("You're signed out, so that task didn't save", {
      id: TASK_TOAST_ID,
      description: "What you typed will be here when you're back.",
      action: { label: "Sign in", onClick: signIn },
    });
  else
    noteToast("That task didn't save", {
      id: TASK_TOAST_ID,
      description: "Check your connection and try again.",
      retry,
    });
}

/** "Added for Friday, Dec 11 at 5pm": where a task went that isn't on screen. */
export function wentToWords(
  did: "Added for" | "Moved to",
  date: IsoDate,
  minutes: number | null,
  today: IsoDate,
  eastern = false,
): string {
  const day = dayLabel(date, today);
  const time =
    minutes === null ? "" : ` at ${formatTime(minutes)}${eastern ? " ET" : ""}`;
  return `${did} ${/^(Today|Tomorrow|Yesterday)$/.test(day) ? day.toLowerCase() : day}${time}`;
}
