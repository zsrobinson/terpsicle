import { describe, expect, it } from "vitest";
import {
  aChatAuthor,
  aChatMessage,
  aReplyPreview,
  fixtureTermId,
} from "~/fixtures";
import {
  type ChatMessage,
  type ChatServerFrame,
  courseRoomId,
  sectionRoomId,
} from "../schema";
import {
  type Conversation,
  conversationReducer,
  emptyConversation,
  listed,
  listState,
  localId,
  newestInRoom,
  stillThere,
  TYPING_SHOWS_MS,
  typingEndsAt,
} from "./conversation";
import { chatMessageRef } from "./messages";
import { replyQuote } from "./replies";

const room = courseRoomId(fixtureTermId, "CMSC351");
const section = sectionRoomId(fixtureTermId, "CMSC351", "0101");
const me = aChatAuthor({ directoryId: "tstudent", name: "Test Student" });
const noor = aChatAuthor();
const NOW = Date.parse("2026-09-25T12:00:00.000Z");

const at = (minute: number) => new Date(NOW + minute * 60_000).toISOString();

const msg = (
  id: string,
  minute: number,
  overrides: Partial<ChatMessage> = {},
) => aChatMessage({ id, createdAt: at(minute), ...overrides });

function run(...actions: Parameters<typeof conversationReducer>[1][]) {
  return actions.reduce(conversationReducer, emptyConversation());
}

const frame = (f: ChatServerFrame) =>
  ({ type: "frame", frame: f, now: NOW }) as const;

const welcome = (unread = 0) =>
  frame({
    type: "welcome",
    protocol: 1,
    you: me,
    rooms: [
      { room, members: 42, unread, writable: true },
      { room: section, members: 9, unread: 0, writable: true },
    ],
  });

const page = (
  messages: ChatMessage[],
  more = false,
  older = false,
  held: string[] = [],
) =>
  ({
    type: "page",
    older,
    held,
    frame: {
      type: "page",
      req: "r1",
      room,
      messages,
      more,
    },
  }) as const;

const ids = (state: Conversation) => listed(state, room).map((m) => m.id);

