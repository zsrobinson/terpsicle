import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { ArrowDown, UserPlus, WifiOff } from "lucide-react";
import {
  Fragment,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { PanelNote } from "~/components/panel";
import {
  type ChatItem,
  campusDay,
  chatErrorWords,
  chatMessageRef,
  dayWords,
  HELP_LINE_TEXT,
  type JoinGroup,
  joinGroups,
  joinWords,
  listed,
  listState,
  peopleWords,
  type Room,
  RUN_GAP_MS,
  replyQuote,
  typingIn,
  typingWords,
  whenWords,
} from "~/core/chat";
import { chatRulesSeenNow, withChatRulesSeen } from "~/core/prefs";
import {
  type ChatMessageId,
  type ChatReportReason,
  type ChatRoomState,
  ChatRulesSeenStoreSchema,
  type CourseCode,
  type ReplyPreview,
} from "~/core/schema";
import { askForPush } from "~/features/notifications/push-ask";
import { PushAskCard } from "~/features/notifications/push-ask-card";
import {
  saveSyncedPrefs,
  useAccountPrefsSettled,
  useSyncedPrefs,
} from "~/features/prefs/synced-prefs";
import { api } from "~/server/fns/api";
import { Button } from "~/ui/button";
import { InlineError } from "~/ui/inline-error";
import { type BackTo, PageHeader } from "~/ui/page-header";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { noteToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";
import { useChatHome } from "./chat-home";
import { Composer } from "./composer";
import { announceHelpLineOnce } from "./help-line";
import type { MessageActions } from "./message-row";
import { MessageRow } from "./message-row";
import { mentionable, roomJoinsQuery } from "./queries";
import { ROOM_RULES, RoomMenu } from "./room-menu";
import type { CourseChatSession, SessionSnapshot } from "./session";
import { dismissUndo, showNote, showUndo, useNow } from "./undo";

// A room's conversation (V2.md §8.6): messages oldest to newest, replies
// among them under a quote of what they answer, with day dividers and a
// "New" line where what you hadn't read starts, who's typing, and the
// composer. It sticks to the bottom while
// you're there, and marks the room read as you see it. It keeps one shape
// from the first frame (the owner, 2026-09-28: opening a room mustn't
// jump): the header, the messages' pane and the composer are there while
// the room connects, with message-shaped bars at the bottom where the
// latest messages will land.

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
 * Rules shown once for all of Chat, the first time you open a room on any
 * device (Got it, or a first post, in any course closes them): "seen" is a synced pref (~/features/prefs), so it follows the
 * account. Null until the account's prefs have been read, so a new device
 * doesn't flash rules you've already closed elsewhere.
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
  join,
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
  /** Join, for a course you opened but haven't joined (it renders nothing otherwise). */
  join?: ReactNode;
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

  useEffect(() => {
    if (!session || !readable) return;
    session.load(room.id);
  }, [session, readable, room.id]);

  const items = useMemo(
    () => (conversation ? listed(conversation, room.id) : []),
    [conversation, room.id],
  );
  const quotes = useQuotes(conversation, items);
  const list = conversation ? listState(conversation, room.id) : null;
  const firstUnread = conversation?.firstUnread[room.id] ?? null;
  const typists = conversation ? typingIn(conversation, room.id, now) : [];
  const [allowedOpen, setAllowedOpen] = useState(false);
  // The cards over the composer: toasts rise above them too (./composer).
  const [cards, setCards] = useState<HTMLDivElement | null>(null);
  // Who joined, as grouped lines between the messages (the owner, 2026-09-29).
  const joins = useQuery({ ...roomJoinsQuery(room), enabled: readable });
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
  const [replying, setReplying] = useState<{
    room: string;
    id: ChatMessageId;
    name: string;
  } | null>(null);
  const replyingTo =
    replying?.room === room.id
      ? { id: replying.id, name: replying.name }
      : null;
  const reply = useCallback(
    (item: ChatItem) =>
      setReplying({ room: room.id, id: item.id, name: item.author.name }),
    [room.id],
  );

  // A jump to a message (a reply's original, a link's): older pages load
  // until it's there, a few at most, then the list scrolls to it.
  const [jump, setJump] = useState<{ id: ChatMessageId; at: number } | null>(
    null,
  );
  const jumpTo = useCallback(
    async (id: ChatMessageId, missing = "Couldn't find the original") => {
      if (!session) return false;
      if (!(await session.loadUntil(room.id, id))) {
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
    if (!message || !loaded || shownFor.current === message) return;
    shownFor.current = message;
    void jumpTo(message, "Couldn't find that message").then(onMessageShown);
  }, [message, loaded, jumpTo, onMessageShown]);

  const actions = useMessageActions(session, room, reply, jumpTo);
  const rulesSeen = useRulesSeen(courseCode);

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

  const disabledReason = !welcomed
    ? null
    : !readable
      ? null
      : !roomState.writable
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
      ? "Offline. What you send goes when you're back."
      : welcomed && status === "connecting"
        ? "Reconnecting…"
        : null;

  // One line under the room's name, the same height before and after the
  // room says how many people are in it.
  // The count before the room's detail: on a phone the line truncates from
  // the end, and how many people are here matters more.
  // A phone shows the course and who's here; the room's sections and
  // professors would only be cut off.
  const facts = [
    courseCode,
    // Nobody yet reads as a dead room; the room's detail says enough.
    roomState && roomState.members > 0 ? peopleWords(roomState.members) : null,
    compact ? null : room.detail,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        size="panel"
        back={compact ? back : undefined}
        title={room.name}
        status={
          link ? (
            <span role="status" className="flex items-center gap-1.5">
              <WifiOff size={12} aria-hidden="true" className="shrink-0" />
              {link}
            </span>
          ) : facts ? (
            facts
          ) : (
            <Skeleton className="my-0.5 h-3 w-20" />
          )
        }
        actions={
          <>
            {join}
            <RoomMenu
              courseCode={courseCode}
              room={room}
              onAllowed={() => setAllowedOpen(true)}
            />
          </>
        }
      />

      {!welcomed ? (
        connecting ? (
          <MessagesSkeleton />
        ) : (
          <Connecting status={status} onReconnect={onReconnect} />
        )
      ) : !readable ? (
        // Only by an old link: your rooms come from your plans.
        <PanelNote>
          This room isn't one of yours. Your rooms come from the sections in
          your schedules.
        </PanelNote>
      ) : (
        <Messages
          key={room.id}
          items={items}
          quotes={quotes}
          jump={jump}
          loaded={loaded}
          more={list?.more ?? false}
          firstUnread={firstUnread}
          you={conversation?.you ?? null}
          helpFor={helpFor}
          now={now}
          joins={joins.data ?? []}
          writable={roomState.writable}
          actions={actions}
          onLoadOlder={() => session?.loadOlder(room.id)}
          onSeen={onSeen}
        />
      )}

      {(readable && welcomed) || connecting ? (
        <>
          <p
            aria-live="polite"
            className="min-h-5 truncate px-4 text-muted text-xs"
          >
            {typingWords(typists.map((t) => t.name))}
          </p>
          {/* The cards over the composer, which can't push it or the
              messages off a phone at large text: past three tenths of the
              screen, they scroll in their own box. */}
          <div
            ref={setCards}
            className="max-h-[30dvh] shrink-0 overflow-y-auto overscroll-y-contain empty:hidden"
          >
            {rulesSeen.seen === false && !disabledReason ? (
              <PostingHere onClose={rulesSeen.markSeen} />
            ) : null}
            <PushAskCard moment="chat-post" className="mx-4 mb-2" />
          </div>
          <Composer
            key={room.id}
            label={`Message ${room.label}`}
            // A phone's header names the course: the room's own name is
            // enough, and stays one line at large text.
            placeholder={`Message ${compact ? room.name : room.label}`}
            replyingTo={replyingTo}
            onCancelReply={() => setReplying(null)}
            disabledReason={disabledReason}
            onTyping={() => session?.typing(room.id)}
            allowedOpen={allowedOpen}
            onAllowedOpenChange={setAllowedOpen}
            toastsAbove={cards}
            loadMembers={() =>
              mentionable(queryClient, room, conversation?.you?.directoryId)
            }
            onSend={(text) => {
              // Sending clears "Replying to".
              setReplying(null);
              void session
                ?.send(room.id, text, replyingTo?.id ?? null)
                .then((result) => {
                  if (!result.ok && result.code === "old-client")
                    noteToast(chatErrorWords(result.code), { reload: true });
                  // You've posted here: the note has done its job, like "Got it".
                  if (result.ok && rulesSeen.seen === false)
                    rulesSeen.markSeen();
                  if (result.ok && result.message)
                    setAskWhenUp(result.message.id);
                });
            }}
          />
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

/**
 * "Posting here", the first time you open a room: two plain lines
 * over the composer, where you'd post. "Got it" or a first post closes it on
 * every device (a synced pref).
 */
function PostingHere({ onClose }: { onClose: () => void }) {
  return (
    <section
      aria-label="Posting here"
      className={cn(
        "mx-4 mb-2 flex items-start gap-3 border border-hairline bg-panel px-3 py-2 text-xs",
        RADIUS.denseContainer,
      )}
    >
      <div className="min-w-0 flex-1">
        <h3 className="emph-heading">Posting here</h3>
        <ul className="text-muted">
          {ROOM_RULES.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </div>
      <WithTooltip label="Hide this in every room">
        <Button
          size="sm"
          variant="outline"
          className="shrink-0"
          onClick={onClose}
        >
          Got it
        </Button>
      </WithTooltip>
    </section>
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
      className="flex min-h-0 flex-1 flex-col justify-end overflow-hidden pb-2"
    >
      {rows.map((width, i) => (
        <div
          // Bars never reorder.
          // biome-ignore lint/suspicious/noArrayIndexKey: see above
          key={i}
          aria-hidden="true"
          className="flex gap-3 px-4 pt-2 pb-1"
        >
          <Skeleton className={cn("size-8 shrink-0", RADIUS.dot)} />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5 pt-0.5">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-3" style={{ width: `${width * 100}%` }} />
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
      <PageHeader
        size="panel"
        back={back}
        title={<Skeleton className="my-0.5 h-4 w-40" />}
        status={<Skeleton className="my-0.5 h-3 w-24" />}
      />
      <MessagesSkeleton />
      <div className="min-h-5" />
      <div
        aria-hidden="true"
        className="border-hairline border-t px-4 pt-2 pb-3"
      >
        <Skeleton className="h-8 w-full max-md:h-11" />
        <div className="mt-1 min-h-4 max-md:min-h-11" />
      </div>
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
        className="px-4"
        message="You're signed out. Sign in again to see this room."
      />
    );
  if (status === "outdated")
    return (
      <InlineError
        className="px-4"
        message={chatErrorWords("old-client")}
        reload
      />
    );
  if (status === "unavailable")
    return (
      <InlineError
        className="px-4"
        message="This course's chat isn't reachable right now."
        onRetry={onReconnect}
        retryTooltip="Connect to this course's chat again"
      />
    );
  if (status === "offline")
    return (
      <PanelNote>You're offline. The room opens when you're back.</PanelNote>
    );
  return <MessagesSkeleton />;
}

function Messages({
  items,
  quotes,
  jump,
  loaded,
  more,
  firstUnread,
  you,
  helpFor,
  now,
  joins,
  writable,
  actions,
  onLoadOlder,
  onSeen,
}: {
  items: ChatItem[];
  /** Each reply's quote, by its id. */
  quotes: ReadonlyMap<ChatMessageId, ReplyPreview>;
  /** The message to scroll to and light up, once it's listed. */
  jump: { id: ChatMessageId; at: number } | null;
  loaded: boolean;
  more: boolean;
  firstUnread: ChatMessageId | null;
  you: SessionSnapshot["conversation"]["you"];
  /** Your message the help line shows under, if any. */
  helpFor: ChatMessageId | null;
  now: number;
  /** Who joined the room, placed between its messages. */
  joins: Parameters<typeof joinGroups>[0];
  writable: boolean;
  actions: MessageActions;
  onLoadOlder: () => void;
  onSeen: () => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const spoken = useHelpLineAnnouncement(
    helpFor !== null && items.some((i) => i.id === helpFor) ? helpFor : null,
  );
  const atBottom = useRef(true);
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
  const lastAt = useRef<string | null>(null);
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
    if (!atBottom.current && height.current && el.scrollHeight > height.current)
      el.scrollTop += el.scrollHeight - height.current;
    height.current = el.scrollHeight;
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
    atBottom.current = false;
    el.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
    el.focus({ preventScroll: true });
    setLit(jump.id);
  }, [jump, items]);
  useEffect(() => {
    if (!lit) return;
    const timer = setTimeout(() => setLit(null), JUMP_LIT_MS);
    return () => clearTimeout(timer);
  }, [lit]);

  const toNewest = () => {
    const el = scroller.current;
    if (!el) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ top: el.scrollHeight, behavior: still ? "auto" : "smooth" });
  };

  // Anything that changes size under you (the pane, a note over the
  // composer, a reaction, a quote, the phone's keyboard) keeps the
  // latest message in view while you're at the bottom.
  useEffect(() => {
    const el = scroller.current;
    const inner = content.current;
    if (!el || !inner || typeof ResizeObserver === "undefined") return;
    const stick = new ResizeObserver(() => {
      if (atBottom.current) el.scrollTop = el.scrollHeight;
      height.current = el.scrollHeight;
    });
    stick.observe(el);
    stick.observe(inner);
    return () => stick.disconnect();
  }, []);

  // Seen: the room is on screen, you're at the bottom, and the tab is visible.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new last message is seen again
  useEffect(() => {
    if (!loaded) return;
    const seen = () => {
      if (atBottom.current && document.visibilityState === "visible") onSeen();
    };
    seen();
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, [loaded, lastId, onSeen]);

  const rows = items;
  const groups = useMemo(
    () => joinGroups(joins, rows, { complete: !more }),
    [joins, rows, more],
  );
  const joinsBefore = new Map<string | null, JoinGroup[]>();
  for (const g of groups)
    joinsBefore.set(g.before, [...(joinsBefore.get(g.before) ?? []), g]);
  const youId = you?.directoryId ?? null;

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
        // it where its messages have nothing focusable of their own (the
        // gate's axe, review round 14: "scrollable region must have
        // keyboard access").
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling log needs a focus stop to scroll by keyboard
        tabIndex={0}
        className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-y-contain pb-2 outline-hidden focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:ring-inset"
        onScroll={(e) => {
          const el = e.currentTarget;
          const was = atBottom.current;
          const below = el.scrollHeight - el.scrollTop - el.clientHeight;
          atBottom.current = below < 48;
          if (atBottom.current && !was) {
            onSeen();
            setNewBelow(false);
          }
          // More than a screen up: far enough to want a way back.
          setFar(below > el.clientHeight);
        }}
      >
        <div
          ref={content}
          // A room sits on its newest, by the composer.
          className="flex min-h-full flex-col justify-end"
        >
          {more ? (
            <div className="flex justify-center py-2">
              <WithTooltip label="Show earlier messages">
                <Button variant="ghost" size="sm" onClick={onLoadOlder}>
                  Load older messages
                </Button>
              </WithTooltip>
            </div>
          ) : null}
          {!loaded ? (
            <MessagesSkeleton />
          ) : rows.length === 0 ? (
            <>
              {(joinsBefore.get(null) ?? []).map((g) => (
                <JoinLine key={g.at} group={g} you={youId} nowIso={nowIso} />
              ))}
              <PanelNote className="py-6 text-center">
                {/* What to do, where you can (PRODUCT-MODEL §9 item 26;
                    review round 24): the composer is right under it. */}
                <p>
                  {writable
                    ? "No messages yet. Write the first one below."
                    : "No messages yet."}
                </p>
              </PanelNote>
            </>
          ) : (
            rows.map((item, i) => {
              const prev = rows[i - 1];
              const newDay =
                !prev ||
                campusDay(prev.createdAt) !== campusDay(item.createdAt);
              // A reply starts its own group, with its quote over it.
              const run =
                !newDay &&
                item.replyTo === null &&
                prev?.author.directoryId === item.author.directoryId &&
                Date.parse(item.createdAt) - Date.parse(prev.createdAt) <
                  RUN_GAP_MS &&
                item.id !== firstUnread;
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
                  />
                </Fragment>
              );
            })
          )}
          {rows.length > 0
            ? (joinsBefore.get(null) ?? []).map((g) => (
                <JoinLine key={g.at} group={g} you={youId} nowIso={nowIso} />
              ))
            : null}
        </div>
      </div>
      {loaded && (newBelow || far) ? (
        <WithTooltip label="Go to the newest message">
          <Button
            variant="outline"
            size="sm"
            onClick={toNewest}
            // At the right edge: toasts take the middle, over the composer.
            className="absolute right-4 bottom-3 z-10"
          >
            <ArrowDown aria-hidden="true" />
            {newBelow ? "New messages" : "Latest"}
          </Button>
        </WithTooltip>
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
      className="flex items-center justify-center gap-1.5 px-4 py-1 text-center text-muted text-xs"
    >
      <UserPlus size={12} aria-hidden="true" className="shrink-0" />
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
    <div className="flex items-center gap-3 px-4 pt-3 pb-1 text-muted text-xs">
      <span aria-hidden="true" className="h-px flex-1 bg-hairline" />
      <span className="font-medium">{label}</span>
      <span aria-hidden="true" className="h-px flex-1 bg-hairline" />
    </div>
  );
}

function NewDivider() {
  return (
    <div className="flex items-center gap-3 px-4 py-1 text-xs">
      <span aria-hidden="true" className="h-px flex-1 bg-fg" />
      <span className="font-semibold">
        New<span className="sr-only"> messages</span>
      </span>
    </div>
  );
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
      showUndo("Reported. It's hidden for you.", () => {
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
        dismissUndo();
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
      edit: async (item, text) => {
        if (!session) return false;
        const before = item.text;
        const result = await session.edit(room.id, item.id, text);
        if (!result.ok) {
          showNote(
            chatErrorWords(result.code, result.retryAfter, result.until),
          );
          return false;
        }
        showUndo("Message edited", () => {
          void session.edit(room.id, item.id, before);
        });
        return true;
      },
      remove: (item) => {
        if (!session) return;
        const { undo, send } = session.deleteLater(room.id, item.id);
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
        if (item.local)
          void session?.retry(
            item.local.req,
            item.room,
            item.text,
            item.replyTo,
          );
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
