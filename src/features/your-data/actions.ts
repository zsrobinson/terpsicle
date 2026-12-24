import { termLabel } from "~/core/catalog";
import {
  buildDataExport,
  DATA_FILE_WORDS,
  dataFileName,
  hasGrades,
  type ImportPlan,
  importSummary,
  planImport,
  readDataFile,
  undoImport,
} from "~/core/data-export";
import {
  DATA_EXPORT_MAX_BYTES,
  type DataExport,
} from "~/core/schema/data-export";
import type { DocKey, SyncedTables } from "~/core/sync";
import { newYorkDateOf } from "~/core/time/zones";
import { useAccount } from "~/features/auth/account-store";
import { prefsDb } from "~/features/prefs/save";
import { openChannel, type SyncMessage } from "~/features/sync/options";
import { runningEngine } from "~/features/sync/running";
import { dexieSyncStorage, markEdited } from "~/features/sync/storage";
import { dataExportApi } from "~/server/fns/data-export";
import { todoApi } from "~/server/fns/todo";
import { newLocalId, nowIso } from "~/state/ids";

// Your data on Settings (docs/DATA.md §5.6): downloading the data file, and
// adding one back. Loaded on the first click, so Settings' first load
// carries none of it. What's in the file and how adding it merges is
// ~/core/data-export; this reads and writes IndexedDB the way plan sync
// does (one transaction, docs marked for sync in it) and calls the account.

/** Who's adding or downloading: signed in (and whether Todo is on), or not. */
export interface DataWho {
  signedIn: boolean;
  todo: boolean;
}

function storage() {
  return dexieSyncStorage(prefsDb());
}

