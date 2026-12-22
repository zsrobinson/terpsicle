import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { courseColors } from "~/core/color";
import { mainPlanFor } from "~/core/plans/main-plan";
import {
  type CourseCode,
  CourseCodeSchema,
  type CourseColor,
  CourseColorPrefSchema,
  CourseColorSchema,
  IsoDateTimeSchema,
  LOCAL_DB_NAME,
  LocalIdSchema,
  LocalSyncMetaSchema,
  MainPlansSchema,
  TermIdSchema,
  type TodoItem,
} from "~/core/schema";
import { itemCourse } from "~/core/todo/list";
import { useAccount } from "~/features/auth/account-store";
import {
  followAccountPrefs,
  useAccountPrefsSettled,
} from "~/features/prefs/synced-prefs";
import { SYNC_CHANGED_EVENT } from "~/features/sync/status";

// Todo colors a course's items with the scheduler's color for it (docs/V3.md
// §3.6), and files a cross-listed item under the code that's in the
// person's main plans (V2 §5.5: drafts stay in Schedule). Both live in the
// scheduler's IndexedDB. `/todo` doesn't
// load Dexie or the scheduler's stores (scripts/check-bundle.ts), so this
// reads the two tables raw, like `/`'s returning check, and never creates
// the database.

/** A term's main plan, as far as Todo reads it: enough to name it and open it. */
export type TodoMainPlan = { readonly id: string; readonly name: string };

export interface SchedulerCourses {
  /** Colors the person picked or the scheduler assigned. */
  colors: Readonly<Partial<Record<CourseCode, CourseColor>>>;
  /** Every course in each term's main plan. */
  planCourses: ReadonlySet<CourseCode>;
  /** Each term's main plan, for View schedule. */
  mainPlans: Readonly<Partial<Record<string, TodoMainPlan>>>;
  /**
   * Whose account this browser's schedules have synced with, if any: an
   * empty read is that account's answer, not a wait for one.
   */
  account: string | null;
}

export const NO_SCHEDULER_COURSES: SchedulerCourses = {
  colors: {},
  planCourses: new Set(),
  mainPlans: {},
  account: null,
};

const PlanCoursesRowSchema = z.object({
  id: LocalIdSchema,
  termId: TermIdSchema,
  name: z.string(),
  order: z.number(),
  createdAt: IsoDateTimeSchema,
  courses: z.array(z.object({ courseCode: CourseCodeSchema })),
  /** The plan's own hues, where a course doesn't wear its global one. */
  colors: z.record(CourseCodeSchema, CourseColorSchema).optional(),
});
const MainPlansRowSchema = z.object({ value: MainPlansSchema });
const SyncRowSchema = z.object({ value: LocalSyncMetaSchema });

/** One row of the settings store, as it is. */
function settingsRow(rows: readonly unknown[], key: string): unknown {
  return rows.find(
    (row) =>
      typeof row === "object" &&
      row !== null &&
      "key" in row &&
      row.key === key,
  );
}

