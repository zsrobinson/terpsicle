import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildDataExport } from "~/core/data-export";
import { anAccountData, aSyncedTables } from "~/fixtures";
import { applyImport } from "./actions";

// Adding a data file's own tasks to the account (docs/DATA.md §5.6). What
// adding does to plans and settings is ~/core/data-export's, tested there.

const api = vi.hoisted(() => ({
  account: vi.fn(),
  saveTask: vi.fn(),
  done: vi.fn(),
}));
vi.mock("~/server/fns/data-export", () => ({
  dataExportApi: { account: api.account },
}));
vi.mock("~/server/fns/todo", () => ({
  todoApi: { saveTask: api.saveTask, done: api.done },
}));

const WHO = { signedIn: true, todo: true };
/** Two tasks; the second, "Problem set 3", is done. */
const file = buildDataExport({
  from: "account",
  tables: aSyncedTables(),
  account: anAccountData(),
  now: "2026-10-05T14:00:00.000Z",
});
const DONE_UID = "own-problem-set-0002";

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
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
