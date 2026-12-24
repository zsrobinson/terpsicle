import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { Mark } from "~/components/brand/mark";
import { PageBar } from "~/components/page-bar";
import {
  lazyDrawer,
  Workbench,
  WorkbenchSidebar,
} from "~/components/workbench/layout";
import { SkipLinks } from "~/components/workbench/skip-links";
import { SavePlace, SyncPlace } from "~/components/workbench/sync-slot";
import { seasonTermOf } from "~/core/catalog/terms";
import { SCHEDULE_PATH } from "~/core/routing";
import type { CourseCode, IsoDate, TodoItem } from "~/core/schema";
import { formatShortDate } from "~/core/time";
import {
  courseChatTerm,
  courseKey,
  courseWeek,
  elmsTrusted,
  finishesCourseWeek,
  hidingKeys,
  isHiddenItem,
  isThisWeek,
  itemCourse,
  lateSince,
  NO_COURSE_KEY,
  NO_DATE,
  shiftWeek,
  weekStartOf,
} from "~/core/todo";
import { useAccount } from "~/features/auth/account-store";
import { SignedOutPage } from "~/features/auth/signed-out-page";
import { PushAskCard } from "~/features/notifications/push-ask-card";
import { useKeptFocus } from "~/hooks/use-kept-focus";
import { useIsMobile } from "~/hooks/use-media-query";
import { useSidebarWidth } from "~/hooks/use-sidebar-width";
import { useViewportFitsRem } from "~/hooks/use-viewport-rem";
import { track } from "~/lib/analytics";
import { bootSignedIn } from "~/lib/boot-hints";
import { useShortcut } from "~/lib/shortcuts";
import { EmptyState } from "~/ui/empty-state";
import { InlineError } from "~/ui/inline-error";
import { ProductPage } from "~/ui/product-page";
import { StartPage } from "~/ui/start-page";
import { noteToast } from "~/ui/toast";
import {
  AgendaDay,
  AgendaSkeleton,
  CardList,
  DayName,
  isLateItem,
  WeekAgenda,
  WeekGrid,
  weekHasItems,
} from "./calendar";
import { type ComposerWeek, startTask } from "./composer";
import {
  shownCourseColors,
  todoColorCodes,
  useSchedulerCourses,
} from "./course-colors";
import { SyncLine, SyncSheet, TodoSyncButton } from "./elms";
import { AddSheet, ItemSheet } from "./item-sheet";
import { SampleWeek } from "./sample";
import { TodoSaveDot } from "./save-dot";
import {
  type CourseRow,
  type ElmsNeed,
  type SidebarSchedule,
  TODO_SIDEBAR_PANEL_ID,
  TodoSidebar,
  UNDATED_ID,
  useUndated,
} from "./sidebar";
import { TaskCard } from "./task-card";
import {
  DELETE_TOAST_ID,
  deleteFailedNote,
  deletingAgain,
  TASK_TOAST_ID,
} from "./task-notes";
import {
  TODO_CONNECT_PATH,
  TODO_PATH,
  TodoBarContext,
  useNow,
  useWeekNavInBar,
  WEEK_NAV_REM,
  WeekNav,
} from "./todo-bar";
import type { CheckedVia, ViewProps } from "./todo-lists";
import {
  deleteTodoTask,
  hideTodoCourse,
  restoreTodoTask,
  setTodoDone,
} from "./todo-mutations";
import { todoWeekQuery } from "./todo-queries";
import {
  offerCheckUndo,
  offerDeleteUndo,
  offerUndo,
  settleChecked,
  useJustChecked,
} from "./todo-undo";
import {
  useAskElms,
  useElmsSync,
  useForgetTodoOnSignOut,
  useOnline,
  useTodoList,
  weekPhase,
} from "./use-todo";
import { useTodoUndo } from "./use-todo-undo";
import { openItemDetails, useTodoWorkbenchMounted } from "./workbench-store";

// `/todo` (docs/V3.md §3.9): one week, done well. A workbench like
// Schedule's and Plan's: the family bar with Back, Today, Ahead and the
// week; the panel (./sidebar) that adds tasks and shows the week by course,
// in a sidebar or a phone's drawer; and the week itself, seven columns or,
// where they don't fit, a list of its days. Each week is a URL, and so is
// the course it's narrowed to. Signed out, it's the front door. Nothing here
// is stored in the browser but the sidebar's width.

