import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import {
  type ComponentProps,
  type ReactNode,
  type RefObject,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { PanelBody, PanelNote } from "~/components/panel";
import { termLabel } from "~/core/catalog/terms";
import {
  type ChatListCourse,
  chatListCourseCodes,
  type PastChatTerm,
  pastTermRowWords,
} from "~/core/chat";
import { mainPlanFor } from "~/core/plans/main-plan";
import {
  type CourseCode,
  type CourseColor,
  parseRoomId,
  type RoomId,
  type TermId,
} from "~/core/schema";
import { useAccount } from "~/features/auth/account-store";
import { dotStyle } from "~/features/calendar/tint";
import {
  shownCourseColors,
  useSchedulerCourses,
} from "~/features/todo/course-colors";
import { searchKeyWords } from "~/lib/shortcuts";
import {
  ActionMenu,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
  ActionMenuSeparator,
  ActionMenuText,
} from "~/ui/action-menu";
import { BAR_PICKER, Button } from "~/ui/button";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { InlineError } from "~/ui/inline-error";
import { GroupHeader, ListRow, ROW_COVER, ROW_GAP } from "~/ui/list-row";
import { PageHeader } from "~/ui/page-header";
import { RADIUS } from "~/ui/radius";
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
import { chatLatestQuery, roomJoinsQuery } from "./queries";
import { RoomContextMenu } from "./room-menu";
import { RoomLead, RoomRow } from "./room-row";
import { liveSessionFor } from "./session";
import { showNote, showUndo, useNow } from "./undo";
import { chatUnreadQuery } from "./unread-query";
import { useDraftOf } from "./unsent";

// The chat list (V2.md §8.6): your classes this term, each a group: the
// course's dot, code and title as the kit's group heading, its rooms under
// it at the code's own edge. The course is what tells one room from the
// next ("Everyone" is in every class), so it's the strongest line of its
// group (the owner, 2026-12-21). It's Chat's one sidebar: opening a room never swaps it for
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

/**
 * Brings the open room's row into view, once per room, when you came to it
 * from outside the list: a course's "View chat", a link, a notification. A
 * row you can see any of stays where it is, so a press in the list, or a
 * list you've scrolled since, never moves.
 */
function useOpenRowInView(
  root: RefObject<HTMLElement | null>,
  room: RoomId | null,
  /** The rows as drawn: a joined course's come after the rest. */
  list: readonly ChatListCourse[] | null,
): void {
  const shown = useRef<RoomId | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the row can arrive with any change to the list
  useEffect(() => {
    if (room === null) shown.current = null;
    if (room === null || room === shown.current) return;
    const row = root.current?.querySelector('[aria-current="page"]');
    const view = row?.closest("[data-panel-body]")?.getBoundingClientRect();
    // No height: a phone's list, hidden under the room.
    if (!row || !view || view.height === 0) return;
    shown.current = room;
    const { top, bottom } = row.getBoundingClientRect();
    if (bottom <= view.top || top >= view.bottom)
      row.scrollIntoView({ block: "center" });
  }, [root, room, list]);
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
  const reading = useChatHome((s) => s.reading);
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
  // Each course's color in Schedule: the same course, the same dot, in
  // every product. A dot waits (its place kept) while its color isn't known.
  const scheduler = useSchedulerCourses();
  const colors = useMemo(
    () =>
      shownCourseColors(
        list.map((c) => c.courseCode),
        scheduler,
      ),
    [list, scheduler],
  );
  const listed = latestIn && status === "ready" && list.length > 0;
  const root = useRef<HTMLDivElement>(null);
  useOpenRowInView(root, currentRoom, listed ? list : null);

  return (
    <div ref={root} className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        size="panel"
        // A past term's list says which term it is, with the way back to
        // Chat's own; nothing in it changes your rooms or main schedule.
        title={reading ? reading.name : "Your classes"}
        back={reading ? { label: "Your classes", to: "/chat" } : undefined}
        actions={
          listed && !reading ? (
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
          <>
            {empty}
            <PastTerms go={go} />
          </>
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
                    color={colors[c.courseCode]}
                    currentRoom={currentRoom}
                    go={go}
                  />
                ))}
              </ul>
            </div>
            <PastTerms go={go} />
          </>
        )}
      </PanelBody>
    </div>
  );
}

/**
 * The last rows: each past term whose rooms are read-only and still kept
 * (V2.md §8.4), "Fall 2026 · read-only until Feb 19", opening its rooms to
 * read. Only for a term you had rooms in (its main schedule's classes,
 * the courses you joined, or rooms of yours with messages), and never
 * while you're reading one.
 */
function PastTerms({ go }: { go: ChatGo }) {
  const pastTerms = useChatHome((s) => s.pastTerms);
  const reading = useChatHome((s) => s.reading);
  if (reading || pastTerms.length === 0) return null;
  return (
    // A section's gap from your classes (docs/RULES.md §6).
    <ul aria-label="Past terms" className="mt-6 pb-2 first:mt-0">
      {pastTerms.map((past) => (
        <PastTermRow key={past.termId} past={past} go={go} />
      ))}
    </ul>
  );
}

