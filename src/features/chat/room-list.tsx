import { useQueries, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { ChevronDown } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { PanelBody, PanelNote } from "~/components/panel";
import { termLabel } from "~/core/catalog/terms";
import type { ChatListCourse } from "~/core/chat";
import {
  type CourseCode,
  parseRoomId,
  type RoomId,
  type TermId,
} from "~/core/schema";
import { useAccount } from "~/features/auth/account-store";
import {
  ActionMenu,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
  ActionMenuSeparator,
  ActionMenuText,
} from "~/ui/action-menu";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { InlineError } from "~/ui/inline-error";
import { GroupHeader } from "~/ui/list-row";
import { PageHeader } from "~/ui/page-header";
import { RADIUS } from "~/ui/radius";
import { RowSkeleton } from "~/ui/skeleton";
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

// The chat list (V2.md §8.6): your courses this term, each under a tinted
// course bar with your rooms ("Everyone", "Nelson's Sections", "Section
// 0101") as rows, each with its newest message and an unread mark, like
// the scheduler's Courses tab. "Rooms from Plan A, your
// main plan ▾" says where your rooms come from and changes the main plan
// (V2 §5.5); the term is in the bar, tagged Now or Next, since Schedule is
// usually on the next one.
// It's Chat's one sidebar: opening a room never swaps it for another
// (the owner, 2026-09-28), and it only lists rooms that are yours.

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
 * height (review round 18: a room whose newest came back as nothing kept a
 * blank second line, 54px, so rows never went 50 → 36px as it came).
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
  finder = null,
}: {
  /** The open room, if any. */
  currentRoom: RoomId | null;
  go: ChatGo;
  /** What the list shows with no classes yet (the page decides, by width). */
  empty: ReactNode;
  /** The course finder over your classes, when ⌘K brought it in. */
  finder?: ReactNode;
}) {
  const status = useChatHome((s) => s.status);
  const termId = useChatHome((s) => s.termId);
  const viewing = currentRoom
    ? (parseRoomId(currentRoom)?.courseCode ?? null)
    : null;
  const list = useChatList(viewing);
  const latestIn = useLatestIn(status === "ready", termId, list);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        size="panel"
        title="Your classes"
        status={<RoomsFrom />}
        // The kit's 48px panel header, as the room's beside it and every
        // other product's: one hairline across the frame (review round 21:
        // 56px here put Chat's rule 7px under Schedule's and Plan's).
      />
      <PanelBody>
        {status === "loading" ||
        status === "idle" ||
        (status === "ready" && !latestIn) ? (
          <RowSkeleton label="Loading your classes" />
        ) : status === "error" ? (
          <InlineError
            className="px-4"
            message="We couldn't load your classes. Check your connection and try again."
            onRetry={() => void useChatHome.getState().load()}
            retryTooltip="Load your classes again"
          />
        ) : list.length === 0 || termId === null ? (
          empty
        ) : (
          <>
            {finder}
            {/* One gliding fill for every class's rooms (~/ui/glide): it
                waits over a class's heading and slides on to the next
                class's rooms, where a fill per class dropped at each
                heading and faded in again (review round 14). */}
            <div className={GLIDE_GROUP}>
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
  // Just a heading: its rooms are right under it, so there's nowhere else
  // to go (a course's other rooms aren't yours, so they aren't listed), and
  // each room carries its own unread mark. A desktop's list is the
  // sidebar's bands; a phone's page is a card per course (the hybrid's
  // shapes), its band the card's head.
  return (
    <li
      className={cn(
        "border-hairline border-b last:border-b-0 max-md:mx-3 max-md:mt-3 max-md:border-b-0 max-md:bg-panel max-md:ring-1 max-md:ring-hairline max-md:last:mb-3",
        RADIUS.denseContainerPhone,
      )}
    >
      <GroupHeader
        className={cn(
          // On the card's own fill: the page's colour here made the head a
          // band and every room under it read as filled (review round 21).
          "max-md:mt-0 max-md:border-t-0 max-md:bg-transparent",
          RADIUS.denseContainerTopPhone,
        )}
        headingLevel={3}
        title={
          <span className="block max-w-full truncate">
            <span className="ident">{courseCode}</span>
            {course ? (
              <span className="ml-2 font-normal text-muted">
                {course.title}
              </span>
            ) : null}
          </span>
        }
      />
      {course === null ? (
        <PanelNote>{courseCode} isn't in this term's catalog.</PanelNote>
      ) : (
        // Hover glides from room to room, the list's one fill.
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
 * "Rooms from Plan A, your main plan ▾": your rooms are the main plan's
 * sections (V2 §5.5), for the term in the bar beside it (tagged Now or
 * Next). With one plan it names the term instead: "Rooms from Plan A, your
 * Fall 2026 plan". With two or more, picking another here makes it the main
 * plan everywhere, with Undo.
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
  // No main schedule: the list is the rooms you've opened, and the header
  // still has its status line (review round 22: "Your classes" alone sat
  // at the band's top).
  if (!termId) return null;
  if (!main) return <span>Rooms you've opened</span>;
  const term = terms.find((t) => t.id === termId)?.name ?? termLabel(termId);
  if (plans.length < 2 || synced.settings === null)
    return (
      <IntegrationLabel product="schedule">
        Rooms from {main.name}, your {term} schedule
      </IntegrationLabel>
    );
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
          className={cn(
            "-my-1 -ml-1.5 flex h-6 max-w-full items-center gap-1.5 px-1.5 text-muted transition-colors hover:bg-hover hover:text-fg data-popup-open:bg-hover data-popup-open:text-fg max-md:-my-3 max-md:h-11",
            RADIUS.tag,
          )}
        >
          <IntegrationLabel product="schedule" className="truncate">
            Rooms from {main.name}, your main schedule
          </IntegrationLabel>
          <ChevronDown size={12} aria-hidden="true" className="shrink-0" />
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
