import { useQueries, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { ChevronDown, Search } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Mark } from "~/components/brand/mark";
import { PanelBody, PanelNote, SectionHeader } from "~/components/panel";
import { termLabel } from "~/core/catalog/terms";
import type { ChatListCourse } from "~/core/chat";
import {
  type CourseCode,
  parseRoomId,
  type RoomId,
  type TermId,
} from "~/core/schema";
import { useAccount } from "~/features/auth/account-store";
import { searchKeyWords } from "~/lib/shortcuts";
import {
  ActionMenu,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
  ActionMenuSeparator,
  ActionMenuText,
} from "~/ui/action-menu";
import { BAR_PICKER, Button } from "~/ui/button";
import { EmptyState } from "~/ui/empty-state";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { ROW_GAP } from "~/ui/list-row";
import { PageHeader } from "~/ui/page-header";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import {
  chatListOf,
  termPlans,
  useChatHome,
  useChatSynced,
  useChatUnread,
  useCourseLatest,
  useMainPlan,
} from "./chat-home";
import type { ChatGo } from "./nav";
import { chatLatestQuery } from "./queries";
import { RoomContextMenu } from "./room-menu";
import { RoomRow } from "./room-row";
import { showNote, showUndo, useNow } from "./undo";
import { chatUnreadQuery } from "./unread-query";

// The chat list (V2.md §8.6): your classes this term, each a section label
// over its rooms. It's Chat's one sidebar: opening a room never swaps it for
// another (the owner, 2026-09-28), and it only lists rooms that are yours.

/**
 * Your classes this term and their rooms, as the list shows them, with the
 * course whose room is open last if it isn't one of yours.
 */
export function useChatList(
  viewing: CourseCode | null = null,
): ChatListCourse[] {
  const termId = useChatHome((s) => s.termId);
  const synced = useChatSynced();
  const unread = useChatUnread();
  const courses = useChatHome((s) => s.courses);
  const follows = useChatHome((s) => s.follows);
  const mutes = useChatHome((s) => s.mutes);
  return useMemo(
    () =>
      chatListOf({ termId, synced, unread, courses, follows, mutes }, viewing),
    [termId, synced, unread, courses, follows, mutes, viewing],
  );
}

/** The longest the list waits for its rooms' newest messages. */
const LATEST_WAIT_MS = 2000;

/**
 * Whether every listed course's newest messages have answered (or failed),
 * or `LATEST_WAIT_MS` has passed: the list draws then, each row its final
 * height, so none shrinks when its newest comes back as nothing.
 */
function useLatestIn(
  ready: boolean,
  termId: TermId | null,
  list: readonly ChatListCourse[],
): boolean {
  const unread = useChatUnread();
  // Which courses have rooms with messages comes from the unread counts:
  // until they're in, no ask is enabled and none can have answered.
  const counted = useQuery({
    ...chatUnreadQuery(termId),
    enabled: false,
  });
  const countsIn = counted.dataUpdatedAt > 0 || counted.isError;
  const results = useQueries({
    queries: list.map(({ courseCode }) => ({
      ...chatLatestQuery(termId ?? ("" as TermId), courseCode),
      enabled:
        termId !== null && unread.some((r) => r.courseCode === courseCode),
    })),
  });
  // Each has answered once: a later ask (a message landing) never takes
  // the list away again.
  const answered =
    ready &&
    countsIn &&
    results.every(
      (r) => r.fetchStatus === "idle" || r.dataUpdatedAt > 0 || r.isError,
    );
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!ready || answered) return;
    const timer = setTimeout(() => setWaited(true), LATEST_WAIT_MS);
    return () => clearTimeout(timer);
  }, [ready, answered]);
  const [drawn, setDrawn] = useState(false);
  if ((answered || waited) && !drawn) setDrawn(true);
  return drawn || answered || (ready && waited);
}