export { TODO_CONNECT_PATH, TODO_PATH, useNow } from "./todo-bar";

/** The week's id: the skip link and focus land there. */
const CANVAS_ID = "todo-calendar";
/** The sidebar's frame, which the resize handle controls. */
const SIDEBAR_ID = "todo-sidebar";

/** The phone drawer (Base UI's Drawer) is its own chunk, for phones only. */
const TodoDrawer = lazyDrawer(() =>
  import("./todo-drawer").then((m) => m?.TodoDrawer),
);

/**
 * Where `/todo/connect` goes: the site's frame, a note (560). The week is
 * a workbench of its own (`TodoPage`).
 */
export function TodoFrame({ children }: { children: ReactNode }) {
  return <ProductPage width="note">{children}</ProductPage>;
}

/** While TODO_ENABLED is off: Chat's page for the same (`ChatClosed`). */
export function TodoOff() {
  return (
    <StartPage
      mark={<Mark id="todo" size={40} />}
      title="Todo isn't open yet"
      line="When it is, your deadlines from ELMS and your own tasks are here, on the days they're due."
      primary={{
        label: <IntegrationLabel product="schedule" />,
        hint: "Plan your classes",
        to: SCHEDULE_PATH,
      }}
    />
  );
}

/** The first visit's headline, signed in or out. */
const FIRST_TITLE = "See what's due";

/**
 * Signed out: the shared template (V3 §3.9), with an example week below it,
 * inside the workbench's canvas, which is the page's main landmark.
 */
function FrontDoor({ returnTo }: { returnTo: string }) {
  return (
    <SignedOutPage
      inCanvas
      product="todo"
      title={FIRST_TITLE}
      line="Your assignments from ELMS and your own tasks, on the days they're due."
      returnTo={returnTo}
      from="todo"
      example={<SampleWeek />}
    />
  );
}

/** P, N and T move the week; Q starts a task. */
function Shortcuts({ anchor }: { anchor: IsoDate }) {
  const navigate = useNavigate();
  useTodoUndo();
  // What was checked off goes to its place as its week does.
  const week = weekStartOf(anchor);
  // biome-ignore lint/correctness/useExhaustiveDependencies: as this week goes
  useEffect(() => settleChecked, [week]);
  useShortcut({ key: "q" }, () => {
    startTask();
    return true;
  });
  useShortcut([{ key: "p" }, { key: "n" }, { key: "t" }], (event) => {
    const key = event.key.toLowerCase();
    void navigate({
      to: TODO_PATH,
      search:
        key === "t" ? {} : { date: shiftWeek(anchor, key === "p" ? -1 : 1) },
    });
    return true;
  });
  return null;
}

/** One toast for checks: each check's Undo replaces the last one's. */
const DONE_TOAST_ID = "todo-done";

/** One toast for hiding and showing courses. */
const HIDE_TOAST_ID = "todo-hide";

/** The skip link to the sidebar: focuses it. */
function toSidebar() {
  document.getElementById(TODO_SIDEBAR_PANEL_ID)?.focus();
}

/**
 * Everything the week and its sidebar show. It asks for nothing until
 * someone's signed in (`on`), so the page can keep one frame throughout.
 */
