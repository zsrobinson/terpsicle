import type {
  ChatAuthor,
  ChatErrorCode,
  ChatMessage,
  ChatMessageId,
  ChatRequestId,
  ChatRoomState,
  ChatServerFrame,
  RoomId,
} from "../schema";
import { replyQuote, unavailablePreview } from "./replies";

// One course's conversation as the app holds it (V2.md §8.6): the messages
// it has seen per room (replies among them, in time order), what it's still
// sending, who's typing, and the rooms `welcome` described. A reducer over
// the socket's frames and the app's own sends, so the rules (who drops a
// withdrawn message, what a reply quotes, how pages merge) are tested here
// without a socket.

/** How long someone shows as typing after their last `typing` frame. */
export const TYPING_SHOWS_MS = 6_000;

/**
 * A message as the app shows it: the server's, or one of yours it hasn't
 * acknowledged yet (`local`), whose id is `local-<req>`.
 */
export type ChatItem = ChatMessage & {
  readonly local?: {
    readonly req: ChatRequestId;
    /** `sending` until the ack; `failed` with why when the server refused it. */
    readonly state: "sending" | "failed";
    readonly error?: ChatErrorCode;
    /** When the owner's stop ends, for a send it refused (V2 §10). */
    readonly until?: string;
  };
};

/** A room's messages, replies included, oldest first. */
export type ChatList = {
  readonly ids: readonly ChatMessageId[];
  /** Older messages remain on the server. */
  readonly more: boolean;
  /** A page has arrived: an empty list means an empty room. */
  readonly loaded: boolean;
};

export type Typist = {
  readonly directoryId: string;
  readonly name: string;
  /** Epoch ms. */
  readonly until: number;
};

export type Conversation = {
  readonly you: ChatAuthor | null;
  /** The rooms the last `welcome` let you follow, with members and unread counts. */
  readonly rooms: Readonly<Record<RoomId, ChatRoomState>>;
  readonly byId: Readonly<Record<ChatMessageId, ChatItem>>;
  /** By room. */
  readonly lists: Readonly<Record<RoomId, ChatList>>;
  readonly typing: Readonly<Record<RoomId, readonly Typist[]>>;
  /** The first message you hadn't read when you opened the room ("New"). */
  readonly firstUnread: Readonly<Record<RoomId, ChatMessageId>>;
  /** Messages taken down while you had them, and whether you'd read them. */
  readonly withdrawn: Readonly<
    Record<
      ChatMessageId,
      {
        readonly room: RoomId;
        readonly createdAt: string;
        readonly unread: boolean;
      }
    >
  >;
  /** Messages deleted since `welcome` that this tab never had. */
  readonly goneUnseen: ReadonlySet<ChatMessageId>;
  /** Messages you deleted that can still be undone: hidden, not yet sent. */
  readonly hidden: ReadonlySet<ChatMessageId>;
  /** Your message the help line shows under (./help-line), if any. Never kept. */
  readonly helpFor: ChatMessageId | null;
  /** Your messages that earned the help line, shown or not: nothing asks for notifications under them. */
  readonly helpCued: ReadonlySet<ChatMessageId>;
};

export type ConversationAction =
  | {
      readonly type: "frame";
      readonly frame: ChatServerFrame;
      readonly now: number;
      /**
       * A `moderation` frame's help-line cue about a message of yours that
       * the session decided on (./help-line): `show` puts the line under it,
       * `cue` only notes it (the stretch already had its line). In the same
       * action, so no state ever has the decision without the cue.
       */
      readonly help?: "show" | "cue";
    }
  /** A page you asked for; `older` when it came from "Load older". */
  | {
      readonly type: "page";
      readonly frame: Extract<ChatServerFrame, { type: "page" }>;
      readonly older: boolean;
      /**
       * What the room listed when it was asked for. A latest page with none
       * of those doesn't join on, and one it should have and doesn't has
       * gone meanwhile.
       */
      readonly held: readonly ChatMessageId[];
    }
  /** You opened the room: "New" starts at what came since you last read it. */
  | { readonly type: "opened"; readonly room: RoomId }
  /** You've seen the room's newest message, or as far as `upTo`. */
  | {
      readonly type: "read";
      readonly room: RoomId;
      readonly upTo?: ChatMessageId;
    }
  /** A message or its new version, from an ack. */
  | { readonly type: "upsert"; readonly message: ChatMessage }
  | {
      readonly type: "sending";
      readonly req: ChatRequestId;
      readonly room: RoomId;
      readonly text: string;
      readonly replyTo: ChatMessageId | null;
      /** ISO time, for ordering. */
      readonly at: string;
    }
  | {
      readonly type: "sent";
      readonly req: ChatRequestId;
      readonly message: ChatMessage;
    }
  | {
      readonly type: "send-failed";
      readonly req: ChatRequestId;
      readonly code: ChatErrorCode;
      readonly until?: string;
    }
  /** Your failed send, dropped (or retried under a new request id). */
  | { readonly type: "discard"; readonly req: ChatRequestId }
  | { readonly type: "hide"; readonly id: ChatMessageId }
  | { readonly type: "unhide"; readonly id: ChatMessageId }
  | { readonly type: "remove"; readonly id: ChatMessageId };