export function RoomList({
  currentRoom,
  go,
  empty,
  failedBeside = false,
  finder = null,
  onFind,
}: {
  /** The open room, if any. */
  currentRoom: RoomId | null;
  go: ChatGo;
  /** What the list shows with no classes yet (the page decides, by width). */
  empty: ReactNode;
  /** The pane beside the list says it failed, so the list doesn't. */
  failedBeside?: boolean;
  /** The course finder over your classes, when it's been asked for. */
  finder?: ReactNode;
  /** Brings the finder in, or puts it away. */
  onFind: () => void;
}) {
  const status = useChatHome((s) => s.status);
  const termId = useChatHome((s) => s.termId);
  const viewing = currentRoom
    ? (parseRoomId(currentRoom)?.courseCode ?? null)
    : null;
  const own = useChatList();
  const withOpen = useChatList(viewing);
  // An open course that isn't yours and has no chat is the pane's to
  // explain; it isn't one of your classes.
  const list = useMemo(
    () =>
      withOpen.filter(
        (c) =>
          c.course !== null || own.some((o) => o.courseCode === c.courseCode),
      ),
    [withOpen, own],
  );
  const latestIn = useLatestIn(status === "ready", termId, list);
  const listed = latestIn && status === "ready" && list.length > 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        size="panel"
        inline
        title="Your classes"
        actions={
          listed ? (
            <>
              <RoomsFrom />
              <WithTooltip label="Find a course" shortcut={searchKeyWords()}>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Find a course"
                  aria-expanded={finder !== null}
                  className="-mr-1.5"
                  onClick={onFind}
                >
                  <Search />
                </Button>
              </WithTooltip>
            </>
          ) : null
        }
      />
      <PanelBody className="flex flex-col">
        {status === "loading" ||
        status === "idle" ||
        (status === "ready" && !latestIn) ? (
          <RoomListSkeleton />
        ) : status === "error" ? (
          failedBeside ? null : (
            <ClassesFailed />
          )
        ) : list.length === 0 || termId === null ? (
          empty
        ) : (
          <>
            {finder}
            {/* One gliding fill for every class's rooms (~/ui/glide). */}
            <div className={cn(GLIDE_GROUP, "pb-2")}>
              <GlideFill />
              <ul aria-label="Your classes">
                {list.map((c) => (
                  <CourseGroup
                    key={c.courseCode}
                    termId={termId}
                    entry={c}
                    currentRoom={currentRoom}
                    go={go}
                  />
                ))}
              </ul>
            </div>
          </>
        )}
      </PanelBody>
    </div>
  );
}

/** Your classes didn't load: where they'd be, with the one way on. */
export function ClassesFailed() {
  return (
    <div role="status" className="m-auto px-4 py-8">
      <EmptyState
        mark={<Mark id="chat" size={40} />}
        title="We couldn't load your classes"
        line="Check your connection and try again."
        primary={{
          label: "Try again",
          onClick: () => void useChatHome.getState().load(),
        }}
      />
    </div>
  );
}