function useTodoWeek(
  anchor: IsoDate,
  day: IsoDate | undefined,
  on: boolean,
  agenda: boolean,
  asked: string | undefined,
) {
  const navigate = useNavigate();
  const { now, today } = useNow();
  const client = useQueryClient();
  const week = useQuery({ ...todoWeekQuery(anchor), enabled: on });
  // On Monday the list of days opens with what was missed on Sunday, so it
  // waits for that week too rather than putting it in over your finger. If it
  // can't be read, this week still shows.
  const missedOn = lateSince(today);
  const reachesBack =
    agenda && isThisWeek(anchor, today) && !isThisWeek(missedOn, today);
  const before = useQuery({
    ...todoWeekQuery(missedOn),
    enabled: on && reachesBack,
  });
  const ownPhase = weekPhase(on, week);
  const phase =
    ownPhase === "ready" && reachesBack && weekPhase(on, before) === "loading"
      ? "loading"
      : ownPhase;
  const online = useOnline();
  const { items, done, hidden, any } = useTodoList();
  const { feed } = useElmsSync();
  const scheduler = useSchedulerCourses();
  const chatOn = useAccount((s) => s.flags.chat !== "off");
  const weekFirst = weekStartOf(anchor);
  useAskElms(on);
  useForgetTodoOnSignOut();

  // Back and Ahead show at once: the weeks beside this one, asked for now.
  useEffect(() => {
    if (!on) return;
    for (const by of [-1, 1] as const)
      void client.prefetchQuery(todoWeekQuery(shiftWeek(anchor, by)));
  }, [on, anchor, client]);

  // The day a reminder opened (`?day=`) comes to the top of the list of days;
  // the board has every day in view. Once per week shown, so checking things
  // off never moves the list.
  const scrolledTo = useRef<string | null>(null);
  useEffect(() => {
    if (phase !== "ready" || !agenda || !day) return;
    if (scrolledTo.current === day) return;
    scrolledTo.current = day;
    document.getElementById(`day-${day}`)?.scrollIntoView({ block: "start" });
  }, [phase, day, agenda]);

  const { look, taskCourses, colors, courseColor } = useMemo(() => {
    const courseOf = (item: TodoItem) =>
      itemCourse(item, scheduler.planCourses);
    const codes = todoColorCodes(items, scheduler.planCourses);
    const colors = shownCourseColors(codes, scheduler);
    const look = (item: TodoItem) => {
      const course = courseOf(item);
      return { course, color: course ? colors[course] : null };
    };
    // What a task can be for: the feed's courses and your plans'.
    const taskCourses: CourseCode[] = [
      ...new Set([...codes, ...scheduler.planCourses]),
    ].sort();
    // A course with nothing on the list yet: the color its first task gives it.
    const courseColor = (code: CourseCode) =>
      colors[code] ?? shownCourseColors([...codes, code], scheduler)[code];
    return { look, taskCourses, colors, courseColor };
  }, [items, scheduler]);

  // A hidden course's items show nowhere, and count in nothing.
  const shown = useMemo(
    () => items.filter((i) => !isHiddenItem(i, hidden, scheduler.planCourses)),
    [items, hidden, scheduler],
  );

  const rows = useMemo((): CourseRow[] => {
    const course = (item: TodoItem) => ({
      key: courseKey(item, scheduler.planCourses),
      code: itemCourse(item, scheduler.planCourses),
      label: item.courseLabel,
    });
    const byKey = new Map(
      courseWeek(shown, done, weekFirst, course).map((r) => [r.key, r]),
    );
    // What's hidden keeps a row, due this week or not, so it can be shown
    // again: under the name it was hidden by, which for a cross-listed
    // course may be its other code.
    const hiding = new Set<string>();
    for (const item of items) {
      const c = course(item);
      for (const key of hidingKeys(item, hidden, scheduler.planCourses)) {
        hiding.add(key);
        byKey.set(key, {
          ...(key === c.key ? c : { key, code: key, label: null }),
          done: 0,
          total: 0,
        });
      }
    }
    const itemsOf = (key: string) => items.filter((i) => course(i).key === key);
    return [...byKey.values()]
      .map((r) => ({
        ...r,
        color: r.code ? colors[r.code] : null,
        hidden: hiding.has(r.key),
        term: r.code ? courseChatTerm(itemsOf(r.key), today) : null,
        chat: chatOn,
      }))
      .sort(
        (a, b) =>
          Number(a.hidden) - Number(b.hidden) ||
          Number(a.code === null) - Number(b.code === null) ||
          Number(a.key === NO_COURSE_KEY) - Number(b.key === NO_COURSE_KEY) ||
          a.key.localeCompare(b.key),
      );
  }, [items, shown, done, weekFirst, scheduler, colors, hidden, chatOn, today]);

  const onHide = useCallback(
    (row: Pick<CourseRow, "key" | "code">, hide: boolean) => {
      const name = row.code ?? row.key;
      const send = (value: boolean) =>
        void hideTodoCourse(client, row.key, value).then((ok) => {
          if (ok) return;
          withdraw?.();
          noteToast(
            value ? `${name} didn't hide` : `${name} didn't come back`,
            {
              id: HIDE_TOAST_ID,
              description: "Check your connection and try again.",
              retry: () => send(value),
            },
          );
        });
      send(hide);
      // Hiding takes things off the week, so it gets Undo; showing puts
      // them back where they can be seen.
      const withdraw = hide
        ? offerUndo({
            id: HIDE_TOAST_ID,
            message: `Hid ${name}`,
            description: "Its items won't show here or remind you.",
            tooltip: `Show ${name} again`,
            onUndo: () => send(false),
          })
        : null;
    },
    [client],
  );

  const onToggle = useCallback(
    (item: TodoItem, via: CheckedVia) => {
      const next = !done.has(item.uid);
      track("todo_item_checked", { done: next, via });
      const mark = (value: boolean) => {
        const save = () =>
          void setTodoDone(client, item.uid, value).then((ok) => {
            // Takes Undo's place: the check is back as it was.
            if (ok) return;
            withdraw();
            noteToast("That didn't save", {
              id: DONE_TOAST_ID,
              description: "Check your connection and try again.",
              retry: save,
            });
          });
        save();
      };
      mark(next);
      const withdraw = offerCheckUndo(DONE_TOAST_ID, item, next, () =>
        mark(!next),
      );
    },
    [done, client],
  );

  const onDeleteTask = useCallback(
    (item: TodoItem) => {
      const wasDone = done.has(item.uid);
      const remove = () => {
        deletingAgain(item.uid);
        const deleting = deleteTodoTask(client, item.uid).then((ok) => {
          if (!ok) {
            withdraw();
            // Its own toast: Undo for the others may still be up.
            deleteFailedNote(item.uid, remove);
          }
          return ok;
        });
        const withdraw = offerDeleteUndo(
          DELETE_TOAST_ID,
          item.title,
          // After the delete has landed, so the two can't cross.
          () =>
            void deleting.then(async (deleted) => {
              if (!deleted) return;
              if (!(await restoreTodoTask(client, item, wasDone)))
                noteToast("That didn't go back on the list", {
                  id: TASK_TOAST_ID,
                  description: "Check your connection and add it again.",
                });
            }),
        );
      };
      remove();
    },
    [done, client],
  );

  const finishes = useMemo(() => {
    const byKey = new Map(rows.filter((r) => !r.hidden).map((r) => [r.key, r]));
    return (item: TodoItem) =>
      finishesCourseWeek(
        item,
        done,
        weekFirst,
        byKey.get(courseKey(item, scheduler.planCourses)),
      );
  }, [rows, done, weekFirst, scheduler]);

  const onHideCourse = useCallback(
    // By its own course, which may have no row this week.
    (item: TodoItem) =>
      onHide(
        {
          key: courseKey(item, scheduler.planCourses),
          code: itemCourse(item, scheduler.planCourses),
        },
        true,
      ),
    [onHide, scheduler],
  );

  // The week narrowed to one course (`?course=`), while that course has a
  // row to show it.
  const narrowed = rows.find((r) => !r.hidden && r.key === asked);
  const course = narrowed?.key ?? null;
  const narrowedTo = narrowed?.code;
  const composer = useMemo(
    (): ComposerWeek => ({
      courses: taskCourses,
      courseColor,
      weekFirst,
      narrowedTo,
    }),
    [taskCourses, courseColor, weekFirst, narrowedTo],
  );

  const props: ViewProps = {
    items: shown,
    done,
    today,
    now,
    look,
    onToggle,
    finishes,
    week: composer,
    onDeleteTask,
    onHideCourse,
    // "Nothing due" only when it's known: not before there's anything to
    // know it from (no ELMS, no tasks), and not while ELMS isn't read
    // (stopped sharing, or no good read in 26 hours), when a day's
    // deadlines may be missing. The 6pm reminder trusts ELMS the same way.
    knowsDue:
      phase === "ready" && (feed === null ? any : elmsTrusted(feed, now)),
  };

  // "View schedule": the week's classes, on its term's main plan.
  const term = seasonTermOf(weekFirst);
  const mainPlan = scheduler.mainPlans[term];
  const schedule: SidebarSchedule = { term, planId: mainPlan?.id };

  const weekItems = useMemo(
    () =>
      course === null
        ? shown
        : shown.filter((i) => courseKey(i, scheduler.planCourses) === course),
    [shown, course, scheduler],
  );
  const onCourse = (key: string | null) =>
    void navigate({
      to: TODO_PATH,
      search: (here) => ({ ...here, course: key ?? undefined }),
      resetScroll: false,
    });

  // One for the panel's bars and a phone's drawer at rest, so a week's
  // confetti goes once whichever sends it.
  const celebrated = useRef(new Set<string>());

  const elms: ElmsNeed =
    feed === null
      ? any
        ? "connect"
        : null
      : feed.status === "broken"
        ? "new-link"
        : null;

  // What you check off there holds its place (`WeekAgenda`).
  const held = useJustChecked((s) => s.held);
  const missed =
    agenda &&
    isThisWeek(anchor, today) &&
    shown.some(
      (i) => isLateItem(i, today) && (!done.has(i.uid) || held.has(i.uid)),
    );

  return {
    phase,
    /** The week on screen has nothing on it. */
    empty: phase === "ready" && !missed && !weekHasItems(anchor, shown),
    /** How much is still to do in the week after it, once that's been read. */
    dueNext: shown.filter(
      (i) =>
        i.dueDate !== null &&
        !done.has(i.uid) &&
        isThisWeek(i.dueDate, shiftWeek(anchor, 1)),
    ).length,
    reload: () => void week.refetch(),
    firstVisit: phase === "ready" && !feed && !any,
    props,
    /** What the week shows: one course's items while it's narrowed to it. */
    weekProps: { ...props, items: weekItems },
    sidebar: {
      props,
      rows,
      weekFirst,
      thisWeek: isThisWeek(anchor, today),
      schedule,
      course,
      onCourse,
      onHide,
      celebrated: celebrated.current,
      week: composer,
      elms,
      // Offline it isn't coming: no placeholders beside the canvas's words.
      phase: !online && phase === "loading" ? ("failed" as const) : phase,
    },
    hasFileItems: items.some((i) => i.source === "file"),
  };
}