export function emptyConversation(): Conversation {
  return {
    you: null,
    rooms: {},
    byId: {},
    lists: {},
    typing: {},
    firstUnread: {},
    withdrawn: {},
    goneUnseen: new Set(),
    hidden: new Set(),
    helpFor: null,
    helpCued: new Set(),
  };
}

export const localId = (req: ChatRequestId): ChatMessageId => `local-${req}`;

const EMPTY_LIST: ChatList = { ids: [], more: false, loaded: false };

function order(
  byId: Readonly<Record<ChatMessageId, ChatItem>>,
): (a: ChatMessageId, b: ChatMessageId) => number {
  return (a, b) => {
    const x = byId[a];
    const y = byId[b];
    // Yours still sending go last, in the order you sent them.
    const lx = x?.local ? 1 : 0;
    const ly = y?.local ? 1 : 0;
    if (lx !== ly) return lx - ly;
    return (
      (x?.createdAt ?? "").localeCompare(y?.createdAt ?? "") ||
      a.localeCompare(b)
    );
  };
}

function keyOf(m: Pick<ChatMessage, "room">): RoomId {
  return m.room;
}

/** Adds ids to a list (once each) and re-sorts it. */
function withIds(
  state: Conversation,
  byId: Record<ChatMessageId, ChatItem>,
  key: string,
  ids: readonly ChatMessageId[],
  patch: Partial<ChatList> = {},
): Record<string, ChatList> {
  const list = state.lists[key] ?? EMPTY_LIST;
  const all = [...new Set([...list.ids, ...ids])].sort(order(byId));
  return { ...state.lists, [key]: { ...list, ...patch, ids: all } };
}

function withoutId(
  lists: Readonly<Record<string, ChatList>>,
  key: string,
  id: ChatMessageId,
): Record<string, ChatList> {
  const list = lists[key];
  if (!list?.ids.includes(id)) return { ...lists };
  return {
    ...lists,
    [key]: { ...list, ids: list.ids.filter((x) => x !== id) },
  };
}

function upsert(state: Conversation, message: ChatItem): Conversation {
  const before = state.byId[message.id];
  const byId = { ...state.byId, [message.id]: message };
  let lists: Record<string, ChatList> = { ...state.lists };
  // A message never changes rooms, but be safe about stale copies.
  if (before && keyOf(before) !== keyOf(message))
    lists = withoutId(lists, keyOf(before), message.id);
  lists = withIds({ ...state, lists }, byId, keyOf(message), [message.id]);
  return { ...state, byId, lists };
}

function remove(state: Conversation, id: ChatMessageId): Conversation {
  const message = state.byId[id];
  if (!message) return state;
  const { [id]: _gone, ...byId } = state.byId;
  return { ...state, byId, lists: withoutId(state.lists, keyOf(message), id) };
}

/**
 * A message classmates can no longer see: gone from the list, and the
 * replies quoting it say the original was deleted, so a quote never keeps
 * words that were withdrawn.
 */
function withdraw(state: Conversation, id: ChatMessageId): Conversation {
  const next = remove(state, id);
  let byId: Record<ChatMessageId, ChatItem> | null = null;
  for (const m of Object.values(next.byId))
    if (m.replyTo === id && !m.replyPreview?.deleted) {
      byId ??= { ...next.byId };
      byId[m.id] = { ...m, replyPreview: unavailablePreview(id) };
    }
  return byId ? { ...next, byId } : next;
}

/** Someone's message has landed: they're done typing it. */
function stoppedTyping(state: Conversation, m: ChatMessage): Conversation {
  const typists = state.typing[m.room];
  if (!typists?.some((t) => t.directoryId === m.author.directoryId))
    return state;
  return {
    ...state,
    typing: {
      ...state.typing,
      [m.room]: typists.filter((t) => t.directoryId !== m.author.directoryId),
    },
  };
}

function isYours(state: Conversation, m: ChatMessage): boolean {
  return state.you !== null && m.author.directoryId === state.you.directoryId;
}

