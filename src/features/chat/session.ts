import { useSyncExternalStore } from "react";
import {
  type Conversation,
  type ConversationAction,
  conversationReducer,
  emptyConversation,
  listState,
  localId,
  newestInRoom,
} from "~/core/chat";
import {
  type ChatClientFrame,
  type ChatErrorCode,
  type ChatMessage,
  type ChatMessageId,
  type ChatServerFrame,
  type CourseCode,
  canAddReaction,
  type Reaction,
  type RoomId,
  type TermId,
} from "~/core/schema";
import { claimHelpLine } from "./help-line";
import { ChatSocket, type SocketLike, type SocketStatus } from "./socket";

// A course's live conversation (V2.md §8.4): one socket for every room of
// the course, the reducer in ~/core/chat over what arrives, and the
// requests the app makes (send, edit, delete, react, history). Unanswered
// requests go again after a reconnect; a send's request id is its
// idempotency key, so a resend never makes a copy.

export type ChatResult =
  | { ok: true; message: ChatMessage | null }
  | {
      ok: false;
      code: ChatErrorCode;
      retryAfter: number | null;
      /** When the owner's stop ends, if that's why. */
      until?: string;
      /** A send that never left and shows nowhere: its words go back in the field. */
      lost?: boolean;
      /** You took it back before it left: there's nothing to say. */
      canceled?: boolean;
    };

type Requested = Extract<ChatClientFrame, { req: string }>;
type SendFrame = Extract<ChatClientFrame, { type: "send" }>;

interface Pending {
  frame: Requested;
  /** For history: whether it asked for older messages. */
  older: boolean;
  /** For history: what the room listed when it asked. */
  held: readonly ChatMessageId[];
  /** It went out on an open socket: the server may have acted on it. */
  sent: boolean;
  resolve: (result: ChatResult) => void;
}

export interface SessionSnapshot {
  conversation: Conversation;
  status: SocketStatus;
}

/** Messages per history page. */
export const PAGE_SIZE = 50;

/** Pages of older history a jump to a message reads before it gives up. */
export const FIND_PAGES_MAX = 5;
/** At most one typing frame this often (the object drops extras anyway). */
const TYPING_EVERY_MS = 3_000;

/** Statuses the socket never comes back from, as what a request is told. */
const ENDED: Partial<Record<SocketStatus, ChatErrorCode>> = {
  "signed-out": "signed-out",
  outdated: "old-client",
  unavailable: "bad-frame",
};

/** A fresh request id: random, since a send's is its idempotency key. */
export function newRequestId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("");
}

/**
 * What a course's socket hears live, for the chat list (the owner,
 * 2026-09-29: previews "in realtime for chats besides the one that's
 * currently selected"): each room's counts at every welcome, and each
 * message as it arrives.
 */
export interface LiveListener {
  welcome(
    courseCode: CourseCode,
    rooms: readonly { room: RoomId; unread: number }[],
  ): void;
  /**
   * A message the room can see, as it arrived. `fresh`: new to the room,
   * rather than an edit or a moderation change.
   */
  message(message: ChatMessage, fresh: boolean, you: string | null): void;
  /** Whether the socket is open: the list polls only for courses whose isn't. */
  status(courseCode: CourseCode, open: boolean): void;
}

export interface SessionOptions {
  termId: TermId;
  courseCode: CourseCode;
  rooms: readonly RoomId[];
  open?: (url: string) => SocketLike;
  /** Defaults to the page's origin. */
  origin?: string;
  now?: () => number;
  live?: LiveListener;
}

/** The open sessions the list listens on, by course: "Mark read" reads through them. */
const liveSessions = new Map<CourseCode, CourseChatSession>();

/** The course's open session, if the list or its open room has one. */
export function liveSessionFor(
  courseCode: CourseCode,
): CourseChatSession | undefined {
  return liveSessions.get(courseCode);
}

