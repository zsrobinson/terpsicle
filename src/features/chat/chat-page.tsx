import { useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { Mark } from "~/components/brand/mark";
import { PageBar } from "~/components/page-bar";
import { SidebarResizeHandle } from "~/components/workbench/sidebar-resize";
import {
  canReadRoom,
  chatListUnread,
  chatPath,
  latestRoom,
  type PastChatTerm,
  roomIdFromSlug,
  roomsForCourse,
  sectionsInPlans,
} from "~/core/chat";
import { SCHEDULE_PATH } from "~/core/routing";
import {
  type Course,
  type CourseCode,
  courseRoomId,
  type Plan,
  parseRoomId,
  type RoomId,
  RoomIdSchema,
  type TermId,
} from "~/core/schema";
import { chatTabTitle } from "~/core/seo/tab-title";
import { useAccount } from "~/features/auth/account-store";
import { useLiveTitle } from "~/hooks/use-live-title";
import { useIsMobile } from "~/hooks/use-media-query";
import { useSidebarWidth } from "~/hooks/use-sidebar-width";
import { bootSignedIn, bootSignedOut } from "~/lib/boot-hints";
import { CHAT_LAST_ROOM_KEY } from "~/lib/chat-device-keys";
import { useSearchKey } from "~/lib/shortcuts";
import { EmptyState } from "~/ui/empty-state";
import { InlineError } from "~/ui/inline-error";
import { type BackTo, PageHeader } from "~/ui/page-header";
import { ProductPage } from "~/ui/product-page";
import {
  connectChatData,
  currentChatList,
  useChatHome,
  useChatReads,
  useChatSynced,
} from "./chat-home";
import { followCourse } from "./chat-mutations";
import { CourseFinder, type FinderFocus, NOT_ASKED } from "./course-finder";
import { useCourseSessions } from "./live-list";
import type { ChatGo, ChatView } from "./nav";
import { BACK_TO_LIST, RoomBar } from "./room-bar";
import {
  ClassesFailed,
  RoomList,
  RoomListSkeleton,
  useChatList,
} from "./room-list";
import { everyoneRoom, RoomMoment, RoomSkeleton, RoomView } from "./room-view";
import { useRoomViewport } from "./room-viewport";
import { type CourseChatSession, useSessionSnapshot } from "./session";
import { ChatClosed, SignInMoment } from "./sign-in-moment";
import { ChatTermLabel } from "./term-label";

// Terpsicle Chat (`/chat`, V2.md §8.6), the kit's "full" page: a tool with
// panes under the family bar. Signed out, it's the front door; signed in,
// the list of your classes and their rooms beside the room you're in, with
// the term in the bar. Chat has one term, the one in session (or between
// terms the next to start): no switching, and no joining another term's
// chat (owner, 2026-09-29). The list is the one sidebar and stays put: opening a
// room fills the pane beside it (the owner, 2026-09-28: it mustn't feel like
// a new sidebar). On a phone (SPEC §2) one thing at a time: the room pushes
// in over the list (the router's view transition), which stays mounted
// underneath, so Back pops to it where you left it. A room is a path,
// `/chat/<COURSE>/<room>` (~/core/chat/room-paths). Everything is plain
// text and tokens; there are no sparkles anywhere in Chat.

/** The list's id: the resize handle controls it. */
const CHAT_LIST_ID = "chat-list";

function readLastRoom(): RoomId | null {
  try {
    const parsed = RoomIdSchema.safeParse(
      localStorage.getItem(CHAT_LAST_ROOM_KEY),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function writeLastRoom(room: RoomId): void {
  try {
    localStorage.setItem(CHAT_LAST_ROOM_KEY, room);
  } catch {
    // Storage full or blocked: `/chat` opens the newest room instead.
  }
}

export function ChatPage({ view, go }: { view: ChatView; go: ChatGo }) {
  const status = useAccount((s) => s.status);
  const chat = useAccount((s) => s.flags.chat);
  const app = status === "signed-in" && chat !== "off";
  // Where this browser was last signed out, the front door while the account
  // answers: the one the Worker drew (~/features/site/first-visit).
  const loading = status === "loading" && !bootSignedOut();
  const fitted = app || loading;
  const root = useRef<HTMLDivElement>(null);
  // Only a phone's open room is pinned (below): a desktop and the phone's
  // list leave the page as it is.
  const phone = useIsMobile();
  useRoomViewport(root, fitted && phone && view.course !== undefined);
  return (
    <div
      ref={root}
      // The app fits the screen, like the workbench: its page never scrolls
      // or rubber-bands, only its panes do (styles.css).
      data-app-shell={fitted ? "" : undefined}
      className={cn(
        "flex flex-1 flex-col",
        // The app's panes scroll inside; the front door scrolls as a page.
        fitted && "min-h-0",
        // On a phone an open room's header is the page's one bar (RoomBar):
        // the frame's gives way to it (~/features/site/app-frame), and the
        // room is pinned to what the keyboard leaves visible,
        // so the browser has no page to scroll to the field (./room-viewport).
        "max-md:has-[[data-room-bar]]:fixed max-md:has-[[data-room-bar]]:inset-x-0 max-md:has-[[data-room-bar]]:top-[var(--room-top,0px)] max-md:has-[[data-room-bar]]:h-[var(--room-height,100dvh)]",
      )}
    >
      <PageBar
        // While the account answers, a browser signed in last time draws
        // the signed-in bar from the first frame (~/lib/boot-hints), rather
        // than a bare bar that changes when it answers.
        context={app || (loading && bootSignedIn()) ? <ChatTermLabel /> : null}
      />
      {loading ? (
        <ProductPage width="full" className="flex-row">
          {/* Nothing for a browser that wasn't signed in last time: what's
              next is the front door, not a list of rooms. */}
          {bootSignedIn() ? (
            <>
              {/* A phone opening a room's link: the room, never the list. */}
              {view.course ? (
                <div className="flex min-w-0 flex-1 flex-col md:hidden">
                  <RoomSkeleton back={BACK_TO_LIST} />
                </div>
              ) : null}
              <div
                className={cn(
                  "flex min-w-0 flex-col md:w-sidebar md:shrink-0 md:border-hairline md:border-r",
                  view.course ? "max-md:hidden" : "max-md:flex-1",
                )}
              >
                <PageHeader size="panel" title="Your classes" />
                <RoomListSkeleton />
              </div>
              <div className="flex min-w-0 flex-1 flex-col max-md:hidden">
                <RoomSkeleton />
              </div>
            </>
          ) : null}
        </ProductPage>
      ) : status !== "loading" && chat === "off" ? (
        <ChatClosed />
      ) : status !== "signed-in" ? (
        <SignInMoment returnTo={chatPath(view)} course={view.course} />
      ) : (
        <ChatApp view={view} go={go} />
      )}
    </div>
  );
}

function ChatApp({ view, go: goTo }: { view: ChatView; go: ChatGo }) {
  const mobile = useIsMobile();
  const termId = useChatHome((s) => s.termId);
  const homeStatus = useChatHome((s) => s.status);
  const reading = useChatHome((s) => s.reading);
  const pastTerms = useChatHome((s) => s.pastTerms);
  // Each "Find a course" focuses the finder (and, on a phone, shows it).
  const [finding, setFinding] = useState(NOT_ASKED);

  // Chat's term is today's, whatever the link says, unless the link names
  // a past term whose rooms are still kept: that one's read. Loaded once,
  // and again only to go between the two. Published files go through the
  // page's query client, shared with the other products.
  const queryClient = useQueryClient();
  const loaded = useRef(false);
  /** The past term last asked for (null is Chat's own). */
  const triedTerm = useRef<TermId | null>(null);
  const asked = view.term ?? null;
  const askedPast = asked !== null && pastTerms.some((t) => t.termId === asked);
  useEffect(() => {
    if (!loaded.current) {
      loaded.current = true;
      connectChatData(queryClient);
      void useChatHome.getState().load(asked);
      return;
    }
    if (homeStatus === "loading") return;
    const wanted = askedPast ? asked : null;
    // One that failed waits for Try again, not for the next render.
    if (homeStatus === "error" && triedTerm.current === wanted) return;
    triedTerm.current = wanted;
    if (wanted !== (reading?.termId ?? null))
      void useChatHome.getState().load(wanted);
  }, [queryClient, asked, askedPast, homeStatus, reading]);
  // On the way between Chat's term and a past one: nothing opens until
  // the term on screen is the one the link names.
  const switching = askedPast ? termId !== asked : reading !== null;
  // In a past term every link keeps naming it, so you stay there to read.
  const readingTerm = reading?.termId;
  const go: ChatGo = useCallback(
    (next, ...options) =>
      goTo(readingTerm ? { ...next, term: readingTerm } : next, ...options),
    [goTo, readingTerm],
  );
  // Your plans as the page opens, and the unread counts every minute while
  // it's on screen (V2 §8.3: one D1 query that wakes no room), which the
  // course sockets keep current in between.
  useChatReads();

  // A link to another term's chat (an older one, a term still to come, or
  // one whose rooms are gone) opens the list: nothing joins or opens there.
  // A past term whose rooms are still kept opens, to read.
  const otherTerm =
    view.term !== undefined &&
    homeStatus === "ready" &&
    termId !== null &&
    view.term !== termId &&
    !askedPast;
  // One naming Chat's own term needn't say so: the link drops it.
  const sameTerm =
    view.term !== undefined && view.term === termId && reading === null;
  const viewCourse = view.course;
  const viewRoom = view.room;
  const viewMessage = view.message;
  const viewJoin = view.join;
  useEffect(() => {
    if (otherTerm) goTo({}, { replace: true });
    else if (sameTerm && termId && viewCourse && !viewJoin) {
      const id = roomIdFromSlug(termId, viewCourse, viewRoom ?? "everyone");
      if (id)
        go(
          { room: id, ...(viewMessage ? { message: viewMessage } : {}) },
          { replace: true },
        );
    }
  }, [
    otherTerm,
    sameTerm,
    termId,
    viewCourse,
    viewRoom,
    viewMessage,
    viewJoin,
    go,
    goTo,
  ]);

  // "Join CMSC351 chat" from the scheduler: follow once signed in, then open its course room.
  const joined = useRef(false);
  useEffect(() => {
    if (!view.join || !view.course || homeStatus !== "ready" || !termId) return;
    if (otherTerm || reading || joined.current) return;
    joined.current = true;
    const course = view.course;
    void (async () => {
      const inList = currentChatList().some((c) => c.courseCode === course);
      if (!inList) await followCourse(course);
      go({ room: `${termId}:${course}` }, { replace: true });
    })();
  }, [view.join, view.course, homeStatus, termId, otherTerm, reading, go]);

  // The room the path names in the term on screen.
  const room =
    view.course && termId && !otherTerm && !switching && !view.join
      ? roomIdFromSlug(termId, view.course, view.room ?? "everyone")
      : null;
  const course: CourseCode | null = room
    ? (parseRoomId(room)?.courseCode ?? null)
    : null;

  // Esc walks back out of a room. On a phone that's to the list; on a
  // desktop the list is beside it and a room is always open, so it's to the
  // room's row there.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, [role=menu], [role=dialog]"))
        return;
      if (!room) return;
      if (mobile) go({});
      else
        document
          .querySelector<HTMLElement>(`#${CHAT_LIST_ID} [aria-current="page"]`)
          ?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [room, go, mobile]);

  // The room you're in is the one `/chat` opens next time (a past term's
  // isn't: `/chat` is Chat's term).
  useEffect(() => {
    if (room && !reading) writeLastRoom(room);
  }, [room, reading]);

  const list = useChatList();
  const unread = chatListUnread(list);
  // The room's course, and how many messages wait.
  useLiveTitle(chatTabTitle(course, unread));

  const noClasses = homeStatus === "ready" && list.length === 0;

  // On a desktop the room's pane is never blank (docs/PRODUCT-MODEL.md §3):
  // `/chat` opens the room you were last in, or the newest, in place of the
  // list's own path, so Back skips it. On the way to a past term or back
  // the list is still the one you're leaving: opening its room would undo
  // the press that got you here.
  const toOpen =
    !mobile &&
    !view.course &&
    !view.join &&
    !switching &&
    homeStatus === "ready"
      ? latestRoom(list, readLastRoom())
      : null;
  useEffect(() => {
    if (toOpen) go({ room: toOpen }, { replace: true });
  }, [toOpen, go]);
  // Every course's socket, the open room's first.
  const opens = course ?? (toOpen ? parseRoomId(toOpen)?.courseCode : null);
  const listed = list
    .filter((c) => c.rooms.length > 0)
    .map((c) => c.courseCode)
    .join(" ");
  const courses = useChatHome((s) => s.courses);
  const { plans } = useChatSynced();
  const follows = useMemo(() => {
    const codes = new Set(listed ? listed.split(" ") : []);
    return new Map(
      termId
        ? [...new Set([...(opens ? [opens] : []), ...codes])].map((code) => [
            code,
            readableRooms(termId, code, courses.get(code) ?? null, plans),
          ])
        : [],
    );
  }, [termId, opens, listed, courses, plans]);
  const sessions = useCourseSessions(termId, follows);
  // A message in the room on screen is read as it lands, while you can see it.
  useEffect(() => {
    const { setViewing } = useChatHome.getState();
    const look = () =>
      setViewing(document.visibilityState === "visible" ? room : null);
    look();
    document.addEventListener("visibilitychange", look);
    return () => {
      document.removeEventListener("visibilitychange", look);
      setViewing(null);
    };
  }, [room]);
  const findCourse = (replace = false) =>
    setFinding((was) => ({ seq: was.seq + 1, replace }));

  // No classes yet: on a desktop the list holds the finder and the room's
  // pane says what Chat is; on a phone the list is the only pane, so it
  // says it there, and "Find a course" swaps the finder in.
  const empty = mobile ? (
    finding.seq > 0 ? (
      <CourseFinder go={go} focus={finding} />
    ) : (
      <div className="m-auto px-4 py-8">
        <NoClasses onFind={() => findCourse()} />
      </div>
    )
  ) : (
    // The pane beside it says what Chat is; the list holds the finder.
    <CourseFinder go={go} focus={finding} />
  );

  // A room's link before the term is known, which says what room it names.
  const opening =
    view.course !== undefined &&
    !view.join &&
    termId === null &&
    homeStatus !== "error";
  // On a phone the open room covers the list, which stays mounted (hidden)
  // so its scroll and loaded rooms are there when you come back.
  const listHidden = mobile && (room !== null || opening);
  // Nothing slides as the page first paints, list or room: only once you've
  // gone from one to the other.
  const [firstRoom, setFirstRoom] = useState<RoomId | null>();
  const [moved, setMoved] = useState(false);
  if (firstRoom === undefined) {
    // A room's link names no room until the term is known.
    if (termId !== null) setFirstRoom(room);
  } else if (!moved && room !== firstRoom) setMoved(true);

  // Chat's search (⌘K, or the list header's magnifier): the course finder,
  // focused. With no classes it's the list's own; with classes it comes in
  // above them, until another room opens.
  const [topFinder, setTopFinder] = useState<{
    at: RoomId | null;
    focus: FinderFocus;
  } | null>(null);
  useSearchKey(() => {
    // A past term's list is for reading what's there: no finding courses.
    if (homeStatus !== "ready" || listHidden || reading) return false;
    if (noClasses) findCourse(true);
    else
      setTopFinder((was) => ({
        at: room,
        focus: { seq: (was?.focus.seq ?? 0) + 1, replace: true },
      }));
    return true;
  });
  const finderShown = topFinder !== null && topFinder.at === room && !noClasses;
  const finder = finderShown ? (
    <CourseFinder go={go} focus={topFinder.focus} />
  ) : null;
  const toggleFinder = () =>
    setTopFinder((was) =>
      finderShown
        ? null
        : {
            at: room,
            focus: { seq: (was?.focus.seq ?? 0) + 1, replace: false },
          },
    );
  const [listWidth, setListWidth] = useSidebarWidth();
  // With no classes and no room, the room's pane says so, and the list
  // beside it keeps its place, empty.
  const failed = homeStatus === "error" && !mobile && room === null;

  return (
    <ProductPage width="full" className="flex-row">
      {/* The page's one h1: the panes' headers say where you are. */}
      <PageHeader title="Chat" className="sr-only" />
      <nav
        id={CHAT_LIST_ID}
        // What's left of the sheet is the canvas (styles.css, toasts).
        data-sheet-side={mobile ? undefined : ""}
        aria-label="Rooms"
        hidden={listHidden}
        // Its slide back in is for browsers without typed view transitions;
        // elsewhere the pop draws it (src/styles/transitions.css).
        data-vt-fallback={mobile ? "" : undefined}
        className={cn(
          // min-w-0: a long newest message truncates, never widens the list.
          "flex min-h-0 min-w-0 flex-col",
          mobile
            ? cn(
                "flex-1",
                moved &&
                  "slide-in-from-left-8 animate-in duration-(--dur-pop-back) ease-sheet",
              )
            : "relative w-sidebar shrink-0 border-hairline border-r",
        )}
      >
        <RoomList
          currentRoom={room}
          go={go}
          empty={empty}
          failedBeside={failed}
          finder={finder}
          onFind={toggleFinder}
        />
        {/* Resized like Schedule's and Plan's sidebars, to the same width. */}
        {mobile || listWidth === null ? null : (
          <SidebarResizeHandle
            controls={CHAT_LIST_ID}
            width={listWidth}
            onWidth={setListWidth}
          />
        )}
      </nav>
      {room && course && termId ? (
        <CourseRoom
          key={course}
          termId={termId}
          courseCode={course}
          roomId={room}
          view={view}
          go={go}
          mobile={mobile}
          slides={moved}
          reading={reading}
          session={sessions.get(course) ?? null}
          // Yours, and the counts say nobody has written there.
          empty={list.some((c) =>
            c.rooms.some((r) => r.room.id === room && r.lastMessageAt === null),
          )}
        />
      ) : mobile ? (
        opening ? (
          <div className="flex min-w-0 flex-1 flex-col">
            <RoomSkeleton back={BACK_TO_LIST} />
          </div>
        ) : null
      ) : (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
          {noClasses ? (
            <div className="m-auto px-4 py-8">
              <NoClasses />
            </div>
          ) : failed ? (
            <ClassesFailed />
          ) : (
            // A room opens here once the list is in: its shape, meanwhile.
            <RoomSkeleton />
          )}
        </div>
      )}
    </ProductPage>
  );
}

/**
 * Chat's first visit, with no classes in a main plan this term yet
 * (docs/PRODUCT-MODEL.md §3, `/chat`): your rooms come from your schedule,
 * so that's the filled way in. On a phone, finding any course's room is the
 * outline one under it; a desktop has the finder on screen in the list.
 */
function NoClasses({ onFind }: { onFind?: () => void }) {
  const term = useChatHome((s) => s.terms.find((t) => t.id === s.termId)?.name);
  return (
    <EmptyState
      mark={<Mark id="chat" size={40} />}
      title={term ? `No ${term} classes yet` : "No classes yet"}
      line="Each class on your schedule gets a chat room here. Add yours, or find any course to see its room."
      primary={{
        label: <IntegrationLabel product="schedule" />,
        hint: "Add classes to a schedule",
        to: SCHEDULE_PATH,
      }}
      secondary={
        onFind && {
          label: "Find a course",
          icon: <Search aria-hidden="true" />,
          hint: "Search every course this term",
          onClick: onFind,
        }
      }
    />
  );
}

/**
 * Every room of a course you can read, which its one socket follows; its
 * room for everyone until the catalog says which others there are.
 */
function readableRooms(
  termId: TermId,
  courseCode: CourseCode,
  course: Course | null,
  plans: readonly Plan[],
): RoomId[] {
  const everyone = courseRoomId(termId, courseCode);
  if (!course) return [everyone];
  const tree = roomsForCourse(termId, course);
  const mine = sectionsInPlans(termId, courseCode, plans);
  const rooms = tree.rooms.filter((r) => canReadRoom(tree, r.id, mine));
  return rooms.length > 0 ? rooms.map((r) => r.id) : [everyone];
}

/** A room, on its course's session. */
function CourseRoom({
  termId,
  courseCode,
  roomId,
  view,
  go,
  mobile,
  slides,
  reading,
  session,
  empty,
}: {
  termId: string;
  courseCode: CourseCode;
  roomId: RoomId;
  view: ChatView;
  go: ChatGo;
  mobile: boolean;
  /** You came to it from the list, rather than by its link. */
  slides: boolean;
  /** The past term on screen, read-only; null on Chat's term. */
  reading: PastChatTerm | null;
  /** The course's session; null for the moment before it opens. */
  session: CourseChatSession | null;
  /** The list already says nobody has written here. */
  empty: boolean;
}) {
  const course = useChatHome((s) => s.courses.get(courseCode) ?? null);
  const [missing, setMissing] = useState<"no-course" | "failed" | null>(null);
  useEffect(() => {
    if (course || missing) return;
    let live = true;
    useChatHome
      .getState()
      .ensureCourse(courseCode)
      .then(
        (found) => {
          if (live && !found) setMissing("no-course");
        },
        () => {
          if (live) setMissing("failed");
        },
      );
    return () => {
      live = false;
    };
  }, [course, courseCode, missing]);
  const tree = course ? roomsForCourse(termId, course) : null;
  const snapshot = useSessionSnapshot(session);
  const room = tree?.byId.get(roomId) ?? null;

  // Reading a room clears its count in the list too.
  const onSeen = useCallback(() => {
    session?.read(roomId);
    useChatHome.getState().markRead(roomId);
  }, [session, roomId]);

  // A link's message, once shown, leaves the address: a reload or Back
  // doesn't jump again.
  const onMessageShown = useCallback(
    () => go({ room: roomId }, { replace: true }),
    [go, roomId],
  );

  // A phone pushes the room in over the list and pops it back off, with the
  // router's view transitions (src/styles/transitions.css); a desktop fills
  // the pane. Browsers without typed view transitions keep a small slide of
  // its own, which data-vt-fallback turns off everywhere else.
  const pane = cn(
    "flex min-w-0 flex-1 flex-col",
    mobile &&
      slides &&
      "slide-in-from-right-8 animate-in duration-(--dur-push) ease-sheet",
  );
  const fallback = mobile ? "" : undefined;
  // A past term's room goes back to that term's list.
  const backToList: BackTo = reading
    ? { label: reading.name, to: "/chat", search: { term: reading.termId } }
    : BACK_TO_LIST;

  if (!tree || !room)
    return (
      <section className={pane} data-vt-fallback={fallback}>
        {course === null && !missing ? (
          // The room's own shape, so nothing moves when it arrives.
          <RoomSkeleton back={mobile ? backToList : undefined} />
        ) : (
          <>
            <RoomBar
              back={mobile ? backToList : undefined}
              title={<span className="ident">{courseCode}</span>}
            />
            {course === null && missing === "failed" ? (
              <InlineError
                centered
                message={`We couldn't load ${courseCode}'s rooms. Check your connection and try again.`}
                onRetry={() => setMissing(null)}
              />
            ) : course === null ? (
              <RoomMoment
                title={`${courseCode} has no chat this term`}
                line="It isn't in this term's catalog."
              />
            ) : (
              <RoomMoment
                title="That room isn't here anymore"
                line={`${courseCode} changed its sections. Everyone in the course is still in one room.`}
                primary={everyoneRoom(courseCode)}
              />
            )}
          </>
        )}
      </section>
    );

  const roomState = snapshot?.conversation.rooms[roomId];

  return (
    <section
      className={pane}
      data-vt-fallback={fallback}
      aria-label={room.label}
    >
      <RoomView
        courseCode={courseCode}
        room={room}
        message={view.message ?? null}
        session={session}
        snapshot={snapshot}
        roomState={roomState}
        compact={mobile}
        back={backToList}
        pastTerm={reading}
        onMessageShown={onMessageShown}
        empty={empty}
        onSeen={onSeen}
        onReconnect={() => session?.reconnect()}
      />
    </section>
  );
}
