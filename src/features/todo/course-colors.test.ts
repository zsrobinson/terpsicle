import "fake-indexeddb/auto";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOCAL_DB_NAME } from "~/core/schema";
import { useAccount } from "~/features/auth/account-store";
import {
  resetSyncedPrefsForTests,
  settleAccountPrefs,
} from "~/features/prefs/synced-prefs";
import { SYNC_CHANGED_EVENT } from "~/features/sync/status";
import { aMeUser, aPlan, aPlanCourse } from "~/fixtures";
import { TerpsicleDb } from "~/state/db";
import {
  NO_SCHEDULER_COURSES,
  readSchedulerCourses,
  shownCourseColors,
  todoColorCodes,
  todoCourseColors,
  todoCourseColorsWith,
  useSchedulerCourses,
} from "./course-colors";

// No sync server here: a real first step fails on its own time, which counts
// as the account having answered.
vi.mock("~/features/prefs/account-sync", () => ({
  syncPrefs: () => {},
  stopPrefsSync: () => {},
}));

let dbCount = 0;

async function databaseNames(): Promise<string[]> {
  return (await indexedDB.databases()).flatMap((d) => (d.name ? [d.name] : []));
}

describe("readSchedulerCourses", () => {
  it("answers nothing without creating a database when there isn't one", async () => {
    const name = `todo-colors-${++dbCount}`;
    expect(await readSchedulerCourses(name)).toEqual(NO_SCHEDULER_COURSES);
    expect(await databaseNames()).not.toContain(name);
  });

  it("reads the scheduler's colors and plan courses, skipping bad rows", async () => {
    const name = `todo-colors-${++dbCount}`;
    const db = new TerpsicleDb(name);
    await db.courseColors.bulkPut([
      { courseCode: "CMSC216", color: "teal" },
      // A row from some future shape: skipped, never fatal.
      { courseCode: "MATH240", color: "chartreuse" } as never,
    ]);
    await db.plans.put(
      aPlan({ courses: [aPlanCourse({ courseCode: "ENEE222" })] }),
    );
    db.close();
    const read = await readSchedulerCourses(name);
    expect(read.colors).toEqual({ CMSC216: "teal" });
    expect([...read.planCourses]).toEqual(["ENEE222"]);
  });
});

describe("readSchedulerCourses and main plans", () => {
  it("reads only each term's main schedule: drafts stay in Schedule", async () => {
    const name = `todo-colors-${++dbCount}`;
    const db = new TerpsicleDb(name);
    const planA = aPlan({
      id: "plan_a_000001",
      courses: [aPlanCourse({ courseCode: "ENEE222" })],
    });
    const planB = aPlan({
      id: "plan_b_000001",
      name: "Schedule B",
      order: 1,
      courses: [aPlanCourse({ courseCode: "MATH240" })],
    });
    const fall = aPlan({
      id: "plan_fall_001",
      termId: "202608",
      name: "Fall plan",
      courses: [aPlanCourse({ courseCode: "CMSC131" })],
    });
    await db.plans.bulkPut([planA, planB, fall]);
    await db.settings.put({
      key: "mainPlans",
      value: { [planB.termId]: planB.id },
    });
    db.close();
    const read = await readSchedulerCourses(name);
    expect([...read.planCourses].sort()).toEqual(["CMSC131", "MATH240"]);
    expect(read.mainPlans).toEqual({
      [planB.termId]: { id: planB.id, name: "Schedule B" },
      "202608": { id: fall.id, name: "Fall plan" },
    });
  });
});

describe("todoCourseColors", () => {
  it("keeps the scheduler's colors and gives the rest distinct ones", () => {
    const colors = todoCourseColors(["MATH240", "CMSC216", "ENGL101"], {
      CMSC216: "pink",
    });
    expect(colors.CMSC216).toBe("pink");
    expect(new Set(Object.values(colors)).size).toBe(3);
  });
});

describe("todoCourseColorsWith", () => {
  it("gives Todo's courses exactly Todo's colors, whatever else the page shows", () => {
    // Todo has three ELMS courses, none of them in a plan; Home also shows
    // a planned class (stored) and a chat room's course (not stored).
    const todo = ["CMSC216", "ENGL101", "MATH240"];
    const stored = { CMSC131: "green" } as const;
    const inTodo = todoCourseColors(todo, stored);
    const onHome = todoCourseColorsWith(
      todo,
      ["CMSC131", "ASTR100", "MATH240"],
      stored,
    );
    for (const code of todo) expect(onHome[code]).toBe(inTodo[code]);
    expect(onHome.CMSC131).toBe("green");
    expect(onHome.ASTR100).toBeDefined();
  });
});