/** The list on its way: two classes of rooms, at the rows' own sizes. */
export function RoomListSkeleton() {
  return (
    <div role="status" aria-label="Loading your classes">
      {[0, 1].map((group) => (
        <div key={group} aria-hidden="true" className="mt-4 first:mt-0">
          <div className="flex h-(--band-height) items-center px-4">
            <Skeleton className="h-3 w-32" />
          </div>
          {["w-20", "w-36", "w-24"].map((width) => (
            <div
              key={width}
              className={cn("flex h-9 items-center px-4 max-md:h-11", ROW_GAP)}
            >
              <Skeleton className={cn("h-3", width)} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function CourseGroup({
  termId,
  entry,
  currentRoom,
  go,
}: {
  termId: TermId;
  entry: ChatListCourse;
  currentRoom: RoomId | null;
  go: ChatGo;
}) {
  const { courseCode, course, rooms } = entry;
  // Each room's newest message, the row's second line.
  const unread = useChatUnread();
  const rows = useMemo(
    () => unread.filter((r) => r.courseCode === courseCode),
    [unread, courseCode],
  );
  const latest = useCourseLatest(termId, courseCode, rows);
  const you = useAccount((s) => s.user?.id ?? null);
  const now = new Date(useNow()).toISOString();
  return (
    <li className="group/course">
      <SectionHeader
        className="group-first/course:mt-0"
        title={
          <WithTooltip
            wordless
            label={course ? `${courseCode} ${course.title}` : courseCode}
          >
            <span className="block truncate">
              <span className="ident">{courseCode}</span>
              {course ? (
                <span className="ml-2 font-normal">{course.title}</span>
              ) : null}
            </span>
          </WithTooltip>
        }
      />
      {course === null ? (
        <PanelNote className="py-1">
          {courseCode} isn't in this term's catalog.
        </PanelNote>
      ) : (
        <div>
          {rooms.map((r) => (
            <RoomContextMenu
              key={r.room.id}
              courseCode={courseCode}
              room={r.room}
              unread={r.muted ? 0 : r.unread}
            >
              <RoomRow
                room={r.room}
                // Undefined while the newest messages are on their way;
                // null once they've come without one for this room.
                latest={latest ? (latest[r.room.id] ?? null) : undefined}
                lastMessageAt={r.lastMessageAt}
                you={you}
                now={now}
                unread={r.unread}
                muted={r.muted}
                current={r.room.id === currentRoom}
                onOpen={() => go({ course: courseCode, room: r.room.id })}
              />
            </RoomContextMenu>
          ))}
        </div>
      )}
    </li>
  );
}

/**
 * Which schedule your rooms come from, where there's a choice: your rooms
 * are the main schedule's sections (V2 §5.5), and picking another here makes
 * it the main one everywhere, with Undo. With one schedule there's nothing
 * to pick, so nothing shows.
 */
function RoomsFrom() {
  const termId = useChatHome((s) => s.termId);
  const terms = useChatHome((s) => s.terms);
  const synced = useChatSynced();
  const plans = useMemo(
    () => termPlans(synced.plans, termId),
    [synced, termId],
  );
  const main = useMainPlan();
  if (!termId || !main) return null;
  const term = terms.find((t) => t.id === termId)?.name ?? termLabel(termId);
  if (plans.length < 2 || synced.settings === null) return null;
  const pick = (planId: string) => {
    const before = main.id;
    const next = plans.find((p) => p.id === planId);
    if (!next || planId === before) return;
    void useChatHome
      .getState()
      .setMainPlan(planId)
      .then((ok) => {
        if (!ok)
          return showNote("We couldn't change your main schedule.", () =>
            pick(planId),
          );
        showUndo(
          `${next.name} is your main schedule for ${term}`,
          () => void useChatHome.getState().setMainPlan(before),
          undefined,
          "Schedule, Plan, Todo and your calendar use it now.",
        );
      });
  };
  return (
    <ActionMenu
      title={`${term} · your main schedule`}
      tooltip={`Your rooms come from your main schedule for ${term}. Pick another to change it everywhere.`}
      className="w-[280px]"
      trigger={
        <button
          type="button"
          aria-label={`Rooms from ${main.name}, your main schedule`}
          className={cn(BAR_PICKER, "max-md:hit")}
        >
          <span className="truncate">{main.name}</span>
          <ChevronDown data-icon="inline-end" aria-hidden="true" />
        </button>
      }
    >
      <ActionMenuRadioGroup
        label={`${term} · your main schedule`}
        value={main.id}
        onValueChange={pick}
      >
        {plans.map((p) => (
          <ActionMenuRadioItem key={p.id} value={p.id}>
            {p.name}
          </ActionMenuRadioItem>
        ))}
      </ActionMenuRadioGroup>
      <ActionMenuSeparator />
      <ActionMenuText>
        Picking one makes it your main schedule everywhere: Schedule, Plan, Todo
        and your calendar too.
      </ActionMenuText>
    </ActionMenu>
  );
}
