import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { chatTerm, type TermTags, termTags } from "~/core/catalog/term-tag";
import { type ItemCourse, planDepts, weekOf, weekReach } from "~/core/home";
import { takingClassesIn } from "~/core/plans/main-plan";
import type {
  AcademicCalendar,
  CourseCode,
  CourseColor,
  Flags,
  IsoDate,
  Minutes,
  Plan,
  TermId,
  TodoItem,
} from "~/core/schema";
import { campusMinutesOn, userClock } from "~/core/time";
import {
  courseKey,
  isHiddenItem,
  itemCourse,
  newYorkClock,
} from "~/core/todo/list";
import { DEFAULT_WEEK_START } from "~/core/todo/weeks";
import type { CampusMap } from "~/core/travel";
import { useAccount } from "~/features/auth/account-store";
import { SYNC_CHANGED_EVENT } from "~/features/sync/status";
import {
  type SchedulerCourses,
  todoColorCodes,
  todoCourseColorsWith,
  useSchedulerCourses,
} from "~/features/todo/course-colors";
import {
  type TodoPhase,
  todoKeys,
  todoWeekQuery,
} from "~/features/todo/todo-queries";
import {
  useAskElms,
  useElmsSync,
  useForgetTodoOnSignOut,
  useTodoList,
  weekPhase,
} from "~/features/todo/use-todo";
import { FLAGS_KEY } from "~/lib/boot-hints";
import type { HomeCalendars, PlanCatalog } from "./data";
import { type HomeLocal, readHomeLocal } from "./local";
import {
  homeCalendarsQuery,
  homeCampusQuery,
  planCatalogQuery,
} from "./queries";
import { readHomeSnapshot, rememberHome } from "./snapshot";

// Home's shared state: the clock, what's on the device, and the published
// files every part reads (./queries.ts). Local first: the device's plans
// show at once, the calendars and campus map fill in after.

export interface HomeClock {
  now: number;
  /**
   * The person's own date: the day the scheduler's agenda calls today too
   * (`userClock`, review r10).
   */
  today: IsoDate;
  /**
   * Where campus's clock is, in minutes after `today`'s midnight: what
   * today's class times, which are campus's, are compared with. The
   * person's own minutes had a phone in Los Angeles an hour from a class
   * that had ended (`campusMinutesOn`).
   */
  minutes: Minutes;
  /**
   * New York's date, which deadlines go by, as on /todo. By the person's
   * own, a student in Beijing on Monday morning lost Sunday night's work
   * from This week while it was still hours away.
   */
  dueToday: IsoDate;
}

/** Home's clock at `now`; `timeZone` for tests, else this device's. */
export function clockAt(now: number, timeZone?: string): HomeClock {
  const today = userClock(now, timeZone).date;
  return {
    now,
    today,
    minutes: campusMinutesOn(today, now),
    dueToday: newYorkClock(now).date,
  };
}

/** The person's clock, a minute at a time: classes drop off as they end. */
export function useHomeClock(): HomeClock {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return useMemo(() => clockAt(now), [now]);
}

/** What's on this device; null while it's read (a few milliseconds). */
export function useHomeLocal(): HomeLocal | null {
  const [local, setLocal] = useState<HomeLocal | null>(null);
  useEffect(() => {
    let live = true;
    const read = () =>
      void readHomeLocal().then((next) => {
        if (live) setLocal(next);
      });
    read();
    // Back to Home from a product, or from another app: read again.
    const onShow = () => {
      if (document.visibilityState === "visible") read();
    };
    document.addEventListener("visibilitychange", onShow);
    // The account's plans landing here, as on the first sign-in: read again,
    // so Home never says there's nothing while they're on this device.
    window.addEventListener(SYNC_CHANGED_EVENT, read);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener(SYNC_CHANGED_EVENT, read);
    };
  }, []);
  return local;
}

export interface HomeTerms {
  /** Now and Next: from the seasons at first, then the academic calendars. */
  tags: TermTags;
  calendars: readonly AcademicCalendar[];
  /** The terms Testudo lists; null until its list is read (or if it can't be). */
  listed: readonly TermId[] | null;
  /**
   * Chat's term (`chatTerm`, as Chat's list has it) once Testudo's list is
   * read; Now, else Next, from the seasons until then.
   */
  chatTerm: TermId | null;
  /** The calendars have been asked for (loaded, or failed to). */
  settled: boolean;
  /**
   * The terms are known: asked for, or remembered from the last visit
   * (Home's snapshot), which a return visit paints from at once.
   */
  known: boolean;
}