/** Hands the file to the browser as a download. */
function save(file: DataExport, name: string): void {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // After the click has handed the file off.
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/** The file saved, and whether there's a grade in it. */
export interface Downloaded {
  name: string;
  grades: boolean;
}

/**
 * Signed in, brings this browser level with the account, or throws. Without
 * that a downloaded file could lack schedules that are only on the account,
 * and adding a file would count those as new, for Undo to delete.
 */
async function catchUp(who: DataWho): Promise<void> {
  if (!who.signedIn) return;
  const { user } = useAccount.getState();
  // Settings may not have started sync yet, so start it now.
  if (!runningEngine() && user)
    (await import("~/features/prefs/account-sync")).syncPrefs(user.id);
  if (!(await runningEngine()?.catchUp()))
    throw new Error("the account's schedules couldn't be read");
}

/**
 * Downloads the data file. Signed in, sync runs first, so the file has
 * everything on the account and anything this browser hadn't saved yet;
 * where it can't, there's no file. Returns the file's name, and whether it
 * has grades.
 */
export async function downloadData(who: DataWho): Promise<Downloaded> {
  await catchUp(who);
  const [{ tables }, account] = await Promise.all([
    storage().read(),
    who.signedIn ? dataExportApi.account() : null,
  ]);
  const file = buildDataExport({
    from: who.signedIn ? "account" : "browser",
    tables,
    account,
    now: nowIso(),
  });
  const name = dataFileName(newYorkDateOf(Date.now()));
  save(file, name);
  return { name, grades: hasGrades(file) };
}

/** A file read and checked, and what adding it would do now; or why it can't be added. */
export type PreparedImport =
  | { status: "error"; message: string }
  | {
      status: "ok";
      file: DataExport;
      plan: ImportPlan;
      /** `importSummary`'s sentence. */
      summary: string;
      /** What it adds, one line each: "Plan C · Spring 2027". */
      names: string[];
    };

/** The own tasks the account has, by uid, or null when none can be added. */
async function taskUids(who: DataWho): Promise<Set<string> | null> {
  if (!who.signedIn || !who.todo) return null;
  const account = await dataExportApi.account();
  return account.todo ? new Set(account.todo.tasks.map((t) => t.uid)) : null;
}

/** Reads the file and works out what adding it would do, changing nothing. */
export async function prepareImport(
  file: File,
  who: DataWho,
): Promise<PreparedImport> {
  // The size first, so a huge file is never read.
  const read = readDataFile(
    file.size > DATA_EXPORT_MAX_BYTES ? "" : await file.text(),
    file.size,
  );
  if (read.status !== "ok")
    return {
      status: "error",
      message: DATA_FILE_WORDS[read.status](file.name),
    };
  await catchUp(who);
  const [{ tables }, uids] = await Promise.all([
    storage().read(),
    taskUids(who),
  ]);
  const plan = planImport({
    current: tables,
    file: read.file,
    taskUids: uids,
    newId: newLocalId,
    now: nowIso(),
  });
  return {
    status: "ok",
    file: read.file,
    plan,
    summary: importSummary(plan),
    names: [
      ...plan.added.plans.map((p) => `${p.name} · ${termLabel(p.termId)}`),
      ...plan.added.fourYear.map((d) => `${d.name} · four-year plan`),
      ...plan.tasks.map((t) => `${t.title} · task`),
    ],
  };
}

/** Writes new tables in one step with plan sync's flags, and tells sync and the other tabs. */
async function writeTables(
  change: (tables: SyncedTables) => { tables: SyncedTables; keys: DocKey[] },
): Promise<DocKey[]> {
  let keys: DocKey[] = [];
  await storage().update((s) => {
    const next = change(s.tables);
    keys = next.keys;
    if (keys.length === 0) return s;
    const written = { ...s, tables: next.tables };
    return s.userId === null ? written : markEdited(written, keys);
  });
  if (keys.length > 0) {
    // Pushed a second from now, if plan sync is running on this page.
    runningEngine()?.noteEditedDocs(keys);
    const channel = openChannel();
    channel?.postMessage({
      type: "changed",
      keys: [...keys],
    } satisfies SyncMessage);
    channel?.close();
  }
  return keys;
}

/** What adding a file did, for Undo. */
export interface AppliedImport {
  plan: ImportPlan;
  /** Own tasks Undo deletes: each it added, and one whose answer was lost, which may be in. */
  taskUids: string[];
  /** Tasks it couldn't add: the account's limit, a date Todo doesn't keep, or a lost connection. */
  tasksLeftOut: number;
  /** Adding tasks stopped partway (no connection, or the hour's limit). */
  tasksStopped: boolean;
  /** The title of a task that's in, but that we couldn't mark done as the file has it. */
  notMarkedDone: string | null;
}

/**
 * Adds the file, worked out again against what's here now (a tab may have
 * changed something since the preview, and so may another device, so sync
 * runs again). Plans, four-year plans and
 * settings land in IndexedDB at once; own tasks go to the account one by
 * one.
 */
export async function applyImport(
  file: DataExport,
  who: DataWho,
): Promise<AppliedImport> {
  await catchUp(who);
  const uids = await taskUids(who);
  let plan: ImportPlan | null = null;
  await writeTables((tables) => {
    plan = planImport({
      current: tables,
      file,
      taskUids: uids,
      newId: newLocalId,
      now: nowIso(),
    });
    return { tables: plan.tables, keys: plan.keys };
  });
  // The update's step always runs, so the plan is set.
  const applied = plan as ImportPlan | null;
  if (!applied) throw new Error("adding the file didn't run");
  const added: string[] = [];
  let saved = 0;
  let stopped = false;
  let notMarkedDone: string | null = null;
  for (const task of applied.tasks) {
    try {
      const result = await todoApi.saveTask({
        uid: task.uid,
        title: task.title,
        courseCode: task.courseCode,
        dueDate: task.dueDate,
        dueTime: task.dueTime,
      });
      if (result.status !== "saved") continue;
      added.push(task.uid);
      saved++;
      if (!task.done) continue;
      // Tried again now, and said if it still fails: adding the file again
      // can't fix it, since a task that's here is left alone (it may be not
      // done on purpose).
      notMarkedDone = task.title;
      const markDone = () => todoApi.done({ uid: task.uid, done: true });
      await markDone().catch(markDone);
      notMarkedDone = null;
    } catch {
      // Offline or over the hour's limit: the plans are in already, so
      // stop here and still offer Undo for what was added. Adding the file
      // again skips what's here and brings the rest.
      stopped = true;
      if (!added.includes(task.uid)) added.push(task.uid);
      break;
    }
  }
  return {
    plan: applied,
    taskUids: added,
    tasksLeftOut: applied.tasks.length - saved,
    tasksStopped: stopped,
    notMarkedDone,
  };
}

/**
 * Undo: takes out what the file added, and your settings come back. Returns
 * the tasks it couldn't take out (no connection, or the hour's limit), for
 * `undoTasks` to try again.
 */
export async function undoApplied(applied: AppliedImport): Promise<string[]> {
  await writeTables((tables) => undoImport(tables, applied.plan));
  return undoTasks(applied.taskUids);
}

/** Deletes tasks a file added; the ones left when one couldn't be. */
export async function undoTasks(uids: readonly string[]): Promise<string[]> {
  for (const [i, uid] of uids.entries()) {
    try {
      await todoApi.deleteTask({ uid });
    } catch {
      return uids.slice(i);
    }
  }
  return [];
}