function PastTermRow({ past, go }: { past: PastChatTerm; go: ChatGo }) {
  const synced = useChatSynced();
  const follows = useChatHome((s) => s.follows[past.termId]);
  const planned = chatListCourseCodes({
    termId: past.termId,
    mainPlan: mainPlanFor(
      past.termId,
      synced.plans,
      synced.settings?.body.mainPlans ?? {},
    ),
    follows: follows ?? [],
    unread: [],
  });
  // Rooms of yours with messages, asked once, only when your plans and
  // joins don't already say you had rooms that term: its counts don't move.
  const { data: rooms } = useQuery({
    ...chatUnreadQuery(past.termId),
    enabled: planned.length === 0,
    staleTime: Number.POSITIVE_INFINITY,
    refetchInterval: false,
  });
  if (planned.length === 0 && !rooms?.length) return null;
  return (
    // A term, not a room: it starts where a class's heading does. The whole
    // row's a target, 44px on a phone, with the chevron of a place you go.
    <ListRow
      as="li"
      trail={<ChevronRight aria-hidden="true" className="size-4 text-faint" />}
      className="relative hover:bg-hover has-[.row-cover:active]:bg-hover max-md:min-h-11"
    >
      <button
        type="button"
        onClick={() => go({ term: past.termId })}
        className={cn(
          ROW_COVER,
          "block w-full min-w-0 truncate text-left text-muted",
        )}
      >
        <span className="text-fg">{past.name}</span>
        {pastTermRowWords(past).slice(past.name.length)}
      </button>
    </ListRow>
  );
}

/** Your classes didn't load: where they'd be, with the one way on. */
export function ClassesFailed() {
  return (
    <InlineError
      centered
      message="We couldn't load your classes. Check your connection and try again."
      onRetry={() =>
        void useChatHome
          .getState()
          .load(useChatHome.getState().reading?.termId ?? null)
      }
      retryTooltip="Load your classes again"
    />
  );
}

/** The list on its way: two classes of rooms, at the rows' own sizes. */
export function RoomListSkeleton() {
  return (
    <div role="status" aria-label="Loading your classes">
      {[0, 1].map((group) => (
        <div key={group} aria-hidden="true" className={GROUP_GAP}>
          <div className="flex h-(--band-height) items-center px-4">
            <Skeleton className="h-3 w-40" />
          </div>
          {["w-20", "w-36", "w-24"].map((width) => (
            <div
              key={width}
              className={cn("h-9 items-center max-md:h-11", ROOM_EDGE, ROW_GAP)}
            >
              <RoomLead />
              <Skeleton className={cn("h-3", width)} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * Between one class's rooms and the next class's heading: a section's 24px
 * (docs/RULES.md §6), more than a row is from the next, so a class reads as
 * one thing. A phone's taller band (44px) brings 12px of that with it.
 */
const GROUP_GAP = "mt-6 first:mt-0 max-md:mt-3";

/**
 * What isn't a room row but sits where one would (a loading bar, a note):
 * the panel's 16px gutter, then the dot's place and its gap (`RoomLead`),
 * so its words start at the code's edge too.
 */
const ROOM_EDGE = "flex gap-3 px-4";

function CourseGroup({
  termId,
  entry,
  color,
  currentRoom,
  go,
}: {
  termId: TermId;
  entry: ChatListCourse;
  /** The course's color in Schedule; undefined while it isn't known. */
  color: CourseColor | undefined;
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
    <li className={GROUP_GAP}>
      <GroupHeader
        headingLevel={3}
        title={
          <WithTooltip
            wordless
            label={course ? `${courseCode} ${course.title}` : courseCode}
          >
            <span className="block truncate">
              {/* The row's own lead and gap (8px, then 12px), so the code
                  and the rooms under it share an edge. */}
              <span
                aria-hidden="true"
                data-course-dot=""
                className={cn(
                  "mr-3 inline-block size-2 align-[0.05em]",
                  RADIUS.dot,
                )}
                style={color ? dotStyle(color) : undefined}
              />
              <span className="ident">{courseCode}</span>
              {course ? (
                <span className="ml-2 font-normal text-muted">
                  {course.title}
                </span>
              ) : null}
            </span>
          </WithTooltip>
        }
      />
      {course === null ? (
        <PanelNote className="py-1">
          <span className="flex gap-3">
            <RoomLead />
            <span>{courseCode} isn't in this term's catalog.</span>
          </span>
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
              <DraftedRow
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

/** A room's row, with what you've typed there and not sent. */
function DraftedRow(props: ComponentProps<typeof RoomRow>) {
  const { room, current = false } = props;
  const draft = useDraftOf(room.id, current);
  const queryClient = useQueryClient();
  // What the room draws at once, on its way before the press ends.
  const load = () => {
    liveSessionFor(room.courseCode)?.load(room.id);
    void queryClient.prefetchQuery(roomJoinsQuery(room));
  };
  return <RoomRow {...props} draft={draft} onIntent={load} />;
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
        const back = () =>
          void useChatHome
            .getState()
            .setMainPlan(before)
            .then((undone) => {
              if (!undone)
                showNote("We couldn't change your main schedule back.", back);
            });
        showUndo(
          `${next.name} is your main schedule for ${term}`,
          back,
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
          <IntegrationLabel product="schedule" className="truncate">
            {main.name}
          </IntegrationLabel>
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
