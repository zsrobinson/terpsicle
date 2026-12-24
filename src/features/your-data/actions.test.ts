import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildDataExport } from "~/core/data-export";
import { useAccount } from "~/features/auth/account-store";
import { prefsDb } from "~/features/prefs/save";
import { aMeUser, anAccountData, aSyncedTables } from "~/fixtures";
import {
  applyImport,
  downloadData,
  prepareImport,
  undoApplied,
  undoTasks,
} from "./actions";

// Adding a data file's own tasks to the account (docs/DATA.md §5.6). What
// adding does to plans and settings is ~/core/data-export's, tested there.

const api = vi.hoisted(() => ({
  account: vi.fn(),
  saveTask: vi.fn(),
  done: vi.fn(),
  deleteTask: vi.fn(),
}));
const sync = vi.hoisted(() => ({
  /** The page's engine; null before it has loaded. */
  engine: null as { catchUp: () => Promise<boolean> } | null,
  catchUp: vi.fn(),
  syncPrefs: vi.fn(),
}));
vi.mock("~/features/sync/running", () => ({
  syncHost: () => null,
  runningEngine: () =>
    sync.engine && {
      ...sync.engine,
      // Never says how it went, as the real one.
      sync: async () => {},
      noteEditedDocs() {},
    },
}));
vi.mock("~/features/prefs/account-sync", () => ({ syncPrefs: sync.syncPrefs }));
vi.mock("~/server/fns/data-export", () => ({
  dataExportApi: { account: api.account },
}));
vi.mock("~/server/fns/todo", () => ({
  todoApi: {
    saveTask: api.saveTask,
    done: api.done,
    deleteTask: api.deleteTask,
  },
}));

const USER = aMeUser();
const WHO = { signedIn: true, todo: true };
/** Two tasks; the second, "Problem set 3", is done. */
const file = buildDataExport({
  from: "account",
  tables: aSyncedTables(),
  account: anAccountData(),
  now: "2026-10-05T14:00:00.000Z",
});
const DONE_UID = "own-problem-set-0002";

beforeEach(async () => {
  for (const fn of Object.values(api)) fn.mockReset();
  sync.catchUp.mockReset().mockResolvedValue(true);
  sync.syncPrefs.mockReset();
  sync.engine = { catchUp: sync.catchUp };
  await prefsDb().plans.clear();
  await prefsDb().fourYear.clear();
  api.account.mockResolvedValue(
    anAccountData({ todo: { tasks: [], hiddenCourses: [] } }),
  );
  api.saveTask.mockResolvedValue({ status: "saved" });
  api.done.mockResolvedValue({ status: "ok" });
});

describe("adding a file's tasks", () => {
  it("tries a done mark again when it doesn't go through", async () => {
    api.done.mockRejectedValueOnce(new Error("offline"));
    const applied = await applyImport(file, WHO);
    expect(api.done.mock.calls).toEqual([
      [{ uid: DONE_UID, done: true }],
      [{ uid: DONE_UID, done: true }],
    ]);
    expect(applied).toMatchObject({
      tasksLeftOut: 0,
      tasksStopped: false,
      notMarkedDone: null,
    });
  });

  it("names the task whose mark still failed, and keeps it for Undo", async () => {
    api.done.mockRejectedValue(new Error("offline"));
    const applied = await applyImport(file, WHO);
    expect(applied.notMarkedDone).toBe("Problem set 3");
    expect(applied.taskUids).toContain(DONE_UID);
    expect(applied.tasksLeftOut).toBe(0);
  });

  it("keeps a task whose answer was lost for Undo, since it may be in", async () => {
    api.saveTask
      .mockResolvedValueOnce({ status: "saved" })
      .mockRejectedValueOnce(new Error("offline"));
    const applied = await applyImport(file, WHO);
    expect(applied.tasksStopped).toBe(true);
    expect(applied.tasksLeftOut).toBe(applied.plan.tasks.length - 1);
    expect(applied.taskUids).toEqual(
      applied.plan.tasks.slice(0, 2).map((t) => t.uid),
    );
  });

  it("leaves a task that's here as it is, done or not", async () => {
    const here = anAccountData();
    api.account.mockResolvedValue({
      ...here,
      todo: {
        tasks: here.todo?.tasks.map((t) => ({ ...t, done: false })) ?? [],
        hiddenCourses: [],
      },
    });
    const applied = await applyImport(file, WHO);
    expect(api.saveTask).not.toHaveBeenCalled();
    expect(api.done).not.toHaveBeenCalled();
    expect(applied.notMarkedDone).toBeNull();
  });
});

describe("bringing this browser level with the account first", () => {
  const dataFile = new File([JSON.stringify(file)], "data.json");
  const saved = vi.fn();
  beforeEach(() => {
    saved.mockReset();
    URL.createObjectURL = () => {
      saved();
      return "blob:data";
    };
    URL.revokeObjectURL = () => {};
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockReturnValue();
  });

  it("downloads nothing when the account's schedules couldn't be read", async () => {
    sync.catchUp.mockResolvedValue(false);
    await expect(downloadData(WHO)).rejects.toThrow();
    expect(saved).not.toHaveBeenCalled();
  });

  it("previews and adds nothing then either: what's on the account would count as new", async () => {
    sync.catchUp.mockResolvedValue(false);
    await expect(prepareImport(dataFile, WHO)).rejects.toThrow();
    // Another device may have added the same file since the preview.
    await expect(applyImport(file, WHO)).rejects.toThrow();
    expect(await prefsDb().plans.count()).toBe(0);
  });

  it("starts sync itself when it's pressed before the page has", async () => {
    sync.engine = null;
    useAccount.setState({ user: USER });
    sync.syncPrefs.mockImplementation(() => {
      sync.engine = { catchUp: sync.catchUp };
    });
    await downloadData(WHO);
    expect(sync.syncPrefs).toHaveBeenCalledWith(USER.id);
    expect(sync.catchUp).toHaveBeenCalled();
    expect(saved).toHaveBeenCalled();
  });

  it("asks nothing of the account signed out", async () => {
    sync.engine = null;
    await downloadData({ signedIn: false, todo: false });
    expect(saved).toHaveBeenCalled();
    expect(api.account).not.toHaveBeenCalled();
  });
});

describe("Undo", () => {
  it("takes the schedules out, and hands back the tasks it couldn't", async () => {
    const applied = await applyImport(file, WHO);
    expect(await prefsDb().plans.count()).toBeGreaterThan(0);
    const [first, ...rest] = applied.taskUids;
    api.deleteTask
      .mockResolvedValueOnce({ status: "ok" })
      .mockRejectedValueOnce(new Error("offline"));
    expect(rest.length).toBeGreaterThan(0);
    expect(await undoApplied(applied)).toEqual(rest);
    expect(await prefsDb().plans.count()).toBe(0);
    expect(api.deleteTask.mock.calls[0]).toEqual([{ uid: first }]);

    // Again, for those alone.
    api.deleteTask.mockReset().mockResolvedValue({ status: "ok" });
    expect(await undoTasks(rest)).toEqual([]);
    expect(api.deleteTask.mock.calls).toEqual(rest.map((uid) => [{ uid }]));
  });
});