/** Sets how many messages you haven't read in a room you follow. */
function withUnread(
  state: Conversation,
  room: RoomId,
  unread: number,
): Conversation {
  const had = state.rooms[room];
  if (!had || had.unread === unread) return state;
  return { ...state, rooms: { ...state.rooms, [room]: { ...had, unread } } };
}

/** You've read `room` as far as a message from `at` (all of it, with none). */
function seen(
  state: Conversation,
  room: RoomId,
  at: string | undefined,
): Conversation {
  const read = Object.entries(state.withdrawn).filter(
    ([, was]) =>
      was.unread &&
      was.room === room &&
      (at === undefined || was.createdAt <= at),
  );
  if (read.length === 0) return state;
  const withdrawn = { ...state.withdrawn };
  for (const [id, was] of read) withdrawn[id] = { ...was, unread: false };
  return { ...state, withdrawn };
}

/** Its author deleted it: off the count, or marked as maybe in it, if this tab never had it. */
function deletedSince(state: Conversation, id: ChatMessageId): Conversation {
  if (id in state.byId) return uncounted(state, id);
  const { [id]: _gone, ...withdrawn } = state.withdrawn;
  // Taken off already.
  if (id in state.withdrawn) return { ...state, withdrawn };
  return { ...state, goneUnseen: new Set(state.goneUnseen).add(id) };
}

/**
 * Taken down, perhaps only while an edit is checked or until you undo your
 * report: if it's back, it counts again only if you hadn't read it.
 */
function takenDown(state: Conversation, id: ChatMessageId): Conversation {
  const m = state.byId[id];
  if (!m) return state;
  const next = uncounted(state, id);
  const { room, createdAt } = m;
  const was = { room, createdAt, unread: next !== state };
  return { ...next, withdrawn: { ...next.withdrawn, [id]: was } };
}

/**
 * A classmate's message the room hadn't seen is one more you haven't read,
 * until `read`.
 */
function counted(
  state: Conversation,
  { message: m, fresh }: Extract<ChatServerFrame, { type: "message" }>,
): Conversation {
  const { [m.id]: was, ...withdrawn } = state.withdrawn;
  if (was && !(m.id in state.byId)) {
    const unread = (state.rooms[m.room]?.unread ?? 0) + (was.unread ? 1 : 0);
    return withUnread({ ...state, withdrawn }, m.room, unread);
  }
  if (!fresh || m.id in state.byId || isYours(state, m)) return state;
  return withUnread(state, m.room, (state.rooms[m.room]?.unread ?? 0) + 1);
}

/** A message the unread count is of: someone else's, still there to read. */
function countable(state: Conversation, id: ChatMessageId): boolean {
  const m = state.byId[id];
  return m?.moderation.state === "visible" && !m.deleted && !isYours(state, m);
}

/**
 * The listed messages the unread count is of, oldest first. One deleted
 * before this tab had it may be in the count, so it takes its place there.
 */
function unreadIds(state: Conversation, room: RoomId): ChatMessageId[] {
  const unread = state.rooms[room]?.unread ?? 0;
  if (unread <= 0) return [];
  return (state.lists[room]?.ids ?? [])
    .filter((id) => countable(state, id) || state.goneUnseen.has(id))
    .slice(-unread)
    .filter((id) => countable(state, id));
}

/** One you hadn't read has gone, so it's no longer one to read. */
function uncounted(state: Conversation, id: ChatMessageId): Conversation {
  const room = state.byId[id]?.room;
  if (!room || !unreadIds(state, room).includes(id)) return state;
  return withUnread(state, room, (state.rooms[room]?.unread ?? 1) - 1);
}

/**
 * What's unread once you've read as far as `id`: other people's messages
 * listed after it, and never more than the count was, since you may have read
 * further on another device.
 */
function unreadAfter(
  state: Conversation,
  room: RoomId,
  id: ChatMessageId,
): number {
  const ids = state.lists[room]?.ids ?? [];
  const at = ids.indexOf(id);
  const unread = state.rooms[room]?.unread ?? 0;
  if (at === -1) return unread;
  const after = ids.slice(at + 1).filter((later) => countable(state, later));
  return Math.min(unread, after.length);
}

/** Puts "New" where what you haven't read in a room starts, or takes it away. */
function markNew(state: Conversation, room: RoomId): Conversation {
  // The count is of other people's messages: yours, sent or not, don't use
  // it up.
  const [first] = unreadIds(state, room);
  if (state.firstUnread[room] === first) return state;
  const { [room]: _was, ...others } = state.firstUnread;
  return {
    ...state,
    firstUnread: first ? { ...others, [room]: first } : others,
  };
}

