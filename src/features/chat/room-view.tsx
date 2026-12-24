import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { ArrowDown, WifiOff } from "lucide-react";
import {
  type FocusEvent,
  Fragment,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Mark } from "~/components/brand/mark";
import {
  type ChatItem,
  campusDay,
  chatErrorWords,
  chatMessageRef,
  classmatesWords,
  continuesRun,
  dayWords,
  HELP_LINE_TEXT,
  type Join,
  type JoinGroup,
  joinGroups,
  joinWords,
  listed,
  listState,
  type PastChatTerm,
  pastTermRoomWords,
  peopleInRoom,
  peopleWords,
  ROOM_STARTERS,
  type Room,
  replyQuote,
  roomForWords,
  stillThere,
  type Typist,
  typingEndsAt,
  typingWords,
  whenWords,
} from "~/core/chat";
import { chatRulesSeenNow, withChatRulesSeen } from "~/core/prefs";
import {
  type ChatAuthor,
  type ChatMessageId,
  type ChatReportReason,
  type ChatRoomState,
  ChatRulesSeenStoreSchema,
  type CourseCode,
  type ReplyPreview,
  type RoomId,
} from "~/core/schema";
import { useAccount } from "~/features/auth/account-store";
import { Avatar } from "~/features/auth/avatar";
import { askForPush } from "~/features/notifications/push-ask";
import { PushAskCard } from "~/features/notifications/push-ask-card";
import {
  saveSyncedPrefs,
  useAccountPrefsSettled,
  useSyncedPrefs,
} from "~/features/prefs/synced-prefs";
import { useKeptFocus } from "~/hooks/use-kept-focus";
import { useKeyboardHidesTabBar, useKeyboardUp } from "~/hooks/use-keyboard";
import { api } from "~/server/fns/api";
import { Button } from "~/ui/button";
import { type EmptyAction, EmptyState } from "~/ui/empty-state";
import { InlineError } from "~/ui/inline-error";
import type { BackTo } from "~/ui/page-header";
import { PAGE_WIDTH } from "~/ui/product-page";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { noteToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";
import { isMuted, useChatHome, useChatUnread } from "./chat-home";
import { Allowed, Composer, ComposerSkeleton, ROOM_RULE } from "./composer";
import { announceHelpLineOnce } from "./help-line";
import { JoinBar, useJoined } from "./join-bar";
import { type MessageActions, MessageRow } from "./message-row";
import { mentionable, roomJoinsQuery } from "./queries";
import { ROOM_OPENING, RoomBar } from "./room-bar";
import { RoomMenu } from "./room-menu";
import type { CourseChatSession, SessionSnapshot } from "./session";
import { showNote, showUndo, useNow } from "./undo";
import { putBack, useReplyIn, useUnsent } from "./unsent";
import { useDrawn } from "./use-drawn";

// A room's conversation (V2.md §8.6): messages oldest to newest, replies
// among them under a quote of what they answer, with day dividers and a
// "New" line where what you hadn't read starts, who's typing, and the
// composer. It sticks to the bottom while
// you're there, and marks the room read as you see it. It keeps one shape
// from the first frame (the owner, 2026-09-28: opening a room mustn't
// jump): the header, the messages' pane and the composer are there while
// the room connects, with message-shaped bars at the bottom where the
// latest messages will land.
//
// On a phone the room's header is the page's one bar (`RoomBar`): the frame's
// steps aside for it, and so do the notes while the keyboard is up.

const NO_JOINS: readonly Join[] = [];

/** A room's one column, its messages and its composer both. */
const COLUMN = cn("mx-auto w-full", PAGE_WIDTH.text);

/** A course's room for everyone, as an empty state's way on. */
export const everyoneRoom = (course: CourseCode): EmptyAction => ({
  label: "Open Everyone",
  to: "/chat/$course/$room",
  params: { course, room: "everyone" },
});

/** How long a phone's keyboard takes to go, roughly. */
const KEYBOARD_GONE_MS = 250;

/**
 * Whether someone is writing on a phone, whose keyboard leaves room for the
 * messages and the field and nothing else: in the field with its keyboard
 * up or on its way (~/lib/keyboard). A keyboard put away with the field
 * still focused (Android's Back) is done writing, so the room is as it
 * rested. Leaving the field ends it once the keyboard has gone rather than
 * on the blur itself: what comes back then would move a message out from
 * under the tap that ended it.
 */
function useWriting(phone: boolean) {
  const [inField, setInField] = useState(false);
  const keyboard = useKeyboardHidesTabBar();
  const up = useKeyboardUp();
  const ending = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(ending.current), []);
  return {
    writing: phone && inField && keyboard,
    /**
     * The keyboard is up under the field: the composer sits on it. Not on
     * its way: the room moves as the keyboard does, in the viewport's own
     * resize, and nothing moves before it.
     */
    onKeyboard: phone && inField && up,
    field: {
      onFocus: (e: FocusEvent) => {
        if (!phone || !(e.target instanceof HTMLTextAreaElement)) return;
        clearTimeout(ending.current);
        setInField(true);
      },
      onBlur: () => {
        clearTimeout(ending.current);
        ending.current = setTimeout(() => setInField(false), KEYBOARD_GONE_MS);
      },
    },
  };
}

/**
 * Who's typing in a room, gone the moment their few seconds are up: one
 * timer for the next to end, so the room isn't drawn again every second
 * (its clock ticks every 30 s, far too late for this).
 */
function useTypists(typing: readonly Typist[] | undefined): readonly Typist[] {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!typing) return;
    const ends = typingEndsAt(typing, now);
    if (ends === null) return;
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.max(0, ends - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [typing, now]);
  return useMemo(
    () => (typing ?? NO_TYPISTS).filter((t) => t.until > now),
    [typing, now],
  );
}

const NO_TYPISTS: readonly Typist[] = [];

/**
 * How much shorter `el` is than it rested while `on`, measured before the
 * frame is drawn: what the composer gives up to sit on the keyboard, so an
 * empty room's words can hold their place.
 */