/** The first visit: what lands here, and the two ways in. */
function FirstVisit() {
  return (
    <EmptyState
      mark={<Mark id="todo" size={40} />}
      title={FIRST_TITLE}
      line="Connect ELMS and your assignments show up on the days they're due."
      primary={{ label: "Connect ELMS", to: TODO_CONNECT_PATH }}
      secondary={{
        label: "Add a task",
        onClick: () => startTask(),
        hint: "Your own, with or without a date",
        shortcut: "Q",
      }}
    />
  );
}

/** A week with nothing on it. It claims only what ELMS has told us lately. */
function EmptyWeek({
  dueNext,
  thisWeek,
  weekFirst,
  knowsDue,
}: {
  dueNext: number;
  thisWeek: boolean;
  weekFirst: IsoDate;
  knowsDue: boolean;
}) {
  const when = thisWeek
    ? "this week"
    : `the week of ${formatShortDate(weekFirst)}`;
  return (
    <EmptyState
      title={knowsDue ? `Nothing due ${when}` : `No tasks ${when}`}
      line={
        knowsDue
          ? thisWeek && dueNext > 0
            ? `${dueNext} due next week.`
            : thisWeek
              ? "Go sit on McKeldin Mall, or add a task of your own."
              : "Add a task of your own and it shows up on its day."
          : "ELMS hasn't synced lately, so something may be missing."
      }
      primary={{
        label: "Add a task",
        onClick: () => startTask(),
        hint: "Your own, with or without a date",
        shortcut: "Q",
      }}
      secondary={
        thisWeek && dueNext > 0
          ? {
              label: "See next week",
              to: "/todo",
              search: { date: shiftWeek(weekFirst, 1) },
              shortcut: "N",
            }
          : undefined
      }
    />
  );
}