/**
 * Now and Next today, Chat's term, and the calendars they came from. Chat's
 * term reads which terms you have a class in from this device's plans
 * (`local`, the synced copy when signed in), as Chat's list does.
 */
export function useHomeTerms(
  today: IsoDate,
  local: Pick<HomeLocal, "plans" | "mainPlans"> | null,
): HomeTerms {
  // A new day keeps the day before's calendars on screen until its own load.
  const query = useQuery({
    ...homeCalendarsQuery(today),
    placeholderData: keepPreviousData,
  });
  // The last visit's answer, until this visit's own comes.
  const [remembered] = useState(() => readHomeSnapshot().terms ?? null);
  const { terms, calendars } = query.data ?? remembered ?? NO_CALENDARS;
  // Asked for today: loaded, or failed to (not the day before's, shown meanwhile).
  const settled = query.isFetched && !query.isPlaceholderData;
  const answer = settled ? query.data : undefined;
  useEffect(() => {
    if (!answer || answer.terms.length === 0) return;
    rememberHome((s) => ({
      ...s,
      terms: {
        terms: answer.terms.map(({ id, status }) => ({ id, status })),
        calendars: [...answer.calendars],
      },
    }));
  }, [answer]);
  const known = settled || remembered !== null;
  return useMemo(() => {
    const tags = termTags(today, calendars);
    return {
      tags,
      calendars,
      listed: terms.length > 0 ? terms.map((t) => t.id) : null,
      chatTerm:
        terms.length > 0
          ? chatTerm(
              today,
              terms,
              calendars,
              takingClassesIn(local?.plans ?? [], local?.mainPlans ?? {}),
            )
          : (tags.now ?? tags.next),
      settled,
      known,
    };
  }, [today, terms, calendars, settled, known, local]);
}
const NO_CALENDARS: HomeCalendars = { terms: [], calendars: [] };

/**
 * Walking distances: undefined until they load (or while they aren't
 * wanted), null when they can't. Kept once loaded.
 */
export function useHomeCampus(wanted: boolean): CampusMap | null | undefined {
  return useQuery({ ...homeCampusQuery(), enabled: wanted }).data;
}

/** Todo's list as Home reads it: Todo's own week queries. */
export interface HomeTodo {
  phase: TodoPhase;
  /** The list, less the courses you've hidden in Todo. */
  items: readonly TodoItem[];
  done: ReadonlySet<string>;
  /** An ELMS calendar is connected, or there's something on the list anyway. */
  connected: boolean;
  /** How an item files under a course, as Todo files it. */
  course: ItemCourse;
  /** The courses Todo colors, hidden ones too: its colors go by them. */
  colorCodes: ReadonlySet<CourseCode>;
  scheduler: SchedulerCourses;
  retry: () => void;
}

/**
 * The week `today` (New York's date) is in, and the one beside it at its
 * ends, asked for when `on` (signed in,
 * with Todo on): the same query as /todo's, so a check here is a check
 * there, and a week either page has read shows on the other at once.
 */