function useDropWhile(el: HTMLElement | null, on: boolean): number {
  const rest = useRef(0);
  const resting = useRef(!on);
  const [drop, setDrop] = useState(0);
  useEffect(() => {
    if (!el) return;
    const observer = new ResizeObserver(() => {
      if (resting.current) rest.current = el.offsetHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [el]);
  useLayoutEffect(() => {
    resting.current = !on;
    if (!el) return;
    if (!on) {
      rest.current = el.offsetHeight;
      setDrop(0);
    } else setDrop(Math.max(0, rest.current - el.offsetHeight));
  }, [el, on]);
  return drop;
}

/** What a room's pane says when there's no room in it to read. */
export function RoomMoment({
  title,
  line,
  primary,
}: {
  title: string;
  line: ReactNode;
  primary?: EmptyAction;
}) {
  return (
    <div
      role="status"
      className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-8"
    >
      <EmptyState
        headingLevel={3}
        mark={<Mark id="chat" size={40} />}
        title={title}
        line={line}
        primary={primary}
      />
    </div>
  );
}

/**
 * Where this browser kept the courses whose rules it had seen, before they
 * followed the account (QA1 C7): moved into the synced prefs once.
 */
const LEGACY_RULES_SEEN_KEY = "terpsicle:chat-rules-seen";

function adoptLegacyRulesSeen(): void {
  let codes: CourseCode[] = [];
  try {
    const raw = localStorage.getItem(LEGACY_RULES_SEEN_KEY);
    if (raw === null) return;
    const parsed = ChatRulesSeenStoreSchema.safeParse(JSON.parse(raw));
    if (parsed.success) codes = parsed.data;
    localStorage.removeItem(LEGACY_RULES_SEEN_KEY);
  } catch {
    // Storage blocked, or a list that doesn't read: nothing to move.
    return;
  }
  if (codes.length > 0)
    void saveSyncedPrefs((prefs) => withChatRulesSeen(prefs, codes));
}

/**
 * The posting note, under the field until your first post in any room: that
 * you've seen it is a synced pref (~/features/prefs), so it follows the
 * account. Null until the account's prefs have been read, so a new device
 * doesn't flash a note you're done with elsewhere.
 */
function useRulesSeen(courseCode: CourseCode): {
  seen: boolean | null;
  markSeen: () => void;
} {
  useEffect(adoptLegacyRulesSeen, []);
  const prefs = useSyncedPrefs();
  const settled = useAccountPrefsSettled();
  return {
    seen: chatRulesSeenNow(prefs, settled),
    markSeen: () =>
      void saveSyncedPrefs((p) => withChatRulesSeen(p, [courseCode])),
  };
}

export function RoomView({
  courseCode,
  room,
  message,
  session,
  snapshot,
  roomState,
  compact,
  back,
  pastTerm = null,
  empty = false,
  onMessageShown,
  onSeen,
  onReconnect,
}: {
  courseCode: CourseCode;
  room: Room;
  /** A link's message: the room scrolls to it once it's loaded. */
  message: ChatMessageId | null;
  session: CourseChatSession | null;
  snapshot: SessionSnapshot | null;
  /** The room as the socket's welcome described it; undefined until then, or if you can't read it. */
  roomState: ChatRoomState | undefined;
  /** A phone: the header has a way back. */
  compact: boolean;
  /** On a phone, back from the room to the list. */
  back: BackTo;
  /**
   * A past term's room, read after Chat moved on: it's read-only, so
   * there's nothing to join and nothing to be told about.
   */
  pastTerm?: PastChatTerm | null;
  /**
   * The list already says nobody has written here: its words show without
   * waiting for the socket, and no bars stand in for messages.
   */
  empty?: boolean;
  /** The link's message was shown (or couldn't be): it can leave the address. */
  onMessageShown: () => void;
  /** You've seen the room's newest message. */
  onSeen: () => void;
  /** Opens the course's socket again, after it gave up. */
  onReconnect: () => void;
}) {
  const now = useNow();
  const conversation = snapshot?.conversation ?? null;
  const status = snapshot?.status ?? "connecting";
  const welcomed = conversation?.you != null;
  const readable = roomState !== undefined;

  // Opening one of your rooms: the install prompt's `chat-joined` moment
  // (V2 §3.4), whose own rules keep it to once a session and rarer.
  useEffect(() => {
    if (!welcomed || !readable) return;
    void import("~/features/pwa/install-store").then(
      (m) => m.requestInstallPrompt("chat-joined"),
      () => {},
    );
  }, [welcomed, readable]);

  // Before the pane's own effect marks it read.
  useLayoutEffect(() => {
    if (session && readable) session.opened(room.id);
  }, [session, readable, room.id]);

  // On screen, in a tab you can see: only then does the room need no push.
  // Other rooms' sockets, and this one's once the tab is hidden, don't count.
  useEffect(() => {
    if (!session) return;
    const look = () =>
      session.looking(document.visibilityState === "visible" ? room.id : null);
    look();
    document.addEventListener("visibilitychange", look);
    return () => {
      document.removeEventListener("visibilitychange", look);
      session.looking(null);
    };
  }, [session, room.id]);

  const items = useMemo(
    () => (conversation ? listed(conversation, room.id) : []),
    [conversation, room.id],
  );
  const quotes = useQuotes(conversation, items);
  const list = conversation ? listState(conversation, room.id) : null;
  const firstUnread = conversation?.firstUnread[room.id] ?? null;
  const typists = useTypists(conversation?.typing[room.id]);
  const [allowedOpen, setAllowedOpen] = useState(false);
  const { writing, onKeyboard, field } = useWriting(compact);
  // The card over the composer: toasts rise above it too (./composer).
  const [cards, setCards] = useState<HTMLDivElement | null>(null);
  const [foot, setFoot] = useState<HTMLDivElement | null>(null);
  const footDrop = useDropWhile(foot, onKeyboard);
  // Who joined, as grouped lines between the messages (the owner, 2026-09-29).
  // Anyone can ask a course's own room; the others, once the socket lets you in.
  const joins = useQuery({
    ...roomJoinsQuery(room),
    enabled: readable || empty || room.kind === "course",
  });
  const joinedNow = useJoined(room, joins);
  // A past term's room takes nobody new: its composer's place says why.
  const joined = pastTerm ? true : joinedNow;
  // Joining puts you in the field, where the bar was; so does a starter.
  const [toField, setToField] = useState(false);
  const queryClient = useQueryClient();

  // The list's second line follows the room while it's open.
  const newest = useMemo(() => {
    if (!conversation) return null;
    let best: (typeof conversation.byId)[string] | null = null;
    for (const m of Object.values(conversation.byId))
      if (
        m.room === room.id &&
        !m.local &&
        m.moderation.state === "visible" &&
        (!best || m.createdAt > best.createdAt)
      )
        best = m;
    return best;
  }, [conversation, room.id]);
  useEffect(() => {
    if (!newest) return;
    useChatHome.getState().noteLatest({
      id: newest.id,
      room: newest.room,
      author: newest.author,
      text: newest.text,
      deleted: newest.deleted,
      createdAt: newest.createdAt,
    });
  }, [newest]);

  // The message your next send answers ("Replying to"), in this room only.
  const [replyingTo, replyTo] = useReplyIn(room.id);
  const reply = useCallback(
    (item: ChatItem) =>
      replyTo({
        id: item.id,
        createdAt: item.createdAt,
        name: item.author.name,
      }),
    [replyTo],
  );
  // It's kept while you're elsewhere, and its message can go meanwhile: the
  // server would refuse the send. Older pages load, a few at most, to tell
  // one that's gone from one further back.
  const answers =
    conversation && replyingTo
      ? stillThere(conversation, room.id, replyingTo)
      : true;
  const reached = list?.loaded ?? false;
  const lookFor = answers === null && reached ? replyingTo?.id : undefined;
  useEffect(() => {
    if (answers === false) replyTo(null);
  }, [answers, replyTo]);
  useEffect(() => {
    if (lookFor) void session?.loadUntil(room.id, lookFor);
  }, [lookFor, session, room.id]);

  // A jump to a message (a reply's original, a link's): older pages load
  // until it's there, a few at most, then the list scrolls to it.
  const [jump, setJump] = useState<{ id: ChatMessageId; at: number } | null>(
    null,
  );
  // The room on screen, or null once you've left: what older pages were
  // loading for is over then, and a room you come back to opens at its newest.
  const here = useRef<RoomId | null>(null);
  useEffect(() => {
    here.current = room.id;
    return () => {
      here.current = null;
      setJump(null);
    };
  }, [room.id]);
  const jumpTo = useCallback(
    async (id: ChatMessageId, missing = "Couldn't find the original") => {
      if (!session) return false;
      const found = await session.loadUntil(room.id, id);
      if (here.current !== room.id) return false;
      if (!found) {
        showNote(missing);
        return false;
      }
      setJump({ id, at: Date.now() });
      return true;
    },
    [session, room.id],
  );
  // A link's message: once the room's first page is in, once per link.
  const loaded = list?.loaded ?? false;
  const shownFor = useRef<string | null>(null);
  useEffect(() => {
    // Out of the address: the same link again is asked for again.
    if (!message) shownFor.current = null;
    if (!message || !loaded || shownFor.current === message) return;
    shownFor.current = message;
    const at = here.current;
    void jumpTo(message, "Couldn't find that message").then(() => {
      // Somewhere else by now: taking it out of the address would go back.
      if (here.current === at && shownFor.current === message) onMessageShown();
    });
  }, [message, loaded, jumpTo, onMessageShown]);

  // The message whose tools a tap brought up (a phone's): one at a time.
  // Acting on it, a tap elsewhere in the log or on the field puts them away.
  const [toolsFor, setToolsFor] = useState<ChatMessageId | null>(null);
  const roomActions = useMessageActions(session, room, reply, jumpTo);
  const actions = useMemo(
    () => puttingToolsAway(roomActions, () => setToolsFor(null)),
    [roomActions],
  );
  const rulesSeen = useRulesSeen(courseCode);
  // The room draws in one go: its messages, and who joined between them.
  // Each arriving on its own moved the other.
  const drawn = useDrawn(room.id, loaded || empty, !joins.isPending);

  // You've posted: the moment an answer is worth hearing about (V2 §6.7).
  // It asks once a message of yours is actually up, never after one that
  // wasn't posted (nobody can answer that), and once however many you send.
  // Never under a message that earned the help line either, shown or not:
  // that moment isn't about notifications. The cue lands with the decision.
  const [askWhenUp, setAskWhenUp] = useState<ChatMessageId | null>(null);
  const askFor = askWhenUp ? conversation?.byId[askWhenUp] : undefined;
  const helpFor = conversation?.helpFor ?? null;
  const helpCued = askWhenUp
    ? (conversation?.helpCued.has(askWhenUp) ?? false)
    : false;
  useEffect(() => {
    if (!askWhenUp || !askFor) return;
    const m = askFor.moderation;
    if (m.state === "visible") {
      setAskWhenUp(null);
      if (!helpCued) void askForPush("chat-post");
    } else if (m.state === "removed" || m.reason !== "checking")
      setAskWhenUp(null);
  }, [askWhenUp, askFor, helpCued]);

  const disabledReason =
    // A past term's rooms are read-only by the object's own day
    // (`pastChatTerms`): the page never offers to write in one.
    pastTerm && (readable || !welcomed)
      ? pastTermRoomWords(pastTerm)
      : roomState && !roomState.writable
        ? "This room is read-only now. You can still read everything in it."
        : null;
  // While the room connects, the composer is already there: a send waits in
  // the session and goes once the room's open.
  const connecting =
    !welcomed && (status === "connecting" || status === "open");

  // Once the room was open: its connection, when it's lost, in the line
  // under its name (sends wait in the session and go when it's back).
  const link =
    welcomed && status === "offline"
      ? compact
        ? "Offline"
        : "Offline. Keep this page open and what you send goes when you're back."
      : welcomed && status === "connecting"
        ? "Reconnecting…"
        : welcomed && status === "signed-out"
          ? "You're signed out. Reload to sign in."
          : welcomed && status === "outdated"
            ? chatErrorWords("old-client")
            : null;

  const unread = useChatUnread();
  const mutes = useChatHome((s) => s.mutes);
  const people = useMemo(
    () => (joins.data?.joins ?? NO_JOINS).map((j) => j.author),
    [joins.data],
  );
  const count = roomState ? peopleInRoom(roomState.members, people) : 0;
  // The rest of what there is to say about a room is in its Options.
  const facts = [
    courseCode,
    // Only you, or nobody yet, reads as a dead room.
    count > 1 ? peopleWords(count) : null,
    isMuted(mutes, unread, room.id) ? "Muted" : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <RoomBar
        back={compact ? back : undefined}
        title={room.name}
        status={
          link ? (
            <span role="status" className="flex items-center gap-1.5">
              <WifiOff size={12} aria-hidden="true" className="shrink-0" />
              <span className="truncate">{link}</span>
            </span>
          ) : (
            facts
          )
        }
        actions={
          <RoomMenu
            courseCode={courseCode}
            room={room}
            onAllowed={() => setAllowedOpen(true)}
          />
        }
      />

      {!welcomed && !(connecting && empty) ? (
        connecting ? (
          <MessagesSkeleton />
        ) : (
          <Connecting status={status} onReconnect={onReconnect} />
        )
      ) : welcomed && !readable ? (
        // Only by an old link.
        <RoomMoment
          title="This room isn't one of yours"
          line="Your rooms come from the sections in your schedules. Everyone in the course has one room together."
          primary={everyoneRoom(courseCode)}
        />
      ) : (
        <Messages
          key={room.id}
          room={room}
          people={people}
          items={items}
          quotes={quotes}
          jump={jump}
          loaded={drawn}
          empty={empty}
          more={list?.more ?? false}
          firstUnread={firstUnread}
          you={conversation?.you ?? null}
          helpFor={helpFor}
          now={now}
          joins={joins.data?.joins ?? NO_JOINS}
          writable={!disabledReason && joined === true}
          reading={joined === false && !disabledReason}
          onStarter={() => setToField(true)}
          actions={actions}
          toolsFor={toolsFor}
          onTools={setToolsFor}
          onLoadOlder={async () =>
            !session || (await session.loadOlder(room.id)).ok
          }
          onSeen={onSeen}
          holdBelow={footDrop}
        />
      )}

      {(readable && welcomed) || connecting ? (
        <>
          {/* The card over the composer, which can't push it or the messages
              off a phone at large text: past three tenths of the screen, it
              scrolls in its own box. Beside the composer's box, not in it,
              so a card coming in moves nothing. It waits while a phone's
              keyboard is up. */}
          <div
            ref={setCards}
            hidden={writing}
            className={cn(
              "max-h-[30dvh] shrink-0 overflow-y-auto overscroll-y-contain empty:hidden",
              COLUMN,
            )}
          >
            {joined && !pastTerm ? (
              <PushAskCard moment="chat-post" className="mx-4 mb-2" />
            ) : null}
          </div>
          <div
            ref={setFoot}
            className={cn("shrink-0", COLUMN)}
            {...field}
            onPointerDownCapture={() => setToolsFor(null)}
            onFocusCapture={() => setToolsFor(null)}
          >
            {joined === null ? (
              <ComposerSkeleton />
            ) : !joined ? (
              <JoinBar
                courseCode={courseCode}
                label={room.label}
                onJoin={() => setToField(true)}
              >
                <Allowed open={allowedOpen} onOpenChange={setAllowedOpen} />
              </JoinBar>
            ) : (
              <Composer
                key={room.id}
                room={room.id}
                focusFirst={toField}
                onFocused={() => setToField(false)}
                label={`Message ${room.label}`}
                // A phone's header names the course: the room's own name is
                // enough, and stays one line at large text.
                placeholder={`Message ${compact ? room.name : room.label}`}
                disabledReason={disabledReason}
                typing={typingWords(typists.map((t) => t.name))}
                onTyping={() => session?.typing(room.id)}
                note={rulesSeen.seen === false ? ROOM_RULE : null}
                allowedOpen={allowedOpen}
                onAllowedOpenChange={setAllowedOpen}
                writing={writing}
                onKeyboard={onKeyboard}
                toastsAbove={cards}
                loadMembers={() =>
                  mentionable(queryClient, room, conversation?.you?.directoryId)
                }
                onSend={(text, answers) => {
                  const account = useAccount.getState().user?.id ?? null;
                  const answering = answers ? replyingTo : null;
                  void session?.send(room.id, text, answers).then((result) => {
                    if (
                      !result.ok &&
                      (result.code === "old-client" ||
                        result.code === "signed-out")
                    )
                      noteToast(chatErrorWords(result.code), {
                        reload: true,
                      });
                    // It never left, and nothing on the page has it.
                    if (!result.ok && result.lost)
                      putBack(account, room.id, text, answering);
                    // You've posted: the note has done its job.
                    if (result.ok && rulesSeen.seen === false)
                      rulesSeen.markSeen();
                    if (result.ok && result.message)
                      setAskWhenUp(result.message.id);
                  });
                }}
              />
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}

/**
 * Each reply's quote (~/core/chat replyQuote), by message id. A quote that
 * says the same as last time keeps its object, so a row re-renders only
 * when its own quote changes.
 */
function useQuotes(
  conversation: SessionSnapshot["conversation"] | null,
  items: readonly ChatItem[],
): ReadonlyMap<ChatMessageId, ReplyPreview> {
  const kept = useRef(new Map<ChatMessageId, ReplyPreview>());
  return useMemo(() => {
    const next = new Map<ChatMessageId, ReplyPreview>();
    if (!conversation) return next;
    for (const item of items) {
      const quote = replyQuote(conversation, item);
      if (!quote) continue;
      const before = kept.current.get(item.id);
      next.set(
        item.id,
        before &&
          before.id === quote.id &&
          before.authorName === quote.authorName &&
          before.text === quote.text &&
          before.deleted === quote.deleted
          ? before
          : quote,
      );
    }
    kept.current = next;
    return next;
  }, [conversation, items]);
}

/** Near enough the bottom to count as there. */
const AT_BOTTOM_PX = 48;

/** How much of a list is below what shows. */
function belowView(list: HTMLElement): number {
  return list.scrollHeight - list.scrollTop - list.clientHeight;
}

/** Whether scrolling a message to the list's middle leaves it at the bottom. */
function endsAtBottom(list: HTMLElement, message: HTMLElement): boolean {
  const from =
    message.getBoundingClientRect().top - list.getBoundingClientRect().top;
  const by = from - (list.clientHeight - message.offsetHeight) / 2;
  return belowView(list) - by < AT_BOTTOM_PX;
}

/** Asks for the page of messages before the ones here, and says how it went. */
function LoadOlder({ onLoad }: { onLoad: () => Promise<boolean> }) {
  const [busy, setBusy] = useState(false);
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const load = async () => {
    setBusy(true);
    const ok = await onLoad();
    // In another room by now: not what's on screen to say.
    if (!here.current) return;
    setBusy(false);
    if (!ok) showNote("We couldn't load older messages.", () => void load());
  };
  return (
    <WithTooltip label="Show earlier messages">
      <Button variant="ghost" size="sm" busy={busy} onClick={() => void load()}>
        {busy ? "Loading…" : "Load older messages"}
      </Button>
    </WithTooltip>
  );
}

/**
 * Messages on their way: bars in their shape (a monogram, a name, a line or
 * two), sitting at the bottom where the latest ones land.
 */
function MessagesSkeleton() {
  const rows = [0.55, 0.8, 0.4, 0.68];
  return (
    <div
      role="status"
      aria-label="Loading messages"
      className={cn(
        "flex min-h-0 flex-1 flex-col justify-end gap-3 overflow-hidden px-4 pb-4",
        COLUMN,
      )}
    >
      {rows.map((width, i) => (
        <div
          // Bars never reorder.
          // biome-ignore lint/suspicious/noArrayIndexKey: see above
          key={i}
          aria-hidden="true"
          className="flex gap-3"
        >
          <Skeleton className={cn("size-8 shrink-0", RADIUS.dot)} />
          {/* A name and one line, each a message's 24px. */}
          <div className="min-w-0 flex-1 py-1">
            <div className="flex h-6 items-center">
              <Skeleton className="h-3 w-28" />
            </div>
            <div className="flex h-6 items-center">
              <Skeleton className="h-3" style={{ width: `${width * 100}%` }} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * A room before its course's rooms are known: the room's own frame (the
 * header, the messages' pane and the composer's place), so nothing moves
 * when it opens.
 */
export function RoomSkeleton({ back }: { back?: BackTo }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <RoomBar back={back} title={ROOM_OPENING} />
      <MessagesSkeleton />
      <ComposerSkeleton className={COLUMN} />
    </div>
  );
}

function Connecting({
  status,
  onReconnect,
}: {
  status: SessionSnapshot["status"];
  onReconnect: () => void;
}) {
  if (status === "signed-out")
    return (
      <InlineError
        centered
        // The page it loads is Chat's sign-in, which comes back here.
        message="You're signed out. Reload to sign in and see this room."
        reload
        retryTooltip="Reload to Chat's sign-in"
      />
    );
  if (status === "outdated")
    return (
      <InlineError centered message={chatErrorWords("old-client")} reload />
    );
  if (status === "unavailable")
    return (
      <InlineError
        centered
        message="This course's chat isn't reachable right now."
        onRetry={onReconnect}
        retryTooltip="Connect to this course's chat again"
      />
    );
  if (status === "offline")
    return (
      <InlineError
        centered
        message="You're offline. The room opens when you're back."
      />
    );
  return <MessagesSkeleton />;
}

/**
 * Whether a message's menu (or its emoji) is open: the list holds still under
 * it. It would move with its message as a new one came in, and leave another
 * choice under the pointer. As styles.css's `menu-open` tells it.
 */
const menuOpenIn = (log: HTMLElement) =>
  log.querySelector(
    '[data-menu-open], [aria-haspopup][aria-expanded="true"]',
  ) !== null;

function Messages({
  room,
  people,
  items,
  quotes,
  jump,
  loaded,
  empty,
  more,
  firstUnread,
  you,
  helpFor,
  now,
  joins,
  writable,
  reading,
  onStarter,
  actions,
  toolsFor,
  onTools,
  onLoadOlder,
  onSeen,
  holdBelow,
}: {
  room: Room;
  /** Everyone who's joined the room. */
  people: readonly ChatAuthor[];
  items: ChatItem[];
  /** Each reply's quote, by its id. */
  quotes: ReadonlyMap<ChatMessageId, ReplyPreview>;
  /** The message to scroll to and light up, once it's listed. */
  jump: { id: ChatMessageId; at: number } | null;
  loaded: boolean;
  /** Nobody has written here, as far as the list knows. */
  empty: boolean;
  more: boolean;
  firstUnread: ChatMessageId | null;
  you: SessionSnapshot["conversation"]["you"];
  /** Your message the help line shows under, if any. */
  helpFor: ChatMessageId | null;
  now: number;
  /** Who joined the room, placed between its messages. */
  joins: Parameters<typeof joinGroups>[0];
  /** You can write here: react, reply and edit. */
  writable: boolean;
  /** You haven't joined: you can only read. */
  reading: boolean;
  /** An empty room's starter is in the field: go there. */
  onStarter: () => void;
  actions: MessageActions;
  /** The message whose tools a tap brought up, if any. */
  toolsFor: ChatMessageId | null;
  onTools: (id: ChatMessageId | null) => void;
  /** Whether they came. */
  onLoadOlder: () => Promise<boolean>;
  onSeen: () => void;
  /**
   * What the composer gave up to sit on the keyboard: an empty room's words
   * keep the place they had, and move only with the keyboard.
   */
  holdBelow: number;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const spoken = useHelpLineAnnouncement(
    helpFor !== null && items.some((i) => i.id === helpFor) ? helpFor : null,
  );
  const atBottom = useRef(true);
  // Delete or report a message by keyboard, and focus goes to the next one.
  useKeptFocus({ row: "data-message-row", place: room.id });
  const nowIso = new Date(now).toISOString();
  // Reading further up: a way back to the newest, which says when something
  // new came in below.
  const [far, setFar] = useState(false);
  const [newBelow, setNewBelow] = useState(false);

  // Stick to the bottom while you're there, and go there when you send;
  // keep your place when older ones load above.
  const last = items.at(-1);
  const lastId = last?.id;
  const firstId = items[0]?.id;
  const height = useRef(0);
  /** How far down the list was at the last scroll. */
  const scrolled = useRef(0);
  const lastAt = useRef<string | null>(null);
  /**
   * What the list hasn't followed while a message's menu is open: a message,
   * which isn't seen yet either, or only a change of size.
   */
  const held = useRef<"message" | "size" | null>(null);
  const sentByYou =
    last?.local !== undefined &&
    you !== null &&
    last.author.directoryId === you.directoryId;
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the newest message changes
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const newer =
      last !== undefined &&
      lastAt.current !== null &&
      last.createdAt > lastAt.current;
    if (last) lastAt.current = last.createdAt;
    if (atBottom.current && menuOpenIn(el)) {
      if (newer) held.current = "message";
      return;
    }
    if (atBottom.current || sentByYou) {
      el.scrollTop = el.scrollHeight;
      atBottom.current = true;
      setNewBelow(false);
    } else if (loaded && newer) setNewBelow(true);
    height.current = el.scrollHeight;
  }, [lastId, loaded]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when older ones load above
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const grown = height.current ? el.scrollHeight - height.current : 0;
    height.current = el.scrollHeight;
    if (atBottom.current || grown <= 0) return;
    // Chrome keeps your place itself (scroll anchoring), but not from the
    // very top, and Safari never does. It has by now if it's going to: the
    // height was just read. So this is only for when it hasn't.
    if (el.scrollTop - scrolled.current < grown / 2) el.scrollTop += grown;
  }, [firstId]);

  // A jump: to the message, in the middle of the pane, lit for a moment,
  // with focus on it so a keyboard carries on from there. No smooth scroll
  // and no fade with reduced motion.
  const [lit, setLit] = useState<ChatMessageId | null>(null);
  const jumped = useRef<number | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when a jump is asked for or its message arrives
  useLayoutEffect(() => {
    if (!jump || jumped.current === jump.at) return;
    const el = scroller.current?.querySelector<HTMLElement>(
      `[data-message-id="${CSS.escape(jump.id)}"]`,
    );
    if (!el) return;
    jumped.current = jump.at;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Whether it ends at the bottom: nothing scrolls to say so when the
    // message is in view already, in a room that fits or beside the newest.
    if (atBottom.current && scroller.current)
      atBottom.current = endsAtBottom(scroller.current, el);
    el.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
    el.focus({ preventScroll: true });
    setLit(jump.id);
  }, [jump, items, loaded]);
  useEffect(() => {
    if (!lit) return;
    const timer = setTimeout(() => setLit(null), JUMP_LIT_MS);
    return () => clearTimeout(timer);
  }, [lit]);

  /** At the bottom with no scroll to say so. */
  const arrived = () => {
    atBottom.current = true;
    seen.current();
    setNewBelow(false);
  };
  const toNewest = () => {
    const el = scroller.current;
    if (!el) return;
    // There already, so no scroll will say so.
    if (belowView(el) < 1) return arrived();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ top: el.scrollHeight, behavior: still ? "auto" : "smooth" });
  };

  // Seen: the room is on screen, you're at the bottom, and the tab is visible.
  const seen = useRef(() => {});
  useLayoutEffect(() => {
    seen.current = () => {
      if (
        loaded &&
        atBottom.current &&
        held.current !== "message" &&
        document.visibilityState === "visible"
      )
        onSeen();
    };
  }, [loaded, onSeen]);

  // Anything that changes size under you (the pane, a note over the
  // composer, a reaction, a quote, the phone's keyboard) keeps the
  // latest message in view while you're at the bottom.
  useEffect(() => {
    const el = scroller.current;
    const inner = content.current;
    if (!el || !inner || typeof ResizeObserver === "undefined") return;
    const follow = () => {
      if (menuOpenIn(el)) {
        held.current ??= "size";
        return;
      }
      // Everything fits now (a taller pane, a message deleted): it's all in
      // view, and no scroll will say so.
      const fits = !atBottom.current && el.scrollHeight <= el.clientHeight;
      if (fits) atBottom.current = true;
      if (atBottom.current) el.scrollTop = el.scrollHeight;
      height.current = el.scrollHeight;
      const unseen = held.current === "message";
      held.current = null;
      if (!unseen && !fits) return;
      // Seen, or for the way back to say if you've gone further up.
      if (atBottom.current) seen.current();
      setNewBelow(!atBottom.current);
    };
    const stick = new ResizeObserver(follow);
    stick.observe(el);
    stick.observe(inner);
    // A menu closed, or went with its message: what came in meanwhile comes
    // into view.
    const closed = new MutationObserver(() => {
      if (held.current) follow();
    });
    closed.observe(inner, {
      subtree: true,
      childList: true,
      attributeFilter: ["data-menu-open", "aria-expanded"],
    });
    return () => {
      stick.disconnect();
      closed.disconnect();
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new last message is seen again
  useEffect(() => {
    const look = () => seen.current();
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [loaded, lastId, onSeen]);

  const rows = items;
  const groups = useMemo(
    () => joinGroups(joins, rows, { complete: !more }),
    [joins, rows, more],
  );
  const joinsBefore = new Map<string | null, JoinGroup[]>();
  for (const g of groups)
    joinsBefore.set(g.before, [...(joinsBefore.get(g.before) ?? []), g]);
  // The account's, until the socket says who you are.
  const account = useAccount((s) => s.user?.id ?? null);
  const youId = you?.directoryId ?? account;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {/* The help line, read out once and politely; focus stays put. */}
      <p role="status" className="sr-only">
        {spoken}
      </p>
      <div
        ref={scroller}
        role="log"
        aria-label="Messages"
        aria-busy={!loaded}
        // A stop for the keyboard, so the arrow keys and Page Down scroll
        // it where its messages have nothing focusable of their own.
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling log needs a focus stop to scroll by keyboard
        tabIndex={0}
        className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-y-contain focus-visible:-outline-offset-2"
        onPointerUp={(e) => {
          // A tap elsewhere in the log puts a message's tools away. A
          // message handles a tap on itself: its own tools stay to be used,
          // and a tap on another's words brings that one's up instead.
          if (toolsFor === null) return;
          const target = e.target as HTMLElement;
          if (!e.currentTarget.contains(target)) return;
          const row = target.closest<HTMLElement>("[data-message-id]");
          if (row?.dataset.messageId === toolsFor) return;
          if (row && !target.closest("button, a, textarea, input, label"))
            return;
          onTools(null);
        }}
        onScroll={(e) => {
          const el = e.currentTarget;
          const was = atBottom.current;
          // What the list is holding below isn't somewhere you scrolled from.
          const end = held.current
            ? Math.min(height.current, el.scrollHeight)
            : el.scrollHeight;
          const below = end - el.scrollTop - el.clientHeight;
          atBottom.current = below < AT_BOTTOM_PX;
          scrolled.current = el.scrollTop;
          // What the list is holding waits for the menu to close.
          if (atBottom.current && !was && held.current !== "message") {
            onSeen();
            setNewBelow(false);
          }
          // More than a screen up: far enough to want a way back.
          setFar(below > el.clientHeight);
        }}
      >
        <div
          ref={content}
          // A room sits on its newest, by the composer. 8px, and each row's
          // 8px inside its fill: its words start where the composer does.
          className={cn(
            "flex min-h-full flex-col justify-end px-2 pt-2 pb-4",
            COLUMN,
          )}
          style={
            rows.length === 0 && holdBelow > 0
              ? { paddingBottom: `calc(var(--spacing) * 4 + ${holdBelow}px)` }
              : undefined
          }
        >
          {loaded && more ? (
            <div className="flex justify-center py-2">
              <LoadOlder key={room.id} onLoad={onLoadOlder} />
            </div>
          ) : null}
          {loaded && !more && rows.length > 0 ? (
            <RoomStart room={room} />
          ) : null}
          {!loaded ? (
            empty ? null : (
              <MessagesSkeleton />
            )
          ) : rows.length === 0 ? (
            <>
              <NoMessages
                room={room}
                people={people}
                you={youId}
                can={writable ? "write" : reading ? "join" : "read"}
              />
              {writable ? <Starters room={room.id} onPick={onStarter} /> : null}
            </>
          ) : (
            rows.map((item, i) => {
              const prev = rows[i - 1];
              const newDay =
                !prev ||
                campusDay(prev.createdAt) !== campusDay(item.createdAt);
              const run =
                item.id !== firstUnread &&
                !joinsBefore.has(item.id) &&
                continuesRun(prev, item);
              return (
                <Fragment key={item.id}>
                  {/* Joins from an earlier day, the day's divider, then
                      that day's own joins. */}
                  {(joinsBefore.get(item.id) ?? [])
                    .filter(
                      (g) =>
                        !newDay ||
                        campusDay(g.at) !== campusDay(item.createdAt),
                    )
                    .map((g) => (
                      <JoinLine
                        key={g.at}
                        group={g}
                        you={youId}
                        nowIso={nowIso}
                      />
                    ))}
                  {newDay ? (
                    <DayDivider label={dayWords(item.createdAt, nowIso)} />
                  ) : null}
                  {newDay
                    ? (joinsBefore.get(item.id) ?? [])
                        .filter(
                          (g) => campusDay(g.at) === campusDay(item.createdAt),
                        )
                        .map((g) => (
                          <JoinLine
                            key={g.at}
                            group={g}
                            you={youId}
                            nowIso={nowIso}
                          />
                        ))
                    : null}
                  {item.id === firstUnread ? <NewDivider /> : null}
                  <MessageRow
                    item={item}
                    you={you}
                    now={now}
                    showHeader={!run}
                    quote={quotes.get(item.id) ?? null}
                    highlighted={item.id === lit}
                    writable={writable}
                    help={item.id === helpFor}
                    actions={actions}
                    toolsShown={item.id === toolsFor}
                    onTools={onTools}
                  />
                </Fragment>
              );
            })
          )}
          {loaded && rows.length > 0
            ? (joinsBefore.get(null) ?? []).map((g) => (
                <JoinLine key={g.at} group={g} you={youId} nowIso={nowIso} />
              ))
            : null}
        </div>
      </div>
      {loaded && (newBelow || far) ? (
        // At the right edge: toasts take the middle, over the composer. On a
        // phone a toast is the screen's width, so it rises over one. The
        // place is the wrapper's: a phone's button is `relative` for its
        // touch area.
        <div className="absolute right-4 bottom-3 z-10 max-md:in-[:root:has([data-sonner-toast])]:bottom-20">
          <WithTooltip label="Go to the newest message">
            <Button
              variant="outline"
              size="sm"
              onClick={toNewest}
              // Over the column's foot, where the newest message is.
              className="shadow-offset"
            >
              <ArrowDown aria-hidden="true" />
              {newBelow ? "New messages" : "Latest"}
            </Button>
          </WithTooltip>
        </div>
      ) : null}
    </div>
  );
}

/** How long a message jumped to stays lit. */
const JUMP_LIT_MS = 1_600;

/** How long the help line's words stay in the status line after it's read. */
const HELP_LINE_SPOKEN_MS = 10_000;

/**
 * The help line's words for the room's status line (a polite live region),
 * once per message, when it first shows here: a screen reader hears it
 * without anything moving focus, and not again on a re-render or a room
 * switch. They're cleared after a while so nobody comes on them twice.
 */
function useHelpLineAnnouncement(id: ChatMessageId | null): string {
  const [spoken, setSpoken] = useState("");
  // This list's own claim, so a second run of the effect (React's strict
  // mode, in dev) still speaks the line it claimed.
  const claimed = useRef<ChatMessageId | null>(null);
  useEffect(() => {
    if (!id) return;
    if (claimed.current !== id) {
      if (!announceHelpLineOnce(id)) return;
      claimed.current = id;
    }
    setSpoken(HELP_LINE_TEXT);
    const timer = setTimeout(() => setSpoken(""), HELP_LINE_SPOKEN_MS);
    return () => {
      clearTimeout(timer);
      setSpoken("");
    };
  }, [id]);
  return spoken;
}

/** Classmates' initials over an empty room, at most. */
const FACES = 4;

/**
 * A room nobody's written in, which is what most rooms are at first: who's
 * here, what the room is for, and what to do about it, in the middle of its
 * pane.
 */
function NoMessages({
  room,
  people,
  you,
  can,
}: {
  room: Room;
  /** Everyone who's joined it, you among them. */
  people: readonly ChatAuthor[];
  you: string | null;
  /** What you can do here: write, join first, or only read (a term that's over). */
  can: "write" | "join" | "read";
}) {
  const classmates = people.filter((p) => p.directoryId !== you);
  const here = classmatesWords(people, you);
  const next =
    can === "join"
      ? "Join to ask the first question."
      : here
        ? "Come out of your shell: ask a question, or just say hi."
        : "Classmates see what you write when they open Chat.";
  return (
    // Classmates' names: boxed out of feedback screenshots.
    <div className="m-auto" data-private={here ? "" : undefined}>
      <EmptyState
        headingLevel={3}
        className="px-4 py-8"
        mark={
          here && can !== "read" ? (
            <span className="flex -space-x-1">
              {classmates.slice(0, FACES).map((p) => (
                <span
                  key={p.directoryId}
                  className={cn("ring-2 ring-bg", RADIUS.dot)}
                >
                  <Avatar name={p.name} size="md" />
                </span>
              ))}
            </span>
          ) : (
            <Mark id="chat" size={40} />
          )
        }
        title={
          can === "read"
            ? "No messages in this room"
            : (here ??
              (can === "join"
                ? "Nobody's here yet"
                : "You're the first one here"))
        }
        line={
          can === "read"
            ? "Nobody wrote here this term."
            : `${roomForWords(room)} ${next}`
        }
      />
    </div>
  );
}

/**
 * Something to say first, over the field in an empty room: a press puts it
 * in the field, to change or send. They leave with the first letter typed,
 * and keep their place, so nothing over them moves.
 */
function Starters({ room, onPick }: { room: string; onPick: () => void }) {
  const { text, write } = useUnsent(room);
  return (
    <div
      className={cn(
        "flex flex-wrap justify-center gap-2 px-2",
        text && "invisible",
      )}
    >
      {ROOM_STARTERS.map((words) => (
        <Button
          key={words}
          variant="outline"
          size="sm"
          onClick={() => {
            write(words);
            onPick();
          }}
        >
          {words}
        </Button>
      ))}
    </div>
  );
}

/**
 * Where a room's messages begin, over the first of them: what the room is
 * for, so one with a message or two isn't words alone in a tall pane.
 */
function RoomStart({ room }: { room: Room }) {
  return (
    <div data-room-start="" className="px-2 pt-6 text-center">
      <p className="text-balance text-muted text-xs">{roomForWords(room)}</p>
    </div>
  );
}

/**
 * "Alex, Sam and 3 others joined": a small, quiet line (GroupMe's, the
 * owner, 2026-09-29), with everyone's name and the time in its tooltip.
 */
function JoinLine({
  group,
  you,
  nowIso,
}: {
  group: JoinGroup;
  you: string | null;
  nowIso: string;
}) {
  const everyone = group.people.map((p) => p.name).join(", ");
  return (
    <p
      data-join-line=""
      className="mt-4 flex justify-center px-2 text-center text-muted text-xs"
    >
      <WithTooltip label={`${everyone} · ${whenWords(group.at, nowIso)}`}>
        <span className="truncate" data-private="">
          {joinWords(group.people, you)}
        </span>
      </WithTooltip>
    </p>
  );
}

function DayDivider({ label }: { label: string }) {
  return (
    <div className="mt-6 mb-1 flex items-center gap-3 px-2 text-muted text-xs first:mt-2">
      <span aria-hidden="true" className="h-px flex-1 bg-hairline" />
      {label}
      <span aria-hidden="true" className="h-px flex-1 bg-hairline" />
    </div>
  );
}

/** Where what you hadn't read starts. */
function NewDivider() {
  return (
    <div className="mt-4 mb-1 flex items-center gap-3 px-2 text-xs">
      <span aria-hidden="true" className="h-px flex-1 bg-hairline-strong" />
      <span className="font-medium">New messages</span>
      <span aria-hidden="true" className="h-px flex-1 bg-hairline-strong" />
    </div>
  );
}

/** A message's actions that also put away the tools a tap brought up. */
function puttingToolsAway(
  actions: MessageActions,
  putAway: () => void,
): MessageActions {
  const then =
    <A extends unknown[], R>(run: (...args: A) => R) =>
    (...args: A): R => {
      putAway();
      return run(...args);
    };
  return {
    reply: then(actions.reply),
    jumpTo: then(actions.jumpTo),
    edit: then(actions.edit),
    remove: then(actions.remove),
    react: then(actions.react),
    retry: then(actions.retry),
    discard: then(actions.discard),
    report: then(actions.report),
  };
}

/** The message menu's actions, bound to the session. */
function useMessageActions(
  session: CourseChatSession | null,
  room: Room,
  reply: (item: ChatItem) => void,
  jumpTo: (id: ChatMessageId) => Promise<boolean>,
): MessageActions {
  // Nobody reads chat reports (the owner, 2026-12-05): one hides the
  // message for you at once, and Undo takes the report back.
  const report = useCallback(
    (item: ChatItem, reason: ChatReportReason) => {
      const ref = chatMessageRef(item.room, item.id);
      if (!ref || !session) return;
      const hidden = session.hideReported(item.id);
      const sent = api.reports
        .create({ surface: "chat", ref, reason, note: null })
        .then((r) => r.status)
        .catch(() => "failed" as const);
      const dismiss = showUndo("Reported. It's hidden for you.", () => {
        hidden.undo();
        void sent.then(async (status) => {
          if (status !== "reported") return;
          try {
            await api.reports.withdraw({ surface: "chat", ref });
          } catch {
            showNote("We couldn't take that report back.");
          }
        });
      });
      void sent.then((status) => {
        if (status === "reported") return;
        // Nothing was reported: no Undo, and it's back.
        dismiss();
        hidden.undo();
        if (status === "failed")
          showNote("We couldn't send that report.", () => report(item, reason));
        else if (status === "not-found")
          showNote("That message isn't there anymore.");
      });
    },
    [session],
  );
  return useMemo(
    () => ({
      reply,
      jumpTo: (id) => void jumpTo(id),
      edit: async (item, text, signal) => {
        if (!session) return false;
        const before = item.text;
        const result = await session.edit(room.id, item.id, text, signal);
        if (!result.ok) {
          if (!result.canceled)
            showNote(
              chatErrorWords(result.code, result.retryAfter, result.until),
            );
          return false;
        }
        showUndo("Message edited", () => {
          void session.edit(room.id, item.id, before).then((undone) => {
            if (!undone.ok)
              showNote(
                chatErrorWords(undone.code, undone.retryAfter, undone.until),
              );
          });
        });
        return true;
      },
      remove: (item) => {
        if (!session) return;
        const { undo, send } = session.deleteLater(room.id, item.id, () =>
          showNote("We couldn't delete that message."),
        );
        showUndo("Message deleted", undo, send);
      },
      react: (item, reaction, on) => {
        void session?.react(room.id, item.id, reaction, on).then((result) => {
          if (!result.ok)
            showNote(
              chatErrorWords(result.code, result.retryAfter, result.until),
            );
        });
      },
      retry: (item) => {
        if (!item.local) return;
        const account = useAccount.getState().user?.id ?? null;
        void session
          ?.retry(item.local.req, item.room, item.text, item.replyTo)
          .then((result) => {
            if (!result.ok && result.lost)
              putBack(account, item.room, item.text, null);
          });
      },
      discard: (item) => {
        if (!item.local || !session) return;
        const { undo, send } = session.discardLater(item.local.req);
        showUndo("Message discarded", undo, send);
      },
      report,
    }),
    [session, room.id, reply, jumpTo, report],
  );
}