/**
 * The narrowest a day's column gets on the board: a card's "CMSC216" and
 * most titles fit without breaking a word. Narrower, the week is a list of
 * its days, as on a phone.
 */
export const MIN_DAY_COLUMN_PX = 128;

/**
 * Whether the week shows as its days, one under another: on a phone, and
 * in a canvas too narrow for seven columns (a tablet, a half-width window,
 * a wide sidebar). Measured before paint, so the grid never flashes.
 */
function useAgenda(mobile: boolean, on: boolean): boolean {
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    if (mobile || !on) return;
    const canvas = document.getElementById(CANVAS_ID);
    if (!canvas) return;
    // Zero is a canvas not laid out (yet): no reason to leave the grid.
    const read = () => {
      const width = canvas.clientWidth;
      setNarrow(width > 0 && width < 7 * MIN_DAY_COLUMN_PX);
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [mobile, on]);
  return mobile || narrow;
}

/** A phone's tasks with no date, after the week's days. */
function UndatedDay({ props }: { props: ViewProps }) {
  const undated = useUndated(props);
  if (undated.length === 0) return null;
  return (
    <AgendaDay
      id={UNDATED_ID}
      labelledBy="todo-undated-name"
      head={
        <h2>
          <DayName weekday={NO_DATE} when="ahead" />
          <span className="sr-only">{NO_DATE}</span>
        </h2>
      }
    >
      <CardList>
        {undated.map((item) => (
          <TaskCard key={item.uid} item={item} props={props} roomy />
        ))}
      </CardList>
    </AgendaDay>
  );
}