export class CourseChatSession {
  readonly termId: TermId;
  readonly courseCode: CourseCode;
  #snapshot: SessionSnapshot = {
    conversation: emptyConversation(),
    status: "connecting",
  };
  readonly #listeners = new Set<() => void>();
  readonly #pending = new Map<string, Pending>();
  readonly #socket: ChatSocket;
  readonly #now: () => number;
  readonly #typedAt = new Map<RoomId, number>();
  readonly #readUpTo = new Map<RoomId, ChatMessageId>();
  /** The room on screen, as `looking` last said. */
  #looking: RoomId | null = null;
  /** Deletes waiting out their undo, sent at once if the session closes. */
  readonly #deletes = new Map<
    ChatMessageId,
    {
      room: RoomId;
      onRefused: ((code: ChatErrorCode) => void) | undefined;
    }
  >();
  readonly #sendDeletes = () => {
    for (const id of [...this.#deletes.keys()]) void this.#deleteNow(id);
  };
  readonly #live: LiveListener | undefined;
  #closed = false;

  constructor(options: SessionOptions) {
    this.termId = options.termId;
    this.courseCode = options.courseCode;
    this.#now = options.now ?? Date.now;
    this.#live = options.live;
    if (options.live) liveSessions.set(options.courseCode, this);
    if (typeof window !== "undefined")
      window.addEventListener("pagehide", this.#sendDeletes);
    this.#socket = new ChatSocket({
      termId: options.termId,
      courseCode: options.courseCode,
      rooms: options.rooms,
      onFrame: (frame) => this.#frame(frame),
      onStatus: (status) => {
        this.#live?.status(options.courseCode, status === "open");
        this.#set({ ...this.#snapshot, status });
        const ended = ENDED[status];
        if (ended) this.#settleAll(ended);
      },
      onWelcome: () => this.#welcomed(),
      ...(options.open ? { open: options.open } : {}),
      ...(options.origin ? { origin: options.origin } : {}),
    });
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  getSnapshot = (): SessionSnapshot => this.#snapshot;

  #set(next: SessionSnapshot) {
    this.#snapshot = next;
    for (const listener of this.#listeners) listener();
  }

  #dispatch(action: ConversationAction) {
    this.#set({
      ...this.#snapshot,
      conversation: conversationReducer(this.#snapshot.conversation, action),
    });
  }

  #frame(frame: ChatServerFrame) {
    if (
      frame.type === "page" ||
      frame.type === "ack" ||
      frame.type === "error"
    ) {
      const pending = frame.req ? this.#pending.get(frame.req) : undefined;
      if (frame.req) this.#pending.delete(frame.req);
      if (frame.type === "page")
        this.#dispatch({
          type: "page",
          frame,
          older: pending?.older ?? false,
          held: pending?.held ?? [],
        });
      pending?.resolve(
        frame.type === "error"
          ? {
              ok: false,
              code: frame.code,
              retryAfter: frame.retryAfter,
              ...(frame.until ? { until: frame.until } : {}),
            }
          : { ok: true, message: frame.type === "ack" ? frame.message : null },
      );
      return;
    }
    if (this.#live) {
      const { conversation } = this.#snapshot;
      if (frame.type === "welcome")
        this.#live.welcome(
          this.courseCode,
          frame.rooms.map((r) => ({ room: r.room, unread: r.unread })),
        );
      else if (
        frame.type === "message" &&
        frame.message.moderation.state === "visible"
      )
        this.#live.message(
          frame.message,
          // One that came in a page first was counted by its welcome.
          frame.fresh === true && !(frame.message.id in conversation.byId),
          conversation.you?.directoryId ?? null,
        );
    }
    this.#dispatch({
      type: "frame",
      frame,
      now: this.#now(),
      ...this.#helpLine(frame),
    });
  }

  /**
   * The server's help-line cue (only ever sent to a message's author): shown
   * if this stretch hasn't had its line yet. Only for a message of yours
   * this session holds, so a session that can't show it (another course's,
   * for the list) never uses up the stretch.
   */
  #helpLine(frame: ChatServerFrame): { help?: "show" | "cue" } {
    if (frame.type !== "moderation" || !frame.help) return {};
    const { you, byId } = this.#snapshot.conversation;
    const message = byId[frame.id];
    if (!you || message?.author.directoryId !== you.directoryId) return {};
    return {
      help: claimHelpLine(you.directoryId, this.#now()) ? "show" : "cue",
    };
  }

  /** After every welcome: send what's unanswered again, and catch loaded lists up. */
  #welcomed() {
    for (const pending of this.#pending.values()) {
      // Written before the room first opened: it shows from now.
      if (pending.frame.type === "send") this.#showSending(pending.frame);
      pending.sent = this.#socket.send(pending.frame) || pending.sent;
    }
    // A new socket knows of no room on screen.
    if (this.#looking)
      this.#socket.send({ type: "looking", room: this.#looking });
    // Nothing answers a read, so one made while the socket was down or dying
    // is lost without a word. Markers never go back: saying it twice is safe.
    for (const [room, upTo] of this.#readUpTo)
      this.#socket.send({ type: "read", room, upTo });
    const { lists } = this.#snapshot.conversation;
    for (const [room, list] of Object.entries(lists))
      if (list.loaded)
        void this.#history(room, false).then(() => {
          // `welcome` counted without the reads above.
          const upTo = this.#readUpTo.get(room);
          if (upTo) this.#dispatch({ type: "read", room, upTo });
        });
  }

  #request(frame: Requested, older = false): Promise<ChatResult> {
    const ended = ENDED[this.#snapshot.status];
    if (ended)
      return Promise.resolve({ ok: false, code: ended, retryAfter: null });
    return new Promise((resolve) => {
      const pending: Pending = {
        frame,
        older,
        held:
          frame.type === "history"
            ? listState(this.#snapshot.conversation, frame.room).ids
            : [],
        sent: false,
        resolve,
      };
      this.#pending.set(frame.req, pending);
      pending.sent = this.#socket.send(frame);
    });
  }

  /** Answers everything waiting: no answer is coming. */
  #settleAll(code: ChatErrorCode) {
    // Newest first, so words put back in the field stack in the order written.
    const waiting = [...this.#pending.values()].reverse();
    this.#pending.clear();
    for (const { resolve } of waiting)
      resolve({ ok: false, code, retryAfter: null });
  }

  /** Your message on its way, once the room says who you are. */
  #showSending({ req, room, text, replyTo }: SendFrame) {
    const { you, byId } = this.#snapshot.conversation;
    if (!you || localId(req) in byId) return;
    this.#dispatch({
      type: "sending",
      req,
      room,
      text,
      replyTo,
      at: new Date(this.#now()).toISOString(),
    });
  }

  #history(room: RoomId, older: boolean) {
    const list = listState(this.#snapshot.conversation, room);
    const before = older
      ? (list.ids.find((id) => !id.startsWith("local-")) ?? null)
      : null;
    return this.#request(
      {
        type: "history",
        req: newRequestId(),
        room,
        before,
        limit: PAGE_SIZE,
      },
      older,
    );
  }

  #loading = new Set<string>();

  /** Loads a room's latest messages, once. */
  load(room: RoomId): void {
    const list = listState(this.#snapshot.conversation, room);
    if (list.loaded || this.#loading.has(room)) return;
    this.#loading.add(room);
    void this.#history(room, false).finally(() => this.#loading.delete(room));
  }

  /**
   * The room is on screen: its messages load if they haven't, and "New"
   * starts at what came since you last read it.
   */
  opened(room: RoomId): void {
    this.#dispatch({ type: "opened", room });
    this.load(room);
  }

  loadOlder(room: RoomId): Promise<ChatResult> {
    return this.#history(room, true);
  }

  /**
   * Pages a loaded room's older history until `id` is in it, at most
   * `pages` pages back (a reply's original, a link's message). Whether it
   * is, in the end.
   */
  async loadUntil(
    room: RoomId,
    id: ChatMessageId,
    pages = FIND_PAGES_MAX,
  ): Promise<boolean> {
    for (let page = 0; ; page++) {
      const { conversation } = this.#snapshot;
      const list = listState(conversation, room);
      if (list.ids.includes(id)) return true;
      if (!list.loaded || !list.more || page >= pages) return false;
      if (!(await this.loadOlder(room)).ok) return false;
    }
  }

  async send(
    room: RoomId,
    text: string,
    replyTo: ChatMessageId | null = null,
  ): Promise<ChatResult> {
    const req = newRequestId();
    const frame: SendFrame = { type: "send", req, room, text, replyTo };
    this.#showSending(frame);
    const result = await this.#request(frame);
    if (result.ok && result.message)
      this.#dispatch({ type: "sent", req, message: result.message });
    else if (!result.ok)
      this.#dispatch({
        type: "send-failed",
        req,
        code: result.code,
        ...(result.until ? { until: result.until } : {}),
      });
    // Refused before the room opened: there's no row to say so or keep it.
    if (!result.ok && !(localId(req) in this.#snapshot.conversation.byId))
      return { lost: true, ...result };
    return result;
  }

  /** A failed send, sent again (a new request: the old one was refused). */
  retry(
    req: string,
    room: RoomId,
    text: string,
    replyTo: ChatMessageId | null,
  ) {
    this.#dispatch({ type: "discard", req });
    return this.send(room, text, replyTo);
  }

  /**
   * Hides a refused send now. `send` drops it once the Undo toast is gone;
   * `undo` brings it back, with Try again and Discard, as it was.
   */
  discardLater(req: string): { undo: () => void; send: () => void } {
    const id = localId(req);
    this.#dispatch({ type: "hide", id });
    return {
      undo: () => this.#dispatch({ type: "unhide", id }),
      send: () => this.#dispatch({ type: "remove", id }),
    };
  }

  /**
   * Hides a message you reported, at once (the server hides it on your
   * other devices); `undo` shows it again, for a report taken back.
   */
  hideReported(id: ChatMessageId): { undo: () => void } {
    this.#dispatch({ type: "hide", id });
    return { undo: () => this.#dispatch({ type: "unhide", id }) };
  }

  async edit(
    room: RoomId,
    id: ChatMessageId,
    text: string,
    /** Takes it back while it waits for the connection. One that left stands. */
    signal?: AbortSignal,
  ): Promise<ChatResult> {
    const req = newRequestId();
    const answer = this.#request({ type: "edit", req, room, id, text });
    signal?.addEventListener("abort", () => this.#takeBack(req));
    const result = await answer;
    if (result.ok && result.message)
      this.#dispatch({ type: "upsert", message: result.message });
    return result;
  }

  #takeBack(req: string): void {
    const waiting = this.#pending.get(req);
    if (!waiting || waiting.sent) return;
    this.#pending.delete(req);
    waiting.resolve({
      ok: false,
      code: "bad-frame",
      retryAfter: null,
      canceled: true,
    });
  }

  /**
   * Hides your message now. `send` deletes it, once the Undo toast is gone
   * (it waits while Undo has focus); `undo` brings it back. Closing the
   * session, or the page, sends every delete still waiting. `onRefused`:
   * the server said no, so the message is back.
   */
  deleteLater(
    room: RoomId,
    id: ChatMessageId,
    onRefused?: (code: ChatErrorCode) => void,
  ): { undo: () => void; send: () => Promise<void> } {
    this.#dispatch({ type: "hide", id });
    this.#deletes.set(id, { room, onRefused });
    return {
      undo: () => {
        if (!this.#deletes.delete(id)) return;
        this.#dispatch({ type: "unhide", id });
      },
      send: () => this.#deleteNow(id),
    };
  }

  async #deleteNow(id: ChatMessageId): Promise<void> {
    const waiting = this.#deletes.get(id);
    if (!waiting) return;
    this.#deletes.delete(id);
    const result = await this.#request({
      type: "delete",
      req: newRequestId(),
      room: waiting.room,
      id,
    });
    // A message the room saw comes back as its tombstone ("Message deleted
    // by author"); one only you saw is gone, as is one already gone.
    if (result.ok && result.message) {
      this.#dispatch({ type: "upsert", message: result.message });
      this.#dispatch({ type: "unhide", id });
    } else if (result.ok || result.code === "not-found")
      this.#dispatch({ type: "remove", id });
    else {
      this.#dispatch({ type: "unhide", id });
      if (!this.#closed) waiting.onRefused?.(result.code);
    }
  }

  async react(
    room: RoomId,
    id: ChatMessageId,
    reaction: Reaction,
    on: boolean,
  ): Promise<ChatResult> {
    const you = this.#snapshot.conversation.you;
    const message = this.#snapshot.conversation.byId[id];
    // A message that has all it can hold: the object would say so too.
    if (on && message && !canAddReaction(message.reactions, reaction))
      return { ok: false, code: "full", retryAfter: null };
    // Shown at once; the ack (or the next reactions frame) settles it.
    const had =
      you !== null &&
      (message?.reactions[reaction] ?? []).includes(you.directoryId);
    if (you) this.#showReaction(id, reaction, you.directoryId, on);
    const result = await this.#request({
      type: "react",
      req: newRequestId(),
      room,
      id,
      reaction,
      on,
    });
    // Clicked again since: that click's answer is newer than this one.
    if (result.ok && this.#reacting(id)) return result;
    if (result.ok && result.message)
      this.#dispatch({ type: "upsert", message: result.message });
    // Only yours goes back: the rest of the message may have moved on.
    else if (!result.ok && you)
      this.#showReaction(id, reaction, you.directoryId, had);
    return result;
  }

  /** Whether a click on one of this message's reactions still waits for its answer. */
  #reacting(id: ChatMessageId): boolean {
    for (const { frame } of this.#pending.values())
      if (frame.type === "react" && frame.id === id) return true;
    return false;
  }

  /** Puts one person's reaction on the message as it is now, or takes it off. */
  #showReaction(
    id: ChatMessageId,
    reaction: Reaction,
    who: string,
    on: boolean,
  ) {
    const message = this.#snapshot.conversation.byId[id];
    if (!message) return;
    const { [reaction]: before = [], ...rest } = message.reactions;
    const others = before.filter((d) => d !== who);
    const next = !on
      ? others
      : before.includes(who)
        ? before
        : [...before, who];
    this.#dispatch({
      type: "upsert",
      message: {
        ...message,
        reactions: next.length > 0 ? { ...rest, [reaction]: next } : rest,
      },
    });
  }

  typing(room: RoomId): void {
    const now = this.#now();
    if (now - (this.#typedAt.get(room) ?? 0) < TYPING_EVERY_MS) return;
    // Only one that went: typed while the socket was connecting, the next key
    // after it opens says so, not the first one seconds later.
    if (this.#socket.send({ type: "typing", room }))
      this.#typedAt.set(room, now);
  }

  /**
   * The room on screen in a visible tab, or null for none: what's said there
   * needs no push. Said again after a reconnect.
   */
  looking(room: RoomId | null): void {
    if (room === this.#looking) return;
    this.#looking = room;
    this.#socket.send({ type: "looking", room });
  }

  /** Clears the room's unread count up to its newest message, once per message. */
  read(room: RoomId): void {
    const newest = newestInRoom(this.#snapshot.conversation, room);
    if (newest) this.readUpTo(room, newest.id);
  }

  /** Reads a room up to a message this session may not have loaded (the list's "Mark read"). */
  readUpTo(room: RoomId, id: ChatMessageId): void {
    this.#allRead(room);
    if (this.#readUpTo.get(room) === id) return;
    this.#readUpTo.set(room, id);
    this.#socket.send({ type: "read", room, upTo: id });
  }

  #allRead(room: RoomId) {
    const { conversation } = this.#snapshot;
    const next = conversationReducer(conversation, { type: "read", room });
    // Asked for on every look at the room: nothing new to read is no change.
    if (next !== conversation)
      this.#set({ ...this.#snapshot, conversation: next });
  }

  setRooms(rooms: readonly RoomId[]): void {
    this.#socket.setRooms(rooms);
  }

  /** Opens the socket again, after it gave up. */
  reconnect(): void {
    this.#socket.reconnect();
  }

  close(): void {
    this.#closed = true;
    if (typeof window !== "undefined")
      window.removeEventListener("pagehide", this.#sendDeletes);
    // Deletes waiting out their undo leave now (a send is synchronous).
    this.#sendDeletes();
    this.#socket.close();
    this.#live?.status(this.courseCode, false);
    if (liveSessions.get(this.courseCode) === this)
      liveSessions.delete(this.courseCode);
    // Newest first, as in `#settleAll`.
    for (const { sent, resolve } of [...this.#pending.values()].reverse())
      resolve({
        ok: false,
        code: "bad-frame",
        retryAfter: null,
        // One that went out most likely arrived: only the rest are lost.
        lost: !sent,
      });
    this.#pending.clear();
    this.#listeners.clear();
  }
}

/** A session's conversation and its connection, as they change. */
export function useSessionSnapshot(
  session: CourseChatSession | null,
): SessionSnapshot | null {
  return useSyncExternalStore(
    session?.subscribe ?? noSubscribe,
    session?.getSnapshot ?? noSnapshot,
    noSnapshot,
  );
}

const noSubscribe = () => () => {};
const noSnapshot = (): SessionSnapshot | null => null;