export function useHomeTodo(today: IsoDate, on: boolean): HomeTodo {
  const thisWeek = useQuery({ ...todoWeekQuery(today), enabled: on });
  // At the week's ends Home reaches into the one beside it (`weekReach`): both
  // come before the rows do, so none is added under a finger. Rows already on
  // screen stay while it's read (a page open as Saturday starts), and if it
  // can't be, or you're offline, this week still shows.
  const { from, to } = weekReach(today, DEFAULT_WEEK_START);
  const week = weekOf(today, DEFAULT_WEEK_START);
  const reaches = from < week.from || to > week.to;
  const beside = useQuery({
    ...todoWeekQuery(from < week.from ? from : to),
    enabled: on && reaches,
  });
  const [shown, setShown] = useState(false);
  const besideLoading =
    !shown &&
    reaches &&
    weekPhase(on, beside) === "loading" &&
    beside.fetchStatus !== "paused";
  const ownPhase = weekPhase(on, thisWeek);
  const phase = ownPhase === "ready" && besideLoading ? "loading" : ownPhase;
  if (shown !== (phase === "ready")) setShown(phase === "ready");
  const { items: all, done, hidden, any } = useTodoList();
  const { feed } = useElmsSync();
  useAskElms(on);
  useForgetTodoOnSignOut();
  const scheduler = useSchedulerCourses();
  const client = useQueryClient();
  const retry = useCallback(
    () =>
      void client.refetchQueries({ queryKey: todoKeys.weeks, type: "active" }),
    [client],
  );
  return useMemo(() => {
    const plan = scheduler.planCourses;
    return {
      phase,
      items: all.filter((i) => !isHiddenItem(i, hidden, plan)),
      done,
      connected: feed !== null || any,
      course: (item: TodoItem) => ({
        key: courseKey(item, plan),
        code: itemCourse(item, plan),
        label: item.courseLabel,
      }),
      colorCodes: todoColorCodes(all, plan),
      scheduler,
      retry,
    };
  }, [phase, all, done, hidden, any, feed, scheduler, retry]);
}

/**
 * One color per course across Home, Todo's way: the scheduler's color,
 * else a distinct default, so a class's tag in Today and in This week match.
 * Todo's courses wear exactly the colors they have in Todo (`todoCodes`,
 * empty until Todo's list is in); the page's others can't change them.
 */
export function useHomeColors(
  codes: readonly CourseCode[],
  todoCodes: ReadonlySet<CourseCode>,
  scheduler: SchedulerCourses,
): Readonly<Record<CourseCode, CourseColor>> {
  const key = [...new Set(codes)].sort().join(",");
  const todoKey = [...todoCodes].sort().join(",");
  // The codes (the keys) decide the colors, not the arrays: new ones each render.
  return useMemo(
    () =>
      todoCourseColorsWith(
        todoKey ? todoKey.split(",") : [],
        key ? key.split(",") : [],
        scheduler.colors,
      ),
    [key, todoKey, scheduler.colors],
  );
}

/**
 * A term's catalog as far as a plan needs it (titles, credits, problems,
 * seats): undefined while it loads, null when it can't be read. Another
 * plan, or another department in it, keeps what's shown until its own load.
 */
export function usePlanCatalog(plan: Plan | null): {
  catalog: PlanCatalog | null | undefined;
  retry: () => void;
} {
  const query = useQuery({
    ...planCatalogQuery(plan?.termId ?? "", plan ? planDepts(plan) : []),
    enabled: plan !== null,
    placeholderData: keepPreviousData,
  });
  const { refetch } = query;
  const retry = useCallback(() => void refetch(), [refetch]);
  return {
    catalog: plan === null ? null : query.isError ? null : query.data,
    retry,
  };
}

/** Who's here, as Home draws it before /api/me answers. */
export interface HomeAccount {
  /** Signed in, or, while /api/me answers, last signed in on this browser. */
  signedIn: boolean;
  /** /api/me has answered: what needs the account can ask. */
  known: boolean;
  flags: Flags;
}

/**
 * The account as Home lays out by. While /api/me answers, the page takes
 * this browser's last answer (`lastKnown`, the remembered flags), the frame
 * snapshot's own guess, so its parts are where they'll stay. A first visit,
 * with nothing remembered, draws what first visits get, as the frame's head
 * script does (~/lib/boot-hints): signed out, with signing in and Plan on.
 */
export function useHomeAccount(): HomeAccount {
  const status = useAccount((s) => s.status);
  const lastKnown = useAccount((s) => s.lastKnown);
  const flags = useAccount((s) => s.flags);
  const [firstVisit] = useState(() => {
    try {
      return localStorage.getItem(FLAGS_KEY) === null;
    } catch {
      return false;
    }
  });
  return useMemo(() => {
    const known = status !== "loading";
    return {
      known,
      signedIn: known ? status === "signed-in" : lastKnown === "signed-in",
      flags:
        !known && firstVisit ? { ...flags, plan: true, signIn: true } : flags,
    };
  }, [status, lastKnown, flags, firstVisit]);
}