function applyFrame(
  state: Conversation,
  frame: ChatServerFrame,
  now: number,
): Conversation {
  switch (frame.type) {
    case "welcome":
      return {
        ...state,
        you: frame.you,
        rooms: Object.fromEntries(frame.rooms.map((r) => [r.room, r])),
        // Its counts are of what's up now.
        goneUnseen: new Set(),
      };
    case "message":
      return stoppedTyping(
        upsert(
          frame.message.deleted
            ? deletedSince(state, frame.message.id)
            : counted(state, frame),
          frame.message,
        ),
        frame.message,
      );
    case "deleted":
      return withdraw(uncounted(state, frame.id), frame.id);
    case "reactions": {
      const message = state.byId[frame.id];
      if (!message) return state;
      return {
        ...state,
        byId: {
          ...state.byId,
          [frame.id]: { ...message, reactions: frame.reactions },
        },
      };
    }
    case "moderation": {
      const message = state.byId[frame.id];
      if (!message) return state;
      // Classmates drop a message that's been withdrawn (held, removed or
      // being re-checked after an edit); its author keeps it, with a note.
      if (frame.moderation.state === "removed" && !isYours(state, message))
        return withdraw(takenDown(state, frame.id), frame.id);
      return {
        ...state,
        byId: {
          ...state.byId,
          [frame.id]: { ...message, moderation: frame.moderation },
        },
      };
    }
    case "typing": {
      if (state.you?.directoryId === frame.who.directoryId) return state;
      const others = (state.typing[frame.room] ?? []).filter(
        (t) => t.directoryId !== frame.who.directoryId && t.until > now,
      );
      return {
        ...state,
        typing: {
          ...state.typing,
          [frame.room]: [
            ...others,
            { ...frame.who, until: now + TYPING_SHOWS_MS },
          ],
        },
      };
    }
    // Pages come through `page` (the session knows whether they're older);
    // acks and errors through the session's own requests.
    case "page":
    case "ack":
    case "error":
      return state;
  }
}

function applyPage(
  state: Conversation,
  frame: Extract<ChatServerFrame, { type: "page" }>,
  older: boolean,
  held: readonly ChatMessageId[],
): Conversation {
  const byId: Record<ChatMessageId, ChatItem> = { ...state.byId };
  const withdrawn = { ...state.withdrawn };
  for (const m of frame.messages) {
    byId[m.id] = m;
    // Back up, and in the counts the page came with.
    delete withdrawn[m.id];
  }
  const key = frame.room;
  const list = state.lists[key] ?? EMPTY_LIST;
  const pageIds = frame.messages.map((m) => m.id);
  // A later latest page (after a reconnect) catches up. When it doesn't
  // reach what was already listed, more arrived than a page holds: the old
  // part no longer joins on, so the list starts over from the page, with what
  // came since it was asked for and yours that haven't gone out.
  const catchUp = !older && list.loaded;
  const gap = catchUp && frame.more && !held.some((id) => pageIds.includes(id));
  const old = new Set(held);
  const lists = gap
    ? {
        ...state.lists,
        [key]: {
          ...EMPTY_LIST,
          ids: list.ids.filter((id) => byId[id]?.local || !old.has(id)),
        },
      }
    : state.lists;
  // "Load older" and a first page say whether older messages remain; a
  // catch-up leaves that as it was.
  const more = catchUp && !gap ? list.more : frame.more;
  const next: Conversation = {
    ...state,
    byId,
    withdrawn,
    lists: withIds({ ...state, lists }, byId, key, pageIds, {
      more,
      loaded: true,
    }),
  };
  if (catchUp && !gap) return withoutMissing(next, frame, held);
  // The room's first page: mark where what you hadn't read starts.
  return list.loaded ? next : markNew(next, frame.room);
}

/**
 * After a reconnect, drops what went while nobody was told (reported away,
 * taken down, or its author's account deleted): held before the page was
 * asked for, new enough to be on it, and not there.
 */
function withoutMissing(
  state: Conversation,
  frame: Extract<ChatServerFrame, { type: "page" }>,
  held: readonly ChatMessageId[],
): Conversation {
  const there = new Set(frame.messages.map((m) => m.id));
  const oldest = frame.more ? frame.messages[0]?.createdAt : "";
  if (oldest === undefined) return state;
  let next = state;
  for (const id of held) {
    const message = state.byId[id];
    if (message && !message.local && !there.has(id))
      if (message.createdAt > oldest) next = withdraw(next, id);
  }
  return next;
}