describe("conversationReducer", () => {
  it("keeps who you are and the rooms from welcome", () => {
    const state = run(welcome());
    expect(state.you).toEqual(me);
    expect(state.rooms[room]?.members).toBe(42);
  });

  it("merges pages oldest first, and remembers whether older ones remain", () => {
    let state = run(welcome(), page([msg("m3", 3), msg("m4", 4)], true));
    expect(ids(state)).toEqual(["m3", "m4"]);
    expect(listState(state, room)).toMatchObject({ loaded: true, more: true });
    state = conversationReducer(
      state,
      page([msg("m1", 1), msg("m2", 2)], false, true),
    );
    expect(ids(state)).toEqual(["m1", "m2", "m3", "m4"]);
    expect(listState(state, room).more).toBe(false);
    // A catch-up after reconnecting adds what's new and keeps "more".
    state = conversationReducer(
      state,
      page([msg("m4", 4), msg("m5", 5)], true, false, ids(state)),
    );
    expect(ids(state)).toEqual(["m1", "m2", "m3", "m4", "m5"]);
    expect(listState(state, room).more).toBe(false);
    // More arrived than a page holds: the list starts over from the new page.
    state = conversationReducer(
      state,
      page([msg("m8", 8), msg("m9", 9)], true, false, ids(state)),
    );
    expect(ids(state)).toEqual(["m8", "m9"]);
    expect(listState(state, room).more).toBe(true);
  });

  it("starts over from a page that doesn't join on, whatever came while it was asked for", () => {
    const sending = (req: string) =>
      ({
        type: "sending",
        req,
        room,
        text: "still here",
        replyTo: null,
        at: at(5),
      }) as const;
    let state = run(
      welcome(),
      page([msg("m1", 1), msg("m2", 2)]),
      sending("r8"),
      sending("r9"),
    );
    const held = [...listState(state, room).ids];
    // Back online: one goes out, a classmate writes, and then the page comes.
    state = conversationReducer(state, {
      type: "sent",
      req: "r8",
      message: msg("m8", 8, { author: me }),
    });
    state = conversationReducer(
      state,
      frame({ type: "message", message: msg("m9", 9) }),
    );
    state = conversationReducer(
      state,
      page([msg("m7", 7), msg("m8", 8)], true, false, held),
    );
    // Not m1 and m2, with a hole after them that nothing says is there.
    expect(ids(state)).toEqual(["m7", "m8", "m9", localId("r9")]);
    expect(listState(state, room).more).toBe(true);
  });

  it("can load older messages of a room that was empty before a page's worth came", () => {
    const state = run(
      welcome(),
      page([]),
      page([msg("m8", 8), msg("m9", 9)], true),
    );
    expect(listState(state, room).more).toBe(true);
  });

  it("marks the first unread message when the room first loads", () => {
    const state = run(
      welcome(2),
      page([msg("m1", 1), msg("m2", 2), msg("m3", 3)]),
    );
    expect(state.firstUnread[room]).toBe("m2");
    expect(run(welcome(0), page([msg("m1", 1)])).firstUnread[room]).toBe(
      undefined,
    );
  });

  it("starts New at the first unread, not counting yours, and counts what came since welcome", () => {
    const mine = { author: me };
    expect(
      run(
        welcome(2),
        page([msg("m1", 1), msg("m2", 2), msg("m3", 3, mine), msg("m4", 4)]),
      ).firstUnread[room],
    ).toBe("m2");
    // One more came in while you were in another room of the course.
    expect(
      run(
        welcome(1),
        frame({ type: "message", message: msg("m4", 4), fresh: true }),
        page([msg("m1", 1), msg("m2", 2), msg("m3", 3), msg("m4", 4)]),
      ).firstUnread[room],
    ).toBe("m3");
  });

  it("never counts a deleted message, so New doesn't move up to one you've read", () => {
    const three = [msg("m1", 1), msg("m2", 2), msg("m3", 3)];
    const gone = msg("m2", 2, { deleted: true, text: "" });
    const open = { type: "opened", room } as const;
    for (const action of [
      frame({ type: "message", message: gone }),
      frame({ type: "deleted", room, id: "m2" }),
    ]) {
      const state = run(welcome(2), page(three), action, open);
      expect(state.rooms[room]?.unread).toBe(1);
      expect(state.firstUnread[room]).toBe("m3");
    }
    // One you'd read already takes nothing off.
    const read = run(
      welcome(1),
      page(three),
      frame({ type: "message", message: gone }),
    );
    expect(read.rooms[room]?.unread).toBe(1);
  });

  it("counts an unread message again once its edit is checked", () => {
    const open = { type: "opened", room } as const;
    const removed = frame({
      type: "moderation",
      room,
      id: "m3",
      moderation: { state: "removed" },
    });
    const edited = frame({
      type: "message",
      message: msg("m3", 3, { editedAt: at(9) }),
    });
    const three = page([msg("m1", 1), msg("m2", 2), msg("m3", 3)]);
    const state = run(welcome(2), three, removed, edited, open);
    expect(state.rooms[room]?.unread).toBe(2);
    expect(state.firstUnread[room]).toBe("m2");
    // It wasn't there to read when you read the rest.
    const read = { type: "read", room } as const;
    const away = run(welcome(2), three, removed, read, edited, open);
    expect(away.rooms[room]?.unread).toBe(1);
    expect(away.firstUnread[room]).toBe("m3");
    // You've read past it since.
    const later = frame({ type: "message", message: msg("m4", 4) });
    expect(
      run(welcome(2), three, removed, later, read, edited).rooms[room]?.unread,
    ).toBe(0);
  });

  it("doesn't count one you'd read as new when it's back, as after undoing a report", () => {
    const state = run(
      welcome(0),
      page([msg("m1", 1), msg("m2", 2), msg("m3", 3)]),
      frame({
        type: "moderation",
        room,
        id: "m2",
        moderation: { state: "removed" },
      }),
      // A reconnect doesn't forget it.
      welcome(0),
      frame({ type: "message", message: msg("m2", 2) }),
      { type: "opened", room },
    );
    expect(state.rooms[room]?.unread).toBe(0);
    expect(state.firstUnread[room]).toBeUndefined();
  });

  it("starts New after what you'd read when one was deleted before you opened the room", () => {
    const gone = msg("m2", 2, { deleted: true, text: "" });
    const state = run(
      welcome(2),
      frame({ type: "message", message: gone }),
      page([msg("m1", 1), gone, msg("m3", 3)]),
    );
    expect(state.firstUnread[room]).toBe("m3");
  });

  it("keeps the lower count when you read further on another device", () => {
    const state = run(
      welcome(0),
      page([msg("m1", 1), msg("m2", 2), msg("m3", 3)]),
      { type: "read", room, upTo: "m1" },
      { type: "opened", room },
    );
    expect(state.rooms[room]?.unread).toBe(0);
    expect(state.firstUnread[room]).toBeUndefined();
  });

  it("marks what came since you last read a room each time you open it", () => {
    const open = { type: "opened", room } as const;
    let state = run(
      welcome(),
      // One lands before the room's first page is asked for.
      frame({ type: "message", message: msg("m2", 2), fresh: true }),
      page([msg("m1", 1), msg("m2", 2)]),
    );
    expect(state.firstUnread[room]).toBe("m2");
    state = conversationReducer(state, { type: "read", room });
    // It stays while you're there, and is gone when you come back.
    expect(state.firstUnread[room]).toBe("m2");
    state = conversationReducer(state, open);
    expect(state.firstUnread[room]).toBeUndefined();
    for (const action of [
      frame({ type: "message", message: msg("m3", 3), fresh: true }),
      // Reworded before it was posted: new to you all the same.
      frame({
        type: "message",
        message: msg("m4", 4, { editedAt: msg("m4", 5).createdAt }),
        fresh: true,
      }),
      // An edit isn't another message, and yours is never unread.
      frame({
        type: "message",
        message: msg("m4", 4, { editedAt: msg("m4", 5).createdAt }),
      }),
    ])
      state = conversationReducer(state, action);
    expect(state.rooms[room]?.unread).toBe(2);
    expect(conversationReducer(state, open).firstUnread[room]).toBe("m3");
    expect(
      run(
        welcome(),
        frame({
          type: "message",
          message: msg("m1", 1, { author: me }),
          fresh: true,
        }),
      ).rooms[room]?.unread,
    ).toBe(0);
  });

  it("lists replies in the room's stream, in time order", () => {
    const state = run(
      welcome(),
      page([msg("m1", 1), msg("m3", 3)]),
      frame({ type: "message", message: msg("r1", 2, { replyTo: "m1" }) }),
      frame({ type: "message", message: msg("r2", 4, { replyTo: "r1" }) }),
    );
    expect(ids(state)).toEqual(["m1", "r1", "m3", "r2"]);
  });

  it("quotes a reply's original as it's loaded, else as the server sent it", () => {
    let state = run(
      welcome(),
      page([
        msg("m1", 1, { text: "is the midterm   cumulative?" }),
        msg("r1", 2, { replyTo: "m1" }),
        msg("r2", 3, {
          replyTo: "m0",
          replyPreview: aReplyPreview({ id: "m0", text: "older words" }),
        }),
      ]),
    );
    const quote = (id: string) => {
      const item = state.byId[id];
      return item ? replyQuote(state, item) : undefined;
    };
    expect(quote("r1")).toEqual({
      id: "m1",
      authorName: noor.name,
      text: "is the midterm cumulative?",
      deleted: false,
    });
    expect(quote("r2")).toMatchObject({ id: "m0", text: "older words" });
    expect(quote("m1")).toBeNull();
    // Edited, then deleted by its author: the quote follows at once.
    state = conversationReducer(
      state,
      frame({
        type: "message",
        message: msg("m1", 1, { text: "never mind", editedAt: at(5) }),
      }),
    );
    expect(quote("r1")?.text).toBe("never mind");
    state = conversationReducer(
      state,
      frame({
        type: "message",
        message: msg("m1", 1, { text: "", deleted: true }),
      }),
    );
    expect(quote("r1")).toEqual({
      id: "m1",
      authorName: "",
      text: "",
      deleted: true,
    });
  });

  it("forgets a withdrawn original's words in the replies that quote it", () => {
    let state = run(
      welcome(),
      page([msg("m1", 1), msg("r1", 2, { replyTo: "m1" })]),
      frame({
        type: "moderation",
        room,
        id: "m1",
        moderation: { state: "removed" },
      }),
    );
    expect(state.byId.r1?.replyPreview).toMatchObject({ deleted: true });
    state = run(
      welcome(),
      page([msg("m1", 1), msg("r1", 2, { replyTo: "m1" })]),
      frame({ type: "deleted", room, id: "m1" }),
    );
    const r1 = state.byId.r1;
    expect(r1 && replyQuote(state, r1)).toMatchObject({ deleted: true });
  });

  it("quotes the original in your reply while it's sending", () => {
    const state = run(welcome(), page([msg("m1", 1, { text: "hi all" })]), {
      type: "sending",
      req: "q1",
      room,
      text: "hey",
      replyTo: "m1",
      at: at(2),
    });
    expect(state.byId[localId("q1")]?.replyPreview).toMatchObject({
      id: "m1",
      authorName: noor.name,
      text: "hi all",
    });
  });

  it("shows your send at once, then swaps in the server's copy", () => {
    let state = run(welcome(), page([msg("m1", 1)]), {
      type: "sending",
      req: "q1",
      room,
      text: "hi",
      replyTo: null,
      at: at(0),
    });
    // Still sending: last, even though its time is earlier.
    expect(ids(state)).toEqual(["m1", localId("q1")]);
    expect(listed(state, room)[1]).toMatchObject({
      author: me,
      local: { state: "sending" },
      moderation: { state: "held", reason: "checking" },
    });
    state = conversationReducer(state, {
      type: "sent",
      req: "q1",
      message: msg("m2", 2, { author: me, text: "hi" }),
    });
    expect(ids(state)).toEqual(["m1", "m2"]);
  });

  it("keeps a refused send, with why, until you drop it", () => {
    let state = run(welcome(), {
      type: "sending",
      req: "q1",
      room,
      text: "hi",
      replyTo: null,
      at: at(0),
    });
    state = conversationReducer(state, {
      type: "send-failed",
      req: "q1",
      code: "slow-down",
    });
    expect(listed(state, room)[0]?.local).toEqual({
      req: "q1",
      state: "failed",
      error: "slow-down",
    });
    state = conversationReducer(state, { type: "discard", req: "q1" });
    expect(ids(state)).toEqual([]);
  });

  it("drops a withdrawn message for classmates, but its author keeps it with a note", () => {
    const withdrawn = frame({
      type: "moderation",
      room,
      id: "m1",
      moderation: { state: "removed" },
    });
    expect(ids(run(welcome(), page([msg("m1", 1)]), withdrawn))).toEqual([]);
    const mine = run(
      welcome(),
      page([msg("m1", 1, { author: me })]),
      withdrawn,
    );
    expect(listed(mine, room)[0]?.moderation).toEqual({ state: "removed" });
  });

  it("puts the help line under your own message with its cue, one at a time", () => {
    const cue = (id: string, help: "show" | "cue") =>
      ({
        type: "frame",
        frame: {
          type: "moderation",
          room,
          id,
          moderation: { state: "visible" },
          help: true,
        },
        now: NOW,
        help,
      }) as const;
    const mine = page([
      msg("m1", 1, {
        author: me,
        moderation: { state: "held", reason: "checking" },
      }),
      msg("m2", 2, { author: me }),
    ]);
    const state = run(welcome(), mine, cue("m1", "show"));
    expect(state.helpFor).toBe("m1");
    expect([...state.helpCued]).toEqual(["m1"]);
    // The decision and the cue land together.
    expect(state.byId.m1?.moderation).toEqual({ state: "visible" });
    // Later in the stretch: noted, and the line stays where it was.
    const later = conversationReducer(state, cue("m2", "cue"));
    expect(later.helpFor).toBe("m1");
    expect([...later.helpCued]).toEqual(["m1", "m2"]);
    // A new stretch moves it: there's only ever one.
    expect(conversationReducer(later, cue("m2", "show")).helpFor).toBe("m2");
  });

  it("never puts the help line under a classmate's message, or one it hasn't got", () => {
    const theirs = run(welcome(), page([msg("m1", 1)]), {
      type: "frame",
      frame: {
        type: "moderation",
        room,
        id: "m1",
        moderation: { state: "visible" },
        help: true,
      },
      now: NOW,
      help: "show",
    });
    expect(theirs.helpFor).toBeNull();
    expect(theirs.helpCued.size).toBe(0);
    const unknown = run(welcome(), {
      type: "frame",
      frame: {
        type: "moderation",
        room,
        id: "m9",
        moderation: { state: "visible" },
        help: true,
      },
      now: NOW,
      help: "show",
    });
    expect(unknown.helpFor).toBeNull();
  });

  it("brings a message back when it's visible again", () => {
    const state = run(
      welcome(),
      page([msg("m1", 1), msg("m2", 2)]),
      frame({
        type: "moderation",
        room,
        id: "m1",
        moderation: { state: "removed" },
      }),
      frame({ type: "message", message: msg("m1", 1, { text: "edited" }) }),
    );
    expect(listed(state, room).map((m) => m.text)).toEqual([
      "edited",
      "review and a worksheet. bring a laptop",
    ]);
  });

  it("applies reactions and deletes", () => {
    let state = run(
      welcome(),
      page([msg("m1", 1), msg("m2", 2)]),
      frame({
        type: "reactions",
        room,
        id: "m1",
        reactions: { thumbs: ["noorh"] },
      }),
    );
    expect(state.byId.m1?.reactions).toEqual({ thumbs: ["noorh"] });
    state = conversationReducer(
      state,
      frame({ type: "deleted", room, id: "m1" }),
    );
    expect(ids(state)).toEqual(["m2"]);
  });

  it("hides a message you deleted until the undo runs out", () => {
    let state = run(welcome(), page([msg("m1", 1)]), {
      type: "hide",
      id: "m1",
    });
    expect(ids(state)).toEqual([]);
    state = conversationReducer(state, { type: "unhide", id: "m1" });
    expect(ids(state)).toEqual(["m1"]);
    state = conversationReducer(state, { type: "hide", id: "m1" });
    state = conversationReducer(state, { type: "remove", id: "m1" });
    expect(state.hidden.size).toBe(0);
    expect(state.byId.m1).toBeUndefined();
  });

  it("shows typing for a few seconds, never your own", () => {
    const state = run(
      welcome(),
      frame({
        type: "typing",
        room,
        who: { directoryId: "noorh", name: noor.name },
      }),
      frame({
        type: "typing",
        room,
        who: { directoryId: "tstudent", name: me.name },
      }),
    );
    expect(state.typing[room]).toEqual([
      expect.objectContaining({
        name: noor.name,
        until: NOW + TYPING_SHOWS_MS,
      }),
    ]);
  });

  it("stops showing someone typing when their message lands", () => {
    const typing = (directoryId: string, name: string) =>
      frame({ type: "typing", room, who: { directoryId, name } });
    const state = run(
      welcome(),
      typing("noorh", noor.name),
      typing("samk", "Sam Kim"),
      frame({ type: "message", message: msg("m1", 1, { author: noor }) }),
    );
    expect(state.typing[room]?.map((t) => t.name)).toEqual(["Sam Kim"]);
  });

  it("says when the next typist stops showing, so the room wakes then", () => {
    const typing = (directoryId: string, name: string, now: number) =>
      ({
        type: "frame",
        frame: { type: "typing", room, who: { directoryId, name } },
        now,
      }) as const;
    const state = run(
      welcome(),
      typing("noorh", noor.name, NOW),
      typing("samk", "Sam Kim", NOW + 2_000),
    );
    const typists = state.typing[room] ?? [];
    expect(typingEndsAt(typists, NOW)).toBe(NOW + TYPING_SHOWS_MS);
    expect(typingEndsAt(typists, NOW + TYPING_SHOWS_MS)).toBe(
      NOW + 2_000 + TYPING_SHOWS_MS,
    );
    expect(typingEndsAt(typists, NOW + 9_000)).toBeNull();
    expect(typingEndsAt([], NOW)).toBeNull();
  });

  it("finds the newest message in a room, replies included", () => {
    const state = run(
      welcome(),
      page([msg("m1", 1)]),
      frame({ type: "message", message: msg("r1", 5, { replyTo: "m1" }) }),
      { type: "sending", req: "q1", room, text: "x", replyTo: null, at: at(9) },
    );
    expect(newestInRoom(state, room)?.id).toBe("r1");
    expect(newestInRoom(state, section)).toBeNull();
  });
});