function readAll(db: IDBDatabase, store: string): Promise<unknown[]> {
  return new Promise((resolve) => {
    if (!db.objectStoreNames.contains(store)) {
      resolve([]);
      return;
    }
    try {
      const request = db
        .transaction(store, "readonly")
        .objectStore(store)
        .getAll();
      request.onsuccess = () => resolve(request.result as unknown[]);
      request.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

/** The scheduler's course colors and plan courses, or nothing when there's no database. */
export function readSchedulerCourses(
  dbName: string = LOCAL_DB_NAME,
): Promise<SchedulerCourses> {
  return new Promise((resolve) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(dbName);
    } catch {
      resolve(NO_SCHEDULER_COURSES);
      return;
    }
    // No database yet: abort, so this doesn't create an empty one.
    request.onupgradeneeded = () => request.transaction?.abort();
    request.onerror = () => resolve(NO_SCHEDULER_COURSES);
    request.onblocked = () => resolve(NO_SCHEDULER_COURSES);
    request.onsuccess = () => {
      const db = request.result;
      void Promise.all([
        readAll(db, "courseColors"),
        readAll(db, "plans"),
        readAll(db, "settings"),
      ]).then(([colorRows, planRows, settingsRows]) => {
        db.close();
        const colors: Partial<Record<CourseCode, CourseColor>> = {};
        for (const row of colorRows) {
          const parsed = CourseColorPrefSchema.safeParse(row);
          if (parsed.success)
            colors[parsed.data.courseCode] = parsed.data.color;
        }
        const plans = planRows.flatMap((row) => {
          const parsed = PlanCoursesRowSchema.safeParse(row);
          return parsed.success ? [parsed.data] : [];
        });
        const chosen = MainPlansRowSchema.safeParse(
          settingsRow(settingsRows, "mainPlans"),
        );
        const sync = SyncRowSchema.safeParse(settingsRow(settingsRows, "sync"));
        const planCourses = new Set<CourseCode>();
        const mainPlans: Record<string, TodoMainPlan> = {};
        // Later terms last, so a course in two main plans wears the
        // later one's hue.
        for (const termId of [...new Set(plans.map((p) => p.termId))].sort()) {
          const main = mainPlanFor(
            termId,
            plans,
            chosen.success ? chosen.data.value : {},
          );
          if (!main) continue;
          mainPlans[termId] = { id: main.id, name: main.name };
          for (const c of main.courses) planCourses.add(c.courseCode);
          // A course's hue in its main plan, as Schedule paints it there.
          Object.assign(colors, main.colors);
        }
        resolve({
          colors,
          planCourses,
          mainPlans,
          account: sync.success ? sync.data.value.userId : null,
        });
      });
    };
  });
}

/** The scheduler's courses, and whether they're all it has. */
export interface SchedulerCoursesNow extends SchedulerCourses {
  /**
   * A course that isn't here has no color in Schedule. False only on a
   * browser that has none of the person's schedules and has never synced
   * with their account, until the account has answered (or
   * ACCOUNT_PREFS_WAIT_MS has passed). Offline it can't, so nothing waits.
   */
  readonly known: boolean;
}

/**
 * The scheduler's courses on this browser, following the account: read when
 * the page opens, and again when sync brings a change, when it's done its
 * first step, and when the page comes back into view.
 */
export function useSchedulerCourses(): SchedulerCoursesNow {
  const [courses, setCourses] = useState<SchedulerCoursesNow>({
    ...NO_SCHEDULER_COURSES,
    known: false,
  });
  const userId = useAccount((s) => s.user?.id ?? null);
  const settled = useAccountPrefsSettled();
  // Plan sync carries the colors, and nothing else on /todo starts it.
  useEffect(() => followAccountPrefs(), []);
  useEffect(() => {
    if (typeof indexedDB === "undefined") return;
    let newest = 0;
    const read = () => {
      newest += 1;
      const asked = newest;
      void readSchedulerCourses().then((found) => {
        // Only the newest read counts: an older one may have missed a change.
        if (asked !== newest) return;
        const some =
          found.planCourses.size > 0 || Object.keys(found.colors).length > 0;
        // Offline, the account can't answer.
        const waiting = !settled && !some && navigator.onLine;
        setCourses({ ...found, known: !waiting });
      });
    };
    read();
    const onShow = () => {
      if (document.visibilityState === "visible") read();
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener(SYNC_CHANGED_EVENT, read);
    return () => {
      newest += 1;
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener(SYNC_CHANGED_EVENT, read);
    };
  }, [settled]);
  // This browser has synced with the account before: what it has is the
  // account's answer, even when it has no schedules. Only once it's known
  // whose page this is: the row can be from another person's session here.
  const synced = userId !== null && userId === courses.account;
  return useMemo(
    () => ({ ...courses, known: courses.known || synced }),
    [courses, synced],
  );
}

/**
 * The colors Todo's dots wear: the scheduler's, else a distinct default. A
 * course is left out while its color isn't known, so its dot waits instead of
 * showing a default that's about to change.
 */
export function shownCourseColors(
  codes: Iterable<CourseCode>,
  scheduler: Pick<SchedulerCoursesNow, "colors" | "known">,
): Partial<Record<CourseCode, CourseColor>> {
  return todoCourseColors(
    scheduler.known
      ? codes
      : [...codes].filter((code) => scheduler.colors[code] !== undefined),
    scheduler.colors,
  );
}

/**
 * The courses Todo colors: every item's, hidden courses' included, filed as
 * Todo files them. Its defaults go by this list, so a page that shows Todo's
 * classes starts from it too (`todoCourseColorsWith`).
 */
export function todoColorCodes(
  items: readonly Pick<TodoItem, "courseLabel" | "courseCode">[],
  planCourses: ReadonlySet<CourseCode>,
): Set<CourseCode> {
  const codes = new Set<CourseCode>();
  for (const item of items) {
    const code = itemCourse(item, planCourses);
    if (code !== null) codes.add(code);
  }
  return codes;
}

/**
 * Todo's colors for its courses, exactly as Todo has them, and colors for
 * other courses on the page (a class today, a chat room), which never
 * change Todo's: a class wears one color on Home and in Todo.
 */
export function todoCourseColorsWith(
  todoCodes: Iterable<CourseCode>,
  others: Iterable<CourseCode>,
  stored: SchedulerCourses["colors"],
): Record<CourseCode, CourseColor> {
  const todo = todoCourseColors(todoCodes, stored);
  const rest = [...others].filter((code) => todo[code] === undefined);
  return { ...todoCourseColors(rest, stored), ...todo };
}

/** A color for every course on the list: the scheduler's, else a distinct default. */
export function todoCourseColors(
  codes: Iterable<CourseCode>,
  stored: SchedulerCourses["colors"],
): Record<CourseCode, CourseColor> {
  return courseColors(
    [...codes].sort().map((courseCode) => ({ courseCode, meetings: [] })),
    stored,
  );
}