/** Something in the middle of the canvas: an empty state, or why there's no week. */
function Centered({ children }: { children: ReactNode }) {
  return <div className="flex flex-1 p-6">{children}</div>;
}

/** The week, signed in: the board where it fits, else a list of its days. */
function TodoCanvas({
  mobile,
  agenda,
  anchor,
  day,
  week,
}: {
  mobile: boolean;
  agenda: boolean;
  anchor: IsoDate;
  day?: IsoDate;
  week: ReturnType<typeof useTodoWeek>;
}) {
  const online = useOnline();
  // At large text, or where the bar has room for the week's dates alone (a
  // 320px phone), Back, Today and Ahead lead the page (./todo-bar).
  const roomy = useViewportFitsRem(WEEK_NAV_REM);
  const inBar = useWeekNavInBar((s) => s.inBar);
  const ready = week.phase === "ready";
  const empty = week.empty ? (
    <EmptyWeek
      dueNext={week.dueNext}
      thisWeek={week.sidebar.thisWeek}
      weekFirst={week.sidebar.weekFirst}
      knowsDue={week.props.knowsDue}
    />
  ) : null;
  const body = () => {
    if (week.phase === "failed")
      return (
        <Centered>
          <InlineError
            message="We couldn't load your deadlines. Check your connection and try again."
            onRetry={week.reload}
            className="m-auto max-w-sm items-center text-balance text-center text-sm"
          />
        </Centered>
      );
    // It loads by itself once you're back.
    if (!online && week.phase === "loading")
      return (
        <Centered>
          <InlineError
            message="You're offline. This week shows once you're connected; weeks you've opened are still here."
            className="m-auto max-w-sm items-center text-balance text-center text-sm"
          />
        </Centered>
      );
    if (week.firstVisit)
      return (
        <Centered>
          <FirstVisit />
        </Centered>
      );
    if (!agenda)
      return (
        <WeekGrid
          anchor={anchor}
          props={week.weekProps}
          ready={ready}
          empty={empty}
        />
      );
    if (!ready) return <AgendaSkeleton today={week.props.today} />;
    const props: ViewProps = mobile
      ? { ...week.weekProps, openDetails: (item) => openItemDetails(item.uid) }
      : week.weekProps;
    const undated = mobile ? <UndatedDay props={props} /> : null;
    return empty ? (
      <>
        <Centered>{empty}</Centered>
        <div className="px-4">{undated}</div>
      </>
    ) : (
      <WeekAgenda anchor={anchor} day={day} props={props} undated={undated} />
    );
  };
  return (
    <>
      {mobile && !(roomy && inBar) ? (
        <div className="flex shrink-0 px-3 pt-3">
          <WeekNav anchor={anchor} className="max-md:h-10" />
        </div>
      ) : null}
      {mobile ? (
        <PushAskCard moment="todo-connected" className="mx-4 mt-3" />
      ) : null}
      {body()}
    </>
  );
}

/** `/todo`, whoever's looking. */
export function TodoPage({
  anchor,
  day,
  course,
}: {
  anchor?: IsoDate;
  day?: IsoDate;
  /** The course the week is narrowed to, by its key. */
  course?: string;
}) {
  const status = useAccount((s) => s.status);
  const on = useAccount((s) => s.flags.todo);
  if (status !== "loading" && !on) return <TodoOff />;
  return (
    <TodoWorkbench status={status} anchor={anchor} day={day} course={course} />
  );
}