describe("chatMessageRef", () => {
  it("is what moderation calls a message", () => {
    expect(chatMessageRef(section, "01ABCDEFGH")).toBe(
      `${fixtureTermId}:CMSC351:01ABCDEFGH`,
    );
    expect(chatMessageRef("nope", "01ABCDEFGH")).toBeNull();
  });
});

describe("stillThere", () => {
  const target = { id: "message05", createdAt: at(5) };

  it("knows a message in the room from one that's gone", () => {
    const up = run(welcome(), page([msg("message05", 5), msg("message09", 9)]));
    expect(stillThere(up, room, target)).toBe(true);
    const deleted = conversationReducer(
      up,
      frame({ type: "deleted", room, id: "message05" }),
    );
    expect(stillThere(deleted, room, target)).toBe(false);
    const hidden = conversationReducer(up, { type: "hide", id: "message05" });
    expect(stillThere(hidden, room, target)).toBe(false);
  });

  it("is gone from an empty room, and from a page that starts before it", () => {
    expect(stillThere(run(welcome(), page([])), room, target)).toBe(false);
    const around = run(
      welcome(),
      page([msg("message04", 4), msg("message09", 9)], true),
    );
    expect(stillThere(around, room, target)).toBe(false);
  });

  it("can't tell before the room loads, or from one that's older than what has", () => {
    expect(stillThere(run(welcome()), room, target)).toBeNull();
    const newer = run(welcome(), page([msg("message09", 9)], true));
    expect(stillThere(newer, room, target)).toBeNull();
  });
});