describe("todoColorCodes", () => {
  it("is every item's course as Todo files it, once each", () => {
    expect(
      todoColorCodes(
        [
          { courseCode: "MATH240", courseLabel: "MATH240" },
          { courseCode: "MATH240", courseLabel: "MATH240" },
          { courseCode: null, courseLabel: null },
          { courseCode: "ENGL101", courseLabel: "ENGL101" },
        ],
        new Set(),
      ),
    ).toEqual(new Set(["MATH240", "ENGL101"]));
  });
});

describe("shownCourseColors", () => {
  it("leaves out a course whose color isn't known yet, and only then", () => {
    const codes = ["CMSC216", "MATH240"];
    const colors = { CMSC216: "pink" } as const;
    expect(shownCourseColors(codes, { colors, known: false })).toEqual({
      CMSC216: "pink",
    });
    expect(
      Object.keys(shownCourseColors(codes, { colors, known: true })).sort(),
    ).toEqual(codes);
  });
});

describe("useSchedulerCourses", () => {
  beforeEach(async () => {
    resetSyncedPrefsForTests();
    await new Promise((done) => {
      indexedDB.deleteDatabase(LOCAL_DB_NAME).onsuccess = done;
    });
  });
  afterEach(() => {
    cleanup();
    useAccount.setState({ status: "loading", user: null });
  });

  async function syncBrings(color: "pink" | "green") {
    const db = new TerpsicleDb(LOCAL_DB_NAME);
    await db.courseColors.put({ courseCode: "CMSC216", color });
    db.close();
    act(() => {
      window.dispatchEvent(new Event(SYNC_CHANGED_EVENT));
    });
  }

  it("reads again when the account's colors land", async () => {
    const { result } = renderHook(() => useSchedulerCourses());
    expect(result.current.known).toBe(false);
    await syncBrings("pink");
    await waitFor(() =>
      expect(result.current).toMatchObject({
        colors: { CMSC216: "pink" },
        known: true,
      }),
    );
    await syncBrings("green");
    await waitFor(() =>
      expect(result.current.colors).toEqual({ CMSC216: "green" }),
    );
  });

  it("knows there are no colors only once the account has answered", async () => {
    const { result } = renderHook(() => useSchedulerCourses());
    // The read answers with a new object, whatever it finds.
    const before = result.current;
    await waitFor(() => expect(result.current).not.toBe(before));
    expect(result.current.known).toBe(false);
    act(() => settleAccountPrefs());
    await waitFor(() => expect(result.current.known).toBe(true));
    expect(result.current.colors).toEqual({});
  });

  async function syncedAs(userId: string) {
    const db = new TerpsicleDb(LOCAL_DB_NAME);
    await db.settings.put({ key: "sync", value: { userId, cursor: 0 } });
    db.close();
  }

  it("doesn't wait again on a browser that has synced with the account", async () => {
    // Signed in, with no schedules anywhere, and the account not heard from
    // on this page yet.
    useAccount.setState({ status: "signed-in", user: aMeUser() });
    await syncedAs(aMeUser().id);
    const { result } = renderHook(() => useSchedulerCourses());
    await waitFor(() => expect(result.current.known).toBe(true));
    expect(result.current.colors).toEqual({});
  });

  it("waits on one that synced with someone else's", async () => {
    useAccount.setState({ status: "signed-in", user: aMeUser() });
    await syncedAs("user_someone_else");
    const { result } = renderHook(() => useSchedulerCourses());
    await waitFor(() =>
      expect(result.current.account).toBe("user_someone_else"),
    );
    expect(result.current.known).toBe(false);
  });

  it("doesn't trust the row before it knows who's signed in", async () => {
    // Someone else's session ended here without removing its plans' row.
    useAccount.setState({ status: "loading", user: null });
    await syncedAs("user_someone_else");
    const { result } = renderHook(() => useSchedulerCourses());
    await waitFor(() =>
      expect(result.current.account).toBe("user_someone_else"),
    );
    expect(result.current.known).toBe(false);
    act(() => useAccount.setState({ status: "signed-in", user: aMeUser() }));
    expect(result.current.known).toBe(false);
    act(() =>
      useAccount.setState({
        user: { ...aMeUser(), id: "user_someone_else" },
      }),
    );
    expect(result.current.known).toBe(true);
  });

  it("doesn't wait offline, when the account can't answer", async () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    useAccount.setState({ status: "signed-in", user: aMeUser() });
    const { result } = renderHook(() => useSchedulerCourses());
    await waitFor(() => expect(result.current.known).toBe(true));
    online.mockRestore();
  });
});