export function conversationReducer(
  state: Conversation,
  action: ConversationAction,
): Conversation {
  switch (action.type) {
    case "frame": {
      const next = applyFrame(state, action.frame, action.now);
      if (!action.help || action.frame.type !== "moderation") return next;
      const id = action.frame.id;
      const message = next.byId[id];
      if (!message || !isYours(next, message)) return next;
      return {
        ...next,
        helpCued: new Set([...next.helpCued, id]),
        helpFor: action.help === "show" ? id : next.helpFor,
      };
    }
    case "page":
      return applyPage(state, action.frame, action.older, action.held);
    case "opened":
      // Until its first page is in, that marks it.
      return state.lists[action.room]?.loaded
        ? markNew(state, action.room)
        : state;
    case "read":
      return withUnread(
        seen(
          state,
          action.room,
          action.upTo === undefined
            ? newestInRoom(state, action.room)?.createdAt
            : (state.byId[action.upTo]?.createdAt ?? ""),
        ),
        action.room,
        action.upTo === undefined
          ? 0
          : unreadAfter(state, action.room, action.upTo),
      );
    case "upsert":
      return upsert(state, action.message);
    case "sending": {
      if (!state.you) return state;
      const item: ChatItem = {
        id: localId(action.req),
        room: action.room,
        author: state.you,
        text: action.text,
        createdAt: action.at,
        editedAt: null,
        replyTo: action.replyTo,
        replyPreview: null,
        reactions: {},
        moderation: { state: "held", reason: "checking" },
        deleted: false,
        local: { req: action.req, state: "sending" },
      };
      // Quoted from the original as it's loaded now, until the ack's own.
      return upsert(state, { ...item, replyPreview: replyQuote(state, item) });
    }
    case "sent":
      return upsert(remove(state, localId(action.req)), action.message);
    case "send-failed": {
      const id = localId(action.req);
      const message = state.byId[id];
      if (!message?.local) return state;
      return {
        ...state,
        byId: {
          ...state.byId,
          [id]: {
            ...message,
            local: {
              req: action.req,
              state: "failed",
              error: action.code,
              ...(action.until ? { until: action.until } : {}),
            },
          },
        },
      };
    }
    case "discard":
      return remove(state, localId(action.req));
    case "hide":
      return { ...state, hidden: new Set([...state.hidden, action.id]) };
    case "unhide": {
      const hidden = new Set(state.hidden);
      hidden.delete(action.id);
      return { ...state, hidden };
    }
    case "remove": {
      const hidden = new Set(state.hidden);
      hidden.delete(action.id);
      return { ...remove(state, action.id), hidden };
    }
  }
}

/** A room's messages as they show: oldest first, replies included, without hidden ones. */
export function listed(state: Conversation, room: RoomId): ChatItem[] {
  const list = state.lists[room];
  if (!list) return [];
  return list.ids.flatMap((id) => {
    const m = state.byId[id];
    return m && !state.hidden.has(id) ? [m] : [];
  });
}

/**
 * Whether a message you're answering still shows in its room. Null when
 * what's loaded can't say: nothing yet, or only newer messages.
 */
export function stillThere(
  state: Conversation,
  room: RoomId,
  target: Pick<ChatMessage, "id" | "createdAt">,
): boolean | null {
  if (listed(state, room).some((m) => m.id === target.id)) return true;
  const { ids, more, loaded } = listState(state, room);
  if (!loaded) return null;
  const oldest = ids[0] ? state.byId[ids[0]] : undefined;
  const reached =
    oldest && !oldest.local && oldest.createdAt < target.createdAt;
  return more && !reached ? null : false;
}

export function listState(state: Conversation, room: RoomId): ChatList {
  return state.lists[room] ?? EMPTY_LIST;
}

/**
 * When the next of a room's typists (`Conversation.typing`) stops showing,
 * epoch ms, or null when nobody is still showing: the room wakes then, not
 * on a clock ticking every second.
 */
export function typingEndsAt(
  typists: readonly Typist[],
  now: number,
): number | null {
  let soonest: number | null = null;
  for (const t of typists)
    if (t.until > now && (soonest === null || t.until < soonest))
      soonest = t.until;
  return soonest;
}

/**
 * The newest message in a room that came from the server: reading up to it
 * clears the room's unread count.
 */
export function newestInRoom(
  state: Conversation,
  room: RoomId,
): ChatItem | null {
  let newest: ChatItem | null = null;
  for (const m of Object.values(state.byId)) {
    if (m.room !== room || m.local) continue;
    if (
      !newest ||
      m.createdAt > newest.createdAt ||
      (m.createdAt === newest.createdAt && m.id > newest.id)
    )
      newest = m;
  }
  return newest;
}