/**
 * One frame for every state, so the family bar stays mounted (with focus
 * in it) as the account and the week arrive.
 */
function TodoWorkbench({
  status,
  anchor: asked,
  day,
  course,
}: {
  status: ReturnType<typeof useAccount.getState>["status"];
  anchor?: IsoDate;
  day?: IsoDate;
  course?: string;
}) {
  const mobile = useIsMobile();
  const { today } = useNow();
  const anchor = asked ?? today;
  const signedIn = status === "signed-in";
  const agenda = useAgenda(mobile, signedIn);
  const week = useTodoWeek(anchor, day, signedIn, agenda, course);
  const [width, setWidth] = useSidebarWidth();
  useTodoWorkbenchMounted();
  // A task deleted or moved from the keyboard takes its card with it.
  useKeptFocus({
    row: "data-item",
    target: "[data-item-open]",
    place: anchor,
  });
  // The canvas's empty state has the one filled button then.
  const quietAdd = week.empty;
  return (
    <Workbench
      mobile={mobile}
      before={
        signedIn ? (
          <SkipLinks
            canvasId={CANVAS_ID}
            canvasName="week"
            sidebarId={TODO_SIDEBAR_PANEL_ID}
            onSidebar={toSidebar}
          />
        ) : null
      }
      bar={
        <PageBar
          context={
            signedIn ? (
              <TodoBarContext
                anchor={anchor}
                status={<SyncLine now={week.props.now} phase={week.phase} />}
              />
            ) : status === "loading" && bootSignedIn() ? (
              // While the account answers, where this browser was last
              // signed in: the week's title and its status line's room, so
              // the bar is its final shape from the first frame. Waiting for
              // the answer drew a bare bar, then this, on a slow or offline
              // load (the gate's frame-shift, review round 7).
              <TodoBarContext
                anchor={anchor}
                status={<span className="invisible">ELMS</span>}
              />
            ) : // Signed out: none, not even the loading bar's room for it.
            null
          }
          // While the account answers, the save dot's and the sync slot's
          // places are held where this browser was last signed in, so the
          // bar's end doesn't jump left when they arrive (the gate's
          // frame-shift).
          save={
            signedIn
              ? (phone: boolean) => <TodoSaveDot phone={phone} />
              : status === "loading" && bootSignedIn()
                ? () => <SavePlace />
                : undefined
          }
          status={
            signedIn ? (
              <TodoSyncButton
                hasFileItems={week.hasFileItems}
                now={week.props.now}
                phase={week.phase}
              />
            ) : status === "loading" ? (
              <SyncPlace />
            ) : undefined
          }
        />
      }
      rail={null}
      sidebar={
        signedIn ? (
          <WorkbenchSidebar
            id={SIDEBAR_ID}
            open
            width={width}
            onWidth={setWidth}
          >
            <TodoSidebar {...week.sidebar} />
          </WorkbenchSidebar>
        ) : null
      }
      drawer={
        signedIn ? (
          <TodoDrawer sidebar={week.sidebar} quietAdd={quietAdd} />
        ) : null
      }
      canvas={
        signedIn ? (
          <TodoCanvas
            mobile={mobile}
            agenda={agenda}
            anchor={anchor}
            day={day}
            week={week}
          />
        ) : status === "signed-out" ? (
          <FrontDoor returnTo={TODO_PATH} />
        ) : null
      }
      canvasId={CANVAS_ID}
      canvasClassName={
        signedIn
          ? agenda
            ? "scroll-thin flex flex-col overflow-y-auto overscroll-y-contain"
            : // The board's columns scroll, under the day names.
              "flex min-h-0 flex-col overflow-hidden"
          : "flex flex-col"
      }
      after={
        signedIn ? (
          <>
            <Shortcuts anchor={anchor} />
            {mobile ? (
              <>
                <ItemSheet props={week.props} />
                <AddSheet week={week.props.week} />
                <SyncSheet
                  hasFileItems={week.hasFileItems}
                  now={week.props.now}
                />
              </>
            ) : null}
          </>
        ) : null
      }
    />
  );
}
