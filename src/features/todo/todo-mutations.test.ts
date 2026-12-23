import { type QueryClient, QueryObserver } from "@tanstack/react-query";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TodoFeedState, TodoListResult } from "~/core/schema";
import { combineWeeks, type WeekList } from "~/core/todo";
import { settingsKeys } from "~/features/notifications/settings-keys";
import { anOwnTask, aTodoFeedState, aTodoItem } from "~/fixtures";
import { createTestQueryClient } from "~/state/query/testing";
import {
  confirmDisconnect,
  connectElms,
  deleteTodoTask,
  disconnectElms,
  hideTodoCourse,
  resetTodoMutations,
  saveTodoTask,
  setTodoDone,
  undoDisconnect,
} from "./todo-mutations";
import {
  cachedFeed,
  cachedWeeks,
  type ElmsSync,
  setTodoClient,
  type TodoClient,
  todoElmsQuery,
  todoKeys,
  todoWeekQuery,
} from "./todo-queries";

// Todo's changes over the week queries (docs/V3.md §3.8): each shows at
// once wherever the item is, and a failure takes back only its own change.

const MON = "2026-09-28";
const NEXT = "2026-10-05";

const project = aTodoItem({ uid: "project", dueDate: "2026-09-29" });
const quiz = aTodoItem({ uid: "quiz", dueDate: "2026-10-01" });
const later = aTodoItem({ uid: "later", dueDate: "2026-10-06" });
const task = anOwnTask({ uid: "own-undated-00001", title: "Email Dr. Kim" });

/** A promise the test settles. */
function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (error: unknown) => void = () => {};
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function fakeClient(answer: Partial<TodoListResult> = {}) {
  const client = {
    list: vi.fn(async () => ({
      feed: aTodoFeedState(),
      items: [project, quiz, later, task],
      done: [],
      hidden: [],
      ...answer,
    })),
    done: vi.fn(async () => ({ status: "ok" as const })),
    hideCourse: vi.fn(async () => ({ status: "ok" as const })),
    saveTask: vi.fn(),
    deleteTask: vi.fn(async () => ({ status: "ok" as const })),
    disconnect: vi.fn(async () => ({ status: "disconnected" as const })),
    connect: vi.fn(),
    refresh: vi.fn(),
    importFile: vi.fn(),
  };
  setTodoClient(client as unknown as TodoClient);
  return client;
}

let queries: QueryClient;

/** This week and next, read once. */
async function twoWeeks() {
  await queries.fetchQuery(todoWeekQuery(MON));
  await queries.fetchQuery(todoWeekQuery(NEXT));
}

const list = () => combineWeeks(cachedWeeks(queries));
const week = (first: string) =>
  queries.getQueryData<WeekList>(todoKeys.week(first));

beforeEach(() => {
  queries = createTestQueryClient();
  resetTodoMutations();
});

afterEach(() => {
  setTodoClient(null);
});

