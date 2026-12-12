import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { cn } from "cn";
import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { CanvasHint } from "~/components/workbench/canvas-hint";
import { Workbench, WorkbenchSidebar } from "~/components/workbench/layout";
import { SkipLinks } from "~/components/workbench/skip-links";
import { seasonTermOf, termLabel } from "~/core/catalog/terms";
import type { CourseCode, IsoDate, TodoItem } from "~/core/schema";
import {
  courseChatTerm,
  courseKey,
  courseWeek,
  elmsTrusted,
  finishesCourseWeek,
  isHiddenItem,
  isThisWeek,
  itemCourse,
  NO_COURSE_KEY,
  shiftWeek,
  weekStartOf,
} from "~/core/todo";
import { useAccount } from "~/features/auth/account-store";
import { SignedOutPage } from "~/features/auth/signed-out-page";
import {
  ComingSoonPage,
  SiteHeader,
  SitePage,
} from "~/features/site/site-page";
import { useIsMobile } from "~/hooks/use-media-query";
import { useSidebarWidth } from "~/hooks/use-sidebar-width";
import { track } from "~/lib/analytics";
import { bootSignedIn } from "~/lib/boot-hints";
import { useShortcut } from "~/lib/shortcuts";
import { Button } from "~/ui/button";
import { InlineError } from "~/ui/inline-error";
import { dismissToast, noteToast, undoToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";
import { WeekAgenda, WeekGrid } from "./calendar";
import { startTask } from "./composer";
import { todoCourseColors, useSchedulerCourses } from "./course-colors";
import {
  SyncLine,
  SyncSheet,
  TodoSyncButton,
  TodoSyncPlaceholder,
} from "./elms";
import { showUndoInRow } from "./just-checked";
import { PhoneWeek, WEEK_SCROLL_ID } from "./phone-week";
import { SampleWeek } from "./sample";
import { TodoSaveDot, TodoSaveDotPlaceholder } from "./save-dot";
import {
  type CourseRow,
  type SidebarSchedule,
  TODO_SIDEBAR_PANEL_ID,
  TodoSidebar,
} from "./sidebar";
import { TASK_TOAST_ID } from "./task-form";
import { TODO_PATH, TodoBarContext, useNow } from "./todo-bar";
import type { CheckedVia, ViewProps } from "./todo-lists";
import {
  deleteTodoTask,
  hideTodoCourse,
  restoreTodoTask,
  setTodoDone,
} from "./todo-mutations";
import { todoWeekQuery } from "./todo-queries";
import { useRowUndo } from "./use-row-undo";
import {
  useAskElms,
  useElmsSync,
  useForgetTodoOnSignOut,
  useOnline,
  useTodoList,
  weekPhase,
} from "./use-todo";
import {
  openElmsSettings,
  useTodoWorkbench,
  useTodoWorkbenchMounted,
} from "./workbench-store";

// `/todo` (docs/V3.md §3.9): one week, done well (the owner, 2026-09-29:
// "let's ONLY design around the week view"). A workbench like Schedule's
// and Plan's: the family bar with Back, Today, Ahead and the week; a
// sidebar (./sidebar) with ELMS's line, Add a task and the week's progress
// by course, its edge draggable like theirs; and the week, edge to edge,
// shaded as Schedule's is. A phone has no drawer: its page (./phone-week)
// is the composer, the week's card and the week as day cards. Each week is
// a URL. Signed out, it's the front door.
// Nothing here is stored in the browser but the sidebar's width.

export { TODO_CONNECT_PATH, TODO_PATH, useNow } from "./todo-bar";

/** The week's id: the skip link and focus land there. */
const CANVAS_ID = "todo-calendar";
/** The sidebar's frame, which the resize handle controls. */
const SIDEBAR_ID = "todo-sidebar";

/**
 * Where `/todo/connect` goes: the site's frame, a note (560). The week is
 * a workbench of its own (`TodoPage`).
 */
export function TodoFrame({ children }: { children: ReactNode }) {
  return <SitePage layout="note">{children}</SitePage>;
}

export function TodoOff() {
  return (
    <ComingSoonPage title="Todo">
      Your deadlines from ELMS and your own tasks, on a calendar.
    </ComingSoonPage>
  );
}

/** Todo's words for its signed-out page: what it does, in one sentence. */
const WHAT_TODO_DOES =
  "Connect ELMS and your assignments and quizzes show up on their due dates, beside your own tasks.";

/** What else it does, for the "Before you sign in" list. */
const TODO_SIGN_IN_POINTS = [
  "Add your own tasks the way you'd say them, and check things off through the week.",
  "Get a reminder the evening before something's due.",
] as const;

/**
 * Signed out: the shared template (V3 §3.9), with an example week below it,
 * inside the workbench's canvas, which is the page's main landmark.
 */
function FrontDoor({ returnTo }: { returnTo: string }) {
  return (
    <SignedOutPage
      inCanvas
      product="todo"
      title="Your ELMS deadlines and your own tasks"
      line={WHAT_TODO_DOES}
      returnTo={returnTo}
      from="todo"
      before={TODO_SIGN_IN_POINTS}
      example={<SampleWeek />}
    />
  );
}

/** P, N and T move the week; Q starts a task. */
function Shortcuts({ anchor }: { anchor: IsoDate }) {
  const navigate = useNavigate();
  useRowUndo();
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

/**
 * Brings a day's heading to the top of the week's list (on a phone, just
 * under the composer, which sits above the list). Where the list can't scroll that far, it stops on the
 * edge of the nearest day it can reach instead, never partway through a
 * card.
 */
function scrollToDay(date: IsoDate): void {
  // A phone's week scrolls in its own area under the composer; a short
  // screen's, and a narrow window's, in the canvas.
  const own = document.getElementById(WEEK_SCROLL_ID);
  const canvas =
    own && own.scrollHeight > own.clientHeight
      ? own
      : document.getElementById(CANVAS_ID);
  const target = document.getElementById(`day-${date}`);
  if (!canvas || !target) return;
  const max = canvas.scrollHeight - canvas.clientHeight;
  if (max <= 0) return;
  const origin = canvas.getBoundingClientRect().top - canvas.scrollTop;
  const topOf = (el: Element) => el.getBoundingClientRect().top - origin;
  const reach = Math.min(topOf(target), max);
  const edges = [...canvas.querySelectorAll('[id^="day-"]')]
    .map((el) => topOf(el))
    .filter((top) => top <= reach + 1);
  canvas.scrollTop = Math.max(0, ...edges);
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
) {
  const { now, today } = useNow();
  const client = useQueryClient();
  const week = useQuery({ ...todoWeekQuery(anchor), enabled: on });
  const phase = weekPhase(on, week);
  const { items, done, hidden } = useTodoList();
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

  // The day a push opened (`?day=`) comes into view. As a list of days (a
  // phone, a narrow window), this week opens at today: later in the week,
  // the days gone by would fill the first screen. Once per week shown, so
  // checking things off never moves the list.
  // A card over the list's top (ELMS stopped sharing, the first visit) is
  // what to see first, so then it stays at its top.
  const scrolledTo = useRef<string | null>(null);
  const hinted = feed?.status === "broken" || (!feed && items.length === 0);
  useEffect(() => {
    if (phase !== "ready") return;
    const target =
      day ??
      (agenda && !hinted && weekStartOf(today) === weekFirst ? today : null);
    if (!target || scrolledTo.current === `${weekFirst} ${target}`) return;
    scrolledTo.current = `${weekFirst} ${target}`;
    if (day)
      document
        .getElementById(`day-${day}`)
        ?.scrollIntoView({ block: "nearest" });
    else scrollToDay(target);
  }, [phase, day, agenda, hinted, today, weekFirst]);

  const { look, taskCourses, colors } = useMemo(() => {
    const courseOf = (item: TodoItem) =>
      itemCourse(item, scheduler.planCourses);
    const codes = new Set(
      items.map(courseOf).filter((c): c is string => c !== null),
    );
    const colors = todoCourseColors(codes, scheduler.colors);
    const look = (item: TodoItem) => {
      const course = courseOf(item);
      return { course, color: course ? (colors[course] ?? null) : null };
    };
    // What a task can be for: the feed's courses and your plans'.
    const taskCourses: CourseCode[] = [
      ...new Set([...codes, ...scheduler.planCourses]),
    ].sort();
    return { look, taskCourses, colors };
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
    const tallied = courseWeek(items, done, weekFirst, course);
    // A hidden course keeps its row, due this week or not, so it can be
    // shown again.
    const byKey = new Map(tallied.map((r) => [r.key, r]));
    for (const item of items) {
      const c = course(item);
      if (byKey.has(c.key)) continue;
      if (!hidden.has(c.key) && !(c.code !== null && hidden.has(c.code)))
        continue;
      byKey.set(c.key, { ...c, done: 0, total: 0 });
    }
    const chatItems = (key: string) =>
      items.filter((i) => course(i).key === key);
    return [...byKey.values()]
      .map((r) => ({
        ...r,
        color: r.code ? (colors[r.code] ?? null) : null,
        hidden: hidden.has(r.key) || (r.code !== null && hidden.has(r.code)),
        chatTerm:
          chatOn && r.code ? courseChatTerm(chatItems(r.key), today) : null,
      }))
      .sort(
        (a, b) =>
          Number(a.hidden) - Number(b.hidden) ||
          Number(a.code === null) - Number(b.code === null) ||
          Number(a.key === NO_COURSE_KEY) - Number(b.key === NO_COURSE_KEY) ||
          a.key.localeCompare(b.key),
      );
  }, [items, done, weekFirst, scheduler, colors, hidden, chatOn, today]);

  const onHide = useCallback(
    (row: CourseRow, hide: boolean) => {
      const name = row.code ?? row.key;
      const send = (value: boolean) =>
        void hideTodoCourse(client, row.key, value).then((ok) => {
          if (!ok)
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
      if (hide)
        undoToast({
          id: HIDE_TOAST_ID,
          message: `Hid ${name}`,
          description: "Its items won't show here or remind you.",
          tooltip: `Show ${name} again`,
          onUndo: () => send(false),
        });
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
            if (!ok)
              noteToast("That didn't save", {
                id: DONE_TOAST_ID,
                description: "Check your connection and try again.",
                retry: save,
              });
          });
        save();
      };
      mark(next);
      // Undo at the end of its row (10C); a toast only when it has no row here.
      dismissToast(DONE_TOAST_ID);
      if (
        !showUndoInRow({ uid: item.uid, done: next, undo: () => mark(!next) })
      )
        undoToast({
          id: DONE_TOAST_ID,
          message: `Marked ${item.title} ${next ? "done" : "not done"}`,
          tooltip: next ? "Put it back on the list" : "Mark it done again",
          onUndo: () => mark(!next),
        });
    },
    [done, client],
  );

  const onDeleteTask = useCallback(
    (item: TodoItem) => {
      const wasDone = done.has(item.uid);
      const remove = () => {
        const deleting = deleteTodoTask(client, item.uid).then((ok) => {
          if (!ok)
            noteToast("That didn't delete", {
              id: TASK_TOAST_ID,
              description: "Check your connection and try again.",
              retry: remove,
            });
          return ok;
        });
        undoToast({
          id: TASK_TOAST_ID,
          message: `Deleted ${item.title}`,
          tooltip: "Put it back on the list",
          // After the delete has landed, so the two can't cross.
          onUndo: () =>
            void deleting.then(async (deleted) => {
              if (!deleted) return;
              if (!(await restoreTodoTask(client, item, wasDone)))
                noteToast("That didn't go back on the list", {
                  id: TASK_TOAST_ID,
                  description: "Check your connection and add it again.",
                });
            }),
        });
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

  const props: ViewProps = {
    items: shown,
    done,
    today,
    now,
    look,
    onToggle,
    finishes,
    taskCourses,
    onDeleteTask,
    // "Nothing due" only when it's known: not before there's anything to
    // know it from (no ELMS, no tasks), and not while ELMS isn't read
    // (stopped sharing, or no good read in 26 hours), when a day's
    // deadlines may be missing. The 6pm reminder trusts ELMS the same way.
    knowsDue:
      phase === "ready" &&
      (feed === null ? items.length > 0 : elmsTrusted(feed, now)),
  };

  // "View schedule": the week's classes, on its term's main plan.
  const term = seasonTermOf(weekFirst);
  const mainPlan = scheduler.mainPlans[term];
  const schedule: SidebarSchedule = {
    term,
    planId: mainPlan?.id,
    label: mainPlan
      ? `Opens ${mainPlan.name}, your main schedule for ${termLabel(term)}`
      : `Your ${termLabel(term)} classes`,
  };

  return {
    phase,
    reload: () => void week.refetch(),
    firstVisit: phase === "ready" && !feed && items.length === 0,
    props,
    sidebar: {
      props,
      rows,
      weekFirst,
      thisWeek: isThisWeek(anchor, today),
      schedule,
      onHide,
      courses: taskCourses,
      colors,
      ready: phase === "ready",
    },
    hasFileItems: items.some((i) => i.source === "file"),
  };
}

/** The first visit, over the empty week: what lands here, and the two ways in. */
/**
 * A hint's words and buttons side by side when the week is a grid, one
 * under the other when it's a list (a phone, or beside the sidebar on a
 * narrow window, where side by side squeezes the words to four lines).
 */
const HINT_BODY = (stacked: boolean) =>
  cn(
    "flex w-full flex-col gap-2",
    !stacked && "md:flex-row md:items-center md:gap-4",
  );

function FirstVisitHint({ stacked }: { stacked: boolean }) {
  return (
    <CanvasHint className="py-2 max-md:w-full">
      <div className={HINT_BODY(stacked)}>
        <p className="min-w-0 flex-1">
          <span className="emph-heading">Connect ELMS to see what's due. </span>
          <span className="emph-secondary">
            Your assignments and quizzes show up on their due dates. Or add your
            own tasks.
          </span>
        </p>
        <span className="flex shrink-0 flex-wrap gap-2">
          <WithTooltip label="Paste your ELMS calendar link: three steps">
            <Button size="sm" onClick={() => openElmsSettings()}>
              Connect ELMS
            </Button>
          </WithTooltip>
          <WithTooltip label="Type a task, with its date" shortcut="Q">
            <Button size="sm" variant="outline" onClick={() => startTask()}>
              Add a task
            </Button>
          </WithTooltip>
        </span>
      </div>
    </CanvasHint>
  );
}

/**
 * Offline with this week not loaded: said over its days, which stay empty
 * rather than claim nothing's due. It loads by itself once you're back.
 */
function OfflineHint() {
  return (
    <CanvasHint className="py-2 max-md:w-full">
      <p className="min-w-0 flex-1">
        <span className="emph-heading">You're offline. </span>
        <span className="emph-secondary">
          This week shows once you're connected again. Weeks you've opened are
          still here.
        </span>
      </p>
    </CanvasHint>
  );
}

/**
 * ELMS stopped sharing the link: said over the week, where it's seen on a
 * phone too, with the one thing that fixes it. What came from ELMS stays
 * on the week meanwhile.
 */
function BrokenFeedHint({ stacked }: { stacked: boolean }) {
  return (
    <CanvasHint className="py-2 max-md:w-full">
      <div className={HINT_BODY(stacked)}>
        <p className="min-w-0 flex-1">
          <span className="emph-heading">
            ELMS stopped sharing your calendar.{" "}
          </span>
          <span className="emph-secondary">
            Your deadlines from ELMS won't update until you paste a new link.
          </span>
        </p>
        <WithTooltip label="Copy your link again from Calendar Feed in ELMS, and paste it here">
          <Button size="sm" onClick={() => openElmsSettings()}>
            Paste a new link
          </Button>
        </WithTooltip>
      </div>
    </CanvasHint>
  );
}

/**
 * The narrowest a day's column gets in the grid: a card's title and its
 * "11:59pm CMSC216" fit, and no word breaks. Narrower, the week is its
 * days, one under another, as on a phone.
 */
export const MIN_DAY_COLUMN_PX = 124;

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

/** The week, signed in: the grid when it fits, else its days in a list. */
function TodoCanvas({
  mobile,
  agenda,
  anchor,
  week,
}: {
  mobile: boolean;
  agenda: boolean;
  anchor: IsoDate;
  week: ReturnType<typeof useTodoWeek>;
}) {
  const { feed } = useElmsSync();
  const online = useOnline();
  const elmsOpen = useTodoWorkbench((s) => s.elmsOpen);
  if (week.phase === "failed")
    return (
      <div className="p-4">
        <InlineError
          message="We couldn't load your deadlines. Check your connection and try again."
          onRetry={week.reload}
        />
      </div>
    );
  // While it loads, the week's days are already there, empty: on a desktop
  // as their headings; as a list, once the week has come.
  const toSync = week.firstVisit || (online && feed?.status === "broken");
  const hint = week.firstVisit ? (
    <FirstVisitHint stacked={agenda} />
  ) : !online && week.phase === "loading" ? (
    <OfflineHint />
  ) : feed?.status === "broken" ? (
    <BrokenFeedHint stacked={agenda} />
  ) : null;
  // A hint that sends you to Sync steps aside while Sync is open, so the
  // popover doesn't sit on half of it saying the same thing; it keeps its
  // place, and is back if you close Sync without finishing.
  const aside = toSync && elmsOpen ? "invisible" : undefined;
  if (mobile)
    return (
      <PhoneWeek
        anchor={anchor}
        props={week.props}
        sidebar={week.sidebar}
        hint={hint ? <div className={aside}>{hint}</div> : null}
        elms={feed !== null && feed.status !== "broken"}
        ready={week.phase === "ready"}
      />
    );
  if (agenda)
    return (
      <>
        {hint ? <div className={cn("p-3", aside)}>{hint}</div> : null}
        {/* Its days appear with the week, not one by one pushed down. */}
        {week.phase === "ready" ? (
          <WeekAgenda anchor={anchor} props={week.props} />
        ) : null}
      </>
    );
  const floats = hint && !week.firstVisit;
  return (
    <div
      className="relative flex flex-1 flex-col"
      aria-busy={week.phase !== "ready" || undefined}
      // Room under each day's last card for the hint at the bottom, so
      // the week scrolled to its end shows every card clear of it.
      style={
        floats ? ({ "--todo-hint-room": "6rem" } as CSSProperties) : undefined
      }
    >
      <WeekGrid
        anchor={anchor}
        props={week.props}
        ready={week.phase === "ready"}
      />
      {hint && week.firstVisit ? (
        // Floats under the day names, as Schedule's hints do: the week is
        // empty, so it covers nothing.
        <div
          className={cn(
            "pointer-events-none absolute inset-x-4 top-12 z-20 flex justify-center",
            aside,
          )}
        >
          {hint}
        </div>
      ) : hint ? (
        // Over a week with deadlines on it, it floats at the bottom of what
        // you can see instead, where it covers none of them: a height-less
        // line pinned to the canvas's bottom edge, the card standing on it.
        <div
          className={cn(
            "pointer-events-none sticky bottom-0 z-20 flex h-0 items-end justify-center px-4",
            aside,
          )}
        >
          <div className="mb-4 flex w-full justify-center">{hint}</div>
        </div>
      ) : null}
    </div>
  );
}

/** `/todo`, whoever's looking. */
export function TodoPage({ anchor, day }: { anchor?: IsoDate; day?: IsoDate }) {
  const status = useAccount((s) => s.status);
  const on = useAccount((s) => s.flags.todo);
  if (status !== "loading" && !on) return <TodoOff />;
  return <TodoWorkbench status={status} anchor={anchor} day={day} />;
}

/**
 * One frame for every state, so the family bar stays mounted (with focus
 * in it) as the account and the week arrive.
 */
function TodoWorkbench({
  status,
  anchor: asked,
  day,
}: {
  status: ReturnType<typeof useAccount.getState>["status"];
  anchor?: IsoDate;
  day?: IsoDate;
}) {
  const mobile = useIsMobile();
  const { today } = useNow();
  const anchor = asked ?? today;
  const signedIn = status === "signed-in";
  const agenda = useAgenda(mobile, signedIn);
  const week = useTodoWeek(anchor, day, signedIn, agenda);
  const [width, setWidth] = useSidebarWidth();
  useTodoWorkbenchMounted();
  return (
    <Workbench
      mobile={mobile}
      before={
        signedIn ? (
          <SkipLinks
            canvasId={CANVAS_ID}
            canvasName="week"
            // A phone has no sidebar: its page leads with the composer.
            sidebarId={mobile ? undefined : TODO_SIDEBAR_PANEL_ID}
            onSidebar={toSidebar}
          />
        ) : null
      }
      bar={
        <SiteHeader
          context={
            signedIn ? (
              <TodoBarContext
                anchor={anchor}
                status={
                  <SyncLine
                    now={week.props.now}
                    ready={week.phase === "ready"}
                  />
                }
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
              : status === "loading"
                ? () => <TodoSaveDotPlaceholder />
                : undefined
          }
          status={
            signedIn ? (
              <TodoSyncButton
                hasFileItems={week.hasFileItems}
                now={week.props.now}
                ready={week.phase === "ready"}
              />
            ) : status === "loading" ? (
              <TodoSyncPlaceholder />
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
      drawer={null}
      canvas={
        signedIn ? (
          <TodoCanvas
            mobile={mobile}
            agenda={agenda}
            anchor={anchor}
            week={week}
          />
        ) : status === "signed-out" ? (
          <FrontDoor returnTo={TODO_PATH} />
        ) : null
      }
      canvasId={CANVAS_ID}
      canvasClassName={
        signedIn
          ? "scroll-thin flex flex-col overflow-y-auto overscroll-y-contain"
          : "flex flex-col"
      }
      after={
        signedIn ? (
          <>
            <Shortcuts anchor={anchor} />
            {mobile ? (
              <SyncSheet
                hasFileItems={week.hasFileItems}
                now={week.props.now}
              />
            ) : null}
          </>
        ) : null
      }
    />
  );
}