describe("checking items off", () => {
  it("shows at once, and comes back off when the server says no", async () => {
    const client = fakeClient();
    await twoWeeks();
    const answer = deferred<{ status: "ok" }>();
    client.done.mockReturnValueOnce(answer.promise);
    const saving = setTodoDone(queries, "project", true);
    expect(list().done.has("project")).toBe(true);
    answer.reject(new Error("offline"));
    expect(await saving).toBe(false);
    expect(list().done.has("project")).toBe(false);
  });

  it("takes back only its own check: one saved meanwhile stays", async () => {
    const client = fakeClient();
    await twoWeeks();
    const first = deferred<{ status: "ok" }>();
    client.done.mockReturnValueOnce(first.promise);
    const failing = setTodoDone(queries, "project", true);
    const saved = setTodoDone(queries, "quiz", true);
    expect(await saved).toBe(true);
    first.reject(new Error("offline"));
    expect(await failing).toBe(false);
    expect([...list().done]).toEqual(["quiz"]);
  });

  it("marks an undated task in every week, which each list it", async () => {
    fakeClient();
    await twoWeeks();
    await setTodoDone(queries, task.uid, true);
    expect(week(MON)?.done).toContain(task.uid);
    expect(week(NEXT)?.done).toContain(task.uid);
  });

  it("asks for the weeks on screen again once the last change settles", async () => {
    const client = fakeClient();
    await twoWeeks();
    const asked = client.list.mock.calls.length;
    // Something on screen reads this week.
    const unwatch = new QueryObserver(queries, todoWeekQuery(MON)).subscribe(
      () => {},
    );
    await Promise.all([
      setTodoDone(queries, "project", true),
      setTodoDone(queries, "quiz", true),
    ]);
    await vi.waitFor(() =>
      expect(client.list.mock.calls.length).toBeGreaterThan(asked),
    );
    unwatch();
  });

  it("asks for them once when two changes settle in the same tick", async () => {
    const client = fakeClient();
    await twoWeeks();
    const asked = client.list.mock.calls.length;
    const unwatch = new QueryObserver(queries, todoWeekQuery(MON)).subscribe(
      () => {},
    );
    const answer = deferred<{ status: "ok" }>();
    client.done.mockReturnValue(answer.promise);
    const both = Promise.all([
      setTodoDone(queries, "project", true),
      setTodoDone(queries, "quiz", true),
    ]);
    answer.resolve({ status: "ok" });
    expect(await both).toEqual([true, true]);
    await vi.waitFor(() =>
      expect(client.list).toHaveBeenCalledTimes(asked + 1),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(client.list).toHaveBeenCalledTimes(asked + 1);
    unwatch();
  });
});

describe("a read that answers while a change is on its way", () => {
  /** The server's answer from before any change, as a sync or a refocus reads it. */
  const readAgain = () =>
    queries.invalidateQueries({ queryKey: todoKeys.weeks, refetchType: "all" });

  it("keeps the check, and still takes it back if it fails", async () => {
    const client = fakeClient();
    await twoWeeks();
    const answer = deferred<{ status: "ok" }>();
    client.done.mockReturnValueOnce(answer.promise);
    const saving = setTodoDone(queries, "project", true);
    await readAgain();
    expect(list().done.has("project")).toBe(true);
    answer.reject(new Error("offline"));
    expect(await saving).toBe(false);
    expect(list().done.has("project")).toBe(false);
  });

  it("keeps a hidden course, and a task added, moved or deleted", async () => {
    const moved = anOwnTask({ uid: "own-dated-000001", dueDate: MON });
    const client = fakeClient({
      items: [project, moved, task],
      done: [moved.uid],
    });
    await twoWeeks();
    const never = deferred<never>().promise;
    client.hideCourse.mockReturnValueOnce(never);
    client.saveTask.mockReturnValue(never);
    client.deleteTask.mockReturnValueOnce(never);
    const fields = { courseCode: null, dueTime: null };
    void hideTodoCourse(queries, "CMSC216", true);
    void deleteTodoTask(queries, task.uid);
    void saveTodoTask(queries, "own-new-00000001", {
      ...fields,
      title: "Read ch. 4",
      dueDate: null,
    });
    void saveTodoTask(queries, moved.uid, {
      ...fields,
      title: "Lab report",
      dueDate: "2026-10-07",
    });
    await readAgain();
    expect([...list().hidden]).toEqual(["CMSC216"]);
    expect(week(MON)?.items.map((i) => i.uid)).toEqual([
      "project",
      "own-new-00000001",
    ]);
    expect(
      week(NEXT)
        ?.items.map((i) => i.title)
        .sort(),
    ).toEqual(["Lab report", "Read ch. 4"]);
    expect(week(NEXT)?.done).toEqual([moved.uid]);
  });

  it("keeps a check saved while a week was loading for the first time", async () => {
    const client = fakeClient();
    await queries.fetchQuery(todoWeekQuery(MON));
    const old = await client.list();
    const loading = deferred<typeof old>();
    client.list.mockReturnValueOnce(loading.promise);
    // Next week, asked for before the check; its answer is from before it too.
    const next = queries.fetchQuery(todoWeekQuery(NEXT));
    expect(await setTodoDone(queries, task.uid, true)).toBe(true);
    loading.resolve(old);
    await next;
    expect(week(NEXT)?.done).toEqual([task.uid]);
  });
});

describe("hiding a course", () => {
  it("hides it in every week at once, and shows it again on a failure", async () => {
    const client = fakeClient();
    await twoWeeks();
    client.hideCourse.mockRejectedValueOnce(new Error("offline"));
    const hiding = hideTodoCourse(queries, "CMSC216", true);
    expect(week(MON)?.hidden).toEqual(["CMSC216"]);
    expect(week(NEXT)?.hidden).toEqual(["CMSC216"]);
    expect(await hiding).toBe(false);
    expect(list().hidden.size).toBe(0);
  });
});

describe("your own tasks", () => {
  it("moves a task to its new week at once, and back when it didn't save", async () => {
    const client = fakeClient({
      items: [project, anOwnTask({ uid: "own-dated-000001", dueDate: MON })],
      done: ["own-dated-000001"],
    });
    await twoWeeks();
    const answer = deferred<unknown>();
    client.saveTask.mockReturnValueOnce(answer.promise);
    const saving = saveTodoTask(queries, "own-dated-000001", {
      title: "Lab report",
      courseCode: null,
      dueDate: "2026-10-07",
      dueTime: null,
    });
    expect(week(MON)?.items.map((i) => i.uid)).toEqual(["project"]);
    expect(week(NEXT)?.items.map((i) => i.title)).toEqual(["Lab report"]);
    // The done mark goes with it.
    expect(week(NEXT)?.done).toEqual(["own-dated-000001"]);
    answer.resolve({ status: "out-of-range" });
    expect(await saving).toBe("out-of-range");
    expect(week(NEXT)?.items).toEqual([]);
    expect(week(MON)?.items.map((i) => i.uid)).toEqual([
      "project",
      "own-dated-000001",
    ]);
    expect(week(MON)?.done).toEqual(["own-dated-000001"]);
  });

  it("puts the server's copy in place once saved", async () => {
    const client = fakeClient({ items: [] });
    await twoWeeks();
    const saved = anOwnTask({ uid: "own-new-00000001", title: "Read ch. 4" });
    client.saveTask.mockResolvedValueOnce({ status: "saved", item: saved });
    expect(
      await saveTodoTask(queries, saved.uid, {
        title: " Read ch. 4 ",
        courseCode: null,
        dueDate: null,
        dueTime: null,
      }),
    ).toBe("saved");
    expect(week(MON)?.items).toEqual([saved]);
    expect(week(NEXT)?.items).toEqual([saved]);
  });

  it("deletes a task with its mark at once, and puts both back on a failure", async () => {
    const client = fakeClient({ done: [task.uid] });
    await twoWeeks();
    client.deleteTask.mockRejectedValueOnce(new Error("offline"));
    const deleting = deleteTodoTask(queries, task.uid);
    expect(list().items.some((i) => i.uid === task.uid)).toBe(false);
    expect(await deleting).toBe(false);
    expect(week(MON)?.items).toContainEqual(task);
    expect(week(NEXT)?.done).toEqual([task.uid]);
  });
});

describe("ELMS", () => {
  it("is what the newest answer said", async () => {
    fakeClient({ feed: aTodoFeedState({ status: "broken" }) });
    await twoWeeks();
    expect(cachedFeed(queries)?.status).toBe("broken");
  });

  it("asks for the notification settings again: the first connect turns the reminder on", async () => {
    const client = fakeClient();
    await twoWeeks();
    queries.setQueryData(settingsKeys.settings, "the reminder off");
    const stale = () => queries.getQueryState(settingsKeys.settings);
    client.connect.mockResolvedValueOnce({ status: "not-a-feed" });
    await connectElms(queries, "https://elms.umd.edu/feeds/calendars/x.ics");
    expect(stale()?.isInvalidated).toBe(false);
    client.connect.mockResolvedValueOnce({
      status: "connected",
      feed: aTodoFeedState(),
    });
    await connectElms(queries, "https://elms.umd.edu/feeds/calendars/x.ics");
    expect(stale()?.isInvalidated).toBe(true);
  });

  it("disconnects once Undo's time is up, and takes ELMS's items off every week", async () => {
    const client = fakeClient();
    await twoWeeks();
    disconnectElms(queries);
    expect(client.disconnect).not.toHaveBeenCalled();
    confirmDisconnect();
    await vi.waitFor(() =>
      expect(queries.getQueryData<ElmsSync>(todoKeys.elms)?.feed).toBeNull(),
    );
    expect(client.disconnect).toHaveBeenCalledTimes(1);
    expect(list().items).toEqual([task]);
  });

  it("says once the disconnect is answered, which signing out waits for", async () => {
    const client = fakeClient();
    await twoWeeks();
    disconnectElms(queries);
    await confirmDisconnect();
    expect(client.disconnect).toHaveBeenCalledTimes(1);
    expect(queries.getQueryData<ElmsSync>(todoKeys.elms)?.feed).toBeNull();
  });

  it("says so when the server refuses the disconnect", async () => {
    const client = fakeClient();
    await twoWeeks();
    client.disconnect.mockRejectedValueOnce(new Error("refused"));
    disconnectElms(queries);
    await confirmDisconnect();
    expect(cachedFeed(queries)).not.toBeNull();
    expect(toast.getToasts().at(-1)).toMatchObject({
      title: "Couldn't disconnect ELMS",
    });
  });

  it("sends a waiting disconnect as the tab closes, from any page", async () => {
    const client = fakeClient();
    await twoWeeks();
    disconnectElms(queries);
    window.dispatchEvent(new Event("pagehide"));
    await vi.waitFor(() => expect(client.disconnect).toHaveBeenCalledTimes(1));
  });

  it("stays disconnected when ELMS's sync answers after it", async () => {
    const client = fakeClient();
    await twoWeeks();
    // Asked before the disconnect, and answered after: it still had a feed.
    const answer = deferred<{ status: "fetched"; feed: TodoFeedState }>();
    client.refresh.mockReturnValueOnce(answer.promise);
    const syncing = queries
      .fetchQuery({ ...todoElmsQuery(), staleTime: 0 })
      .catch(() => undefined);
    disconnectElms(queries);
    confirmDisconnect();
    await vi.waitFor(() => expect(queries.isMutating()).toBe(0));
    answer.resolve({ status: "fetched", feed: aTodoFeedState() });
    await syncing;
    expect(cachedFeed(queries)).toBeNull();
  });

  it("forgets a week that was loading for the first time as it disconnected", async () => {
    const client = fakeClient();
    await queries.fetchQuery(todoWeekQuery(MON));
    const old = await client.list();
    const loading = deferred<typeof old>();
    client.list.mockReturnValueOnce(loading.promise);
    // Next week, read by the server before the disconnect reached it.
    const next = queries.prefetchQuery(todoWeekQuery(NEXT));
    disconnectElms(queries);
    confirmDisconnect();
    await vi.waitFor(() => expect(queries.isMutating()).toBe(0));
    loading.resolve(old);
    await next;
    expect(list().items).toEqual([task]);
  });

  it("connects a new link only after a disconnect already on its way, and stays connected", async () => {
    const client = fakeClient();
    await twoWeeks();
    const sent = deferred<{ status: "disconnected" }>();
    client.disconnect.mockReturnValueOnce(sent.promise);
    // Asked before the disconnect, answered while there was no feed.
    const answer = deferred<{ status: "failed"; feed: null }>();
    client.refresh.mockReturnValueOnce(answer.promise);
    const syncing = queries
      .fetchQuery({ ...todoElmsQuery(), staleTime: 0 })
      .catch(() => undefined);
    client.connect.mockResolvedValueOnce({
      status: "connected",
      feed: aTodoFeedState(),
      items: [],
    });
    disconnectElms(queries);
    // Undo's time is up, and the server's slow to answer.
    confirmDisconnect();
    const connecting = connectElms(queries, "https://elms.umd.edu/x");
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(client.connect).not.toHaveBeenCalled();
    sent.resolve({ status: "disconnected" });
    expect(await connecting).toEqual({ status: "connected" });
    answer.resolve({ status: "failed", feed: null });
    await syncing;
    expect(cachedFeed(queries)).not.toBeNull();
  });

  it("sends nothing on Undo", async () => {
    const client = fakeClient();
    await twoWeeks();
    disconnectElms(queries);
    undoDisconnect();
    await vi.waitFor(() => expect(queries.isMutating()).toBe(0));
    expect(client.disconnect).not.toHaveBeenCalled();
    expect(cachedFeed(queries)).not.toBeNull();
  });

  it("sends a waiting disconnect before connecting a new link", async () => {
    const client = fakeClient();
    client.connect.mockResolvedValueOnce({
      status: "connected",
      feed: aTodoFeedState(),
      items: [],
    });
    await twoWeeks();
    disconnectElms(queries);
    expect(await connectElms(queries, "https://elms.umd.edu/x")).toEqual({
      status: "connected",
    });
    expect(client.disconnect).toHaveBeenCalledTimes(1);
    expect(client.disconnect.mock.invocationCallOrder[0] ?? 0).toBeLessThan(
      client.connect.mock.invocationCallOrder[0] ?? 0,
    );
    expect(cachedFeed(queries)).not.toBeNull();
    confirmDisconnect();
    expect(client.disconnect).toHaveBeenCalledTimes(1);
  });
});
