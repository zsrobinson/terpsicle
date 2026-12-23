import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listed } from "~/core/chat";
import {
  CHAT_PROTOCOL_VERSION,
  type ChatClientFrame,
  type ChatServerFrame,
  courseRoomId,
} from "~/core/schema";
import { aChatAuthor, aChatMessage, fixtureTermId } from "~/fixtures";
import { forgetHelpLine } from "./help-line";
import { CourseChatSession } from "./session";
import type { SocketLike } from "./socket";

const room = courseRoomId(fixtureTermId, "CMSC351");
const me = aChatAuthor({ directoryId: "tstudent", name: "Test Student" });

type Listener = (event: { data?: unknown; code?: number }) => void;

/** A socket the test drives: it records what the app sends and plays the server. */
class FakeSocket implements SocketLike {
  readyState = 0;
  sent: ChatClientFrame[] = [];
  listeners: Record<string, Listener[]> = {};
  constructor(readonly url: string) {}
  /** The network under it is gone, and it doesn't know. */
  dead = false;
  send(data: string) {
    if (data !== "ping") this.sent.push(JSON.parse(data) as ChatClientFrame);
    else if (!this.dead) this.emit("message", { data: "pong" });
  }
  close() {
    this.readyState = 3;
  }
  addEventListener(type: string, listener: Listener) {
    this.listeners[type] = [...(this.listeners[type] ?? []), listener];
  }
  emit(type: string, event: { data?: unknown; code?: number } = {}) {
    for (const l of this.listeners[type] ?? []) l(event);
  }
  open() {
    this.readyState = 1;
    this.emit("open");
  }
  serve(frame: ChatServerFrame) {
    this.emit("message", { data: JSON.stringify(frame) });
  }
  drop(code = 1006) {
    this.readyState = 3;
    this.emit("close", { code });
  }
  last<T extends ChatClientFrame["type"]>(type: T) {
    return this.sent.filter((f) => f.type === type).at(-1) as
      | Extract<ChatClientFrame, { type: T }>
      | undefined;
  }
}

const welcome: ChatServerFrame = {
  type: "welcome",
  protocol: CHAT_PROTOCOL_VERSION,
  you: me,
  rooms: [{ room, members: 3, unread: 0, writable: true }],
};

let sockets: FakeSocket[];
let session: CourseChatSession;

function start({ connected = true } = {}) {
  sockets = [];
  session = new CourseChatSession({
    termId: fixtureTermId,
    courseCode: "CMSC351",
    rooms: [room],
    origin: "https://terpsicle.com",
    open: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
  });
  const socket = sockets[0] as FakeSocket;
  if (connected) {
    socket.open();
    socket.serve(welcome);
  }
  return socket;
}

beforeEach(() => {
  vi.useFakeTimers();
  forgetHelpLine();
});

afterEach(() => {
  session.close();
  vi.useRealTimers();
});

describe("CourseChatSession", () => {
  it("opens the course's socket and says hello with its rooms", () => {
    const socket = start();
    expect(socket.url).toBe(
      `wss://terpsicle.com/api/chat/socket?term=${fixtureTermId}&course=CMSC351`,
    );
    expect(socket.sent[0]).toEqual({
      type: "hello",
      protocol: CHAT_PROTOCOL_VERSION,
      rooms: [room],
    });
    expect(session.getSnapshot().status).toBe("open");
    expect(session.getSnapshot().conversation.you).toEqual(me);
  });

  it("says it's offline as soon as the browser does, and reconnects when it's back", () => {
    const socket = start();
    window.dispatchEvent(new Event("offline"));
    expect(session.getSnapshot().status).toBe("offline");
    expect(socket.readyState).toBe(3);
    // A message written meanwhile waits for the room.
    const sent = session.send(room, "still there?");
    expect(socket.last("send")).toBeUndefined();
    window.dispatchEvent(new Event("online"));
    const again = sockets[1] as FakeSocket;
    expect(session.getSnapshot().status).toBe("connecting");
    again.open();
    again.serve(welcome);
    expect(again.last("send")).toMatchObject({ text: "still there?" });
    void sent;
  });

  it("shows a send at once and swaps in the server's copy on its ack", async () => {
    const socket = start();
    const sent = session.send(room, "hi all");
    const frame = socket.last("send");
    expect(frame).toMatchObject({ room, text: "hi all", replyTo: null });
    expect(listed(session.getSnapshot().conversation, room)[0]).toMatchObject({
      text: "hi all",
      local: { state: "sending" },
    });
    socket.serve({
      type: "ack",
      req: frame?.req ?? "",
      message: aChatMessage({ id: "message01", author: me, text: "hi all" }),
    });
    expect(await sent).toMatchObject({ ok: true });
    expect(
      listed(session.getSnapshot().conversation, room).map((m) => m.id),
    ).toEqual(["message01"]);
  });

  it("shows the help line under your message once per stretch, when the server says so", async () => {
    const socket = start();
    const post = async (id: string, text: string) => {
      const sent = session.send(room, text);
      socket.serve({
        type: "ack",
        req: socket.last("send")?.req ?? "",
        message: aChatMessage({
          id,
          author: me,
          text,
          moderation: { state: "held", reason: "checking" },
        }),
      });
      await sent;
      socket.serve({
        type: "moderation",
        room,
        id,
        moderation: { state: "visible" },
        help: true,
      });
    };
    await post("message01", "rough week");
    expect(session.getSnapshot().conversation.helpFor).toBe("message01");
    expect(
      session.getSnapshot().conversation.byId.message01?.moderation,
    ).toEqual({ state: "visible" });

    // Still talking an hour later: the line stays where it was.
    vi.advanceTimersByTime(60 * 60_000);
    await post("message02", "still rough");
    expect(session.getSnapshot().conversation.helpFor).toBe("message01");

    // That kept the stretch going; a quiet spell ends it, and the next one shows it.
    vi.advanceTimersByTime(2.5 * 60 * 60_000);
    await post("message03", "can't focus");
    expect(session.getSnapshot().conversation.helpFor).toBe("message01");
    // Each one is noted all the same: nothing asks for notifications under them.
    expect([...session.getSnapshot().conversation.helpCued]).toEqual([
      "message01",
      "message02",
      "message03",
    ]);
    vi.advanceTimersByTime(3 * 60 * 60_000);
    await post("message04", "tomorrow's another day i guess");
    expect(session.getSnapshot().conversation.helpFor).toBe("message04");
  });

  it("never uses up the stretch on a cue about a message it doesn't hold", async () => {
    const socket = start();
    // Another course's session, or a message this one never loaded.
    socket.serve({
      type: "moderation",
      room,
      id: "message09",
      moderation: { state: "visible" },
      help: true,
    });
    expect(session.getSnapshot().conversation.helpFor).toBeNull();
    // So the next one that can show still does.
    socket.serve({
      type: "page",
      req: "r0",
      room,
      messages: [aChatMessage({ id: "message01", author: me })],
      more: false,
    });
    socket.serve({
      type: "moderation",
      room,
      id: "message01",
      moderation: { state: "visible" },
      help: true,
    });
    expect(session.getSnapshot().conversation.helpFor).toBe("message01");
  });

  it("shows no help line for a decision without the cue", async () => {
    const socket = start();
    socket.serve({
      type: "page",
      req: "r0",
      room,
      messages: [aChatMessage({ id: "message01", author: me })],
      more: false,
    });
    socket.serve({
      type: "moderation",
      room,
      id: "message01",
      moderation: { state: "visible" },
    });
    expect(session.getSnapshot().conversation.helpFor).toBeNull();
  });

  it("sends unanswered requests again after a reconnect, with the same request id", async () => {
    const socket = start();
    const sent = session.send(room, "still there?");
    const req = socket.last("send")?.req;
    socket.drop();
    await vi.advanceTimersByTimeAsync(1_000);
    const next = sockets[1] as FakeSocket;
    next.open();
    next.serve(welcome);
    expect(next.last("send")?.req).toBe(req);
    next.serve({
      type: "error",
      req: req ?? "",
      code: "slow-down",
      retryAfter: 20,
    });
    expect(await sent).toEqual({
      ok: false,
      code: "slow-down",
      retryAfter: 20,
    });
    expect(
      listed(session.getSnapshot().conversation, room)[0]?.local,
    ).toMatchObject({
      state: "failed",
      error: "slow-down",
    });
  });

  it("says it's outdated, and stops reconnecting, when the server speaks a newer protocol", async () => {
    sockets = [];
    session = new CourseChatSession({
      termId: fixtureTermId,
      courseCode: "CMSC351",
      rooms: [room],
      origin: "https://terpsicle.com",
      open: (url) => {
        const socket = new FakeSocket(url);
        sockets.push(socket);
        return socket;
      },
    });
    const socket = sockets[0] as FakeSocket;
    socket.open();
    socket.serve({
      type: "error",
      req: null,
      code: "old-client",
      retryAfter: null,
    });
    // Only a reload helps: the room offers one (room-view's Connecting).
    expect(session.getSnapshot().status).toBe("outdated");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sockets).toHaveLength(1);
  });

  it("stops reconnecting once the session ends", async () => {
    const socket = start();
    socket.drop(4003);
    expect(session.getSnapshot().status).toBe("signed-out");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sockets).toHaveLength(1);
  });

  it("holds a delete until it's sent, and undo brings it back", async () => {
    const socket = start();
    socket.serve({
      type: "message",
      message: aChatMessage({ id: "message01", author: me }),
    });
    const { undo } = session.deleteLater(room, "message01");
    expect(listed(session.getSnapshot().conversation, room)).toEqual([]);
    undo();
    expect(
      listed(session.getSnapshot().conversation, room).map((m) => m.id),
    ).toEqual(["message01"]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(socket.last("delete")).toBeUndefined();

    // Nothing goes out on a timer: the Undo toast decides when (it waits
    // while Undo has focus).
    const { send } = session.deleteLater(room, "message01");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(socket.last("delete")).toBeUndefined();
    send();
    await vi.advanceTimersByTimeAsync(0);
    const del = socket.last("delete");
    expect(del).toMatchObject({ room, id: "message01" });
    socket.serve({ type: "ack", req: del?.req ?? "", message: null });
    await vi.advanceTimersByTimeAsync(0);
    expect(session.getSnapshot().conversation.byId.message01).toBeUndefined();
  });

  it("hides a discarded send until Undo's time is up, and undo brings it back", async () => {
    const socket = start();
    const sent = session.send(room, "too soon");
    const frame = socket.last("send");
    socket.serve({
      type: "error",
      req: frame?.req ?? "",
      code: "slow-down",
      retryAfter: 5,
    });
    expect(await sent).toMatchObject({ ok: false });
    const failed = listed(session.getSnapshot().conversation, room)[0];
    const req = failed?.local?.req ?? "";
    expect(failed?.local?.state).toBe("failed");

    const first = session.discardLater(req);
    expect(listed(session.getSnapshot().conversation, room)).toEqual([]);
    first.undo();
    expect(listed(session.getSnapshot().conversation, room)[0]?.text).toBe(
      "too soon",
    );

    const second = session.discardLater(req);
    second.send();
    expect(listed(session.getSnapshot().conversation, room)).toEqual([]);
    expect(session.getSnapshot().conversation.hidden.size).toBe(0);
    // Nothing goes to the server: it was never sent.
    expect(socket.sent.filter((f) => f.type !== "hello")).toHaveLength(1);
  });

  it("pages back to a message, a few pages at most", async () => {
    const socket = start();
    const page = (id: string) =>
      socket.serve({
        type: "page",
        req: socket.last("history")?.req ?? "",
        room,
        messages: [aChatMessage({ id })],
        more: true,
      });
    session.load(room);
    page("message09");
    const found = session.loadUntil(room, "message07");
    await vi.advanceTimersByTimeAsync(0);
    expect(socket.last("history")).toMatchObject({ before: "message09" });
    page("message08");
    await vi.advanceTimersByTimeAsync(0);
    page("message07");
    expect(await found).toBe(true);
    // Already loaded: no page asked for.
    const asked = socket.sent.length;
    expect(await session.loadUntil(room, "message08")).toBe(true);
    expect(socket.sent).toHaveLength(asked);
    // Not within the pages it may read.
    const lost = session.loadUntil(room, "message01", 1);
    await vi.advanceTimersByTimeAsync(0);
    page("message06");
    expect(await lost).toBe(false);
  });

  it("marks a room read up to its newest message, once", () => {
    const socket = start();
    socket.serve({
      type: "message",
      message: aChatMessage({ id: "message01" }),
    });
    session.read(room);
    session.read(room);
    expect(socket.sent.filter((f) => f.type === "read")).toEqual([
      { type: "read", room, upTo: "message01" },
    ]);
  });

  it("takes back an edit you canceled while it waited for the connection", async () => {
    const socket = start();
    socket.serve({
      type: "message",
      message: aChatMessage({ id: "message01", author: me }),
    });
    socket.drop();
    const cancel = new AbortController();
    const edited = session.edit(
      room,
      "message01",
      "Edited offline",
      cancel.signal,
    );
    // Another edit of it, Undo's: canceling the first leaves it waiting.
    const undone = session.edit(room, "message01", "As it was");
    cancel.abort();
    expect(await edited).toMatchObject({ ok: false, canceled: true });
    await vi.advanceTimersByTimeAsync(5_000);
    const back = sockets.at(-1) as FakeSocket;
    back.open();
    back.serve(welcome);
    const [undo, ...others] = back.sent.filter((f) => f.type === "edit");
    expect(undo).toMatchObject({ text: "As it was" });
    expect(others).toEqual([]);
    back.serve({
      type: "ack",
      req: undo && "req" in undo ? undo.req : "",
      message: aChatMessage({ id: "message01", text: "As it was" }),
    });
    expect(await undone).toMatchObject({ ok: true });

    // One that left stands: the room has it, and answers.
    const late = new AbortController();
    const sent = session.edit(room, "message01", "Edited online", late.signal);
    late.abort();
    const frame = back.sent.findLast((f) => f.type === "edit");
    back.serve({
      type: "ack",
      req: frame && "req" in frame ? frame.req : "",
      message: aChatMessage({ id: "message01", text: "Edited online" }),
    });
    expect(await sent).toMatchObject({ ok: true });
  });

  it("marks what you read while it was away read once it's back", async () => {
    const socket = start();
    socket.serve({
      type: "message",
      message: aChatMessage({ id: "message01" }),
    });
    socket.drop();
    session.read(room);
    await vi.advanceTimersByTimeAsync(5_000);
    const back = sockets.at(-1) as FakeSocket;
    expect(back).not.toBe(socket);
    back.open();
    back.serve(welcome);
    expect(back.sent.filter((f) => f.type === "read")).toEqual([
      { type: "read", room, upTo: "message01" },
    ]);
  });

  it("puts New over nothing you'd read before a reconnect", async () => {
    const socket = start();
    session.opened(room);
    const read = aChatMessage({ id: "message01" });
    const answer = (to: FakeSocket) =>
      to.serve({
        type: "page",
        req: to.last("history")?.req ?? "",
        room,
        messages: [read],
        more: false,
      });
    answer(socket);
    socket.drop();
    session.read(room);
    await vi.advanceTimersByTimeAsync(5_000);
    const back = sockets.at(-1) as FakeSocket;
    back.open();
    // The server hadn't heard you read it when it counted.
    back.serve({
      ...welcome,
      rooms: [{ room, members: 3, unread: 1, writable: true }],
    });
    answer(back);
    await vi.advanceTimersByTimeAsync(0);
    session.opened(room);
    expect(
      session.getSnapshot().conversation.firstUnread[room],
    ).toBeUndefined();
  });

  it("puts New after what you read while disconnected, not before it", async () => {
    const socket = start();
    session.opened(room);
    const read = aChatMessage({
      id: "message01",
      createdAt: "2026-09-29T16:00:00.000Z",
    });
    const missed = aChatMessage({
      id: "message02",
      createdAt: "2026-09-29T16:05:00.000Z",
    });
    const answer = (to: FakeSocket, messages: (typeof read)[]) =>
      to.serve({
        type: "page",
        req: to.last("history")?.req ?? "",
        room,
        messages,
        more: false,
      });
    answer(socket, [read]);
    socket.drop();
    session.read(room);
    await vi.advanceTimersByTimeAsync(5_000);
    const back = sockets.at(-1) as FakeSocket;
    back.open();
    // Counted before it heard you'd read the first.
    back.serve({
      ...welcome,
      rooms: [{ room, members: 3, unread: 2, writable: true }],
    });
    answer(back, [read, missed]);
    await vi.advanceTimersByTimeAsync(0);
    session.opened(room);
    const { conversation } = session.getSnapshot();
    expect(conversation.rooms[room]?.unread).toBe(1);
    expect(conversation.firstUnread[room]).toBe("message02");
  });

  it("knows you've read past a message that's back from an edit's check", async () => {
    const socket = start();
    const text = (id: string, at: string, editedAt: string | null = null) =>
      aChatMessage({ id, createdAt: `2026-09-29T16:${at}:00.000Z`, editedAt });
    const unread = () => session.getSnapshot().conversation.rooms[room]?.unread;
    socket.serve({
      type: "message",
      message: text("message01", "00"),
      fresh: true,
    });
    expect(unread()).toBe(1);
    socket.serve({
      type: "moderation",
      room,
      id: "message01",
      moderation: { state: "removed" },
    });
    expect(unread()).toBe(0);
    const author = welcome.you;
    socket.serve({
      type: "message",
      message: { ...text("message02", "05"), author },
    });
    session.read(room);
    socket.serve({
      type: "message",
      message: text("message01", "00", "2026-09-29T16:06:00.000Z"),
    });
    expect(unread()).toBe(0);
  });

  it("sends typing at most every few seconds", async () => {
    const socket = start();
    session.typing(room);
    session.typing(room);
    await vi.advanceTimersByTimeAsync(3_000);
    session.typing(room);
    expect(socket.sent.filter((f) => f.type === "typing")).toHaveLength(2);
  });

  it("keeps trying a room that was open, however long it takes", async () => {
    let socket = start();
    socket.drop();
    for (let i = 0; i < 20; i++) {
      await vi.advanceTimersByTimeAsync(30_000);
      socket = sockets.at(-1) as FakeSocket;
      socket.drop();
      expect(session.getSnapshot().status).toBe("connecting");
    }
    await vi.advanceTimersByTimeAsync(30_000);
    const back = sockets.at(-1) as FakeSocket;
    back.open();
    back.serve(welcome);
    expect(session.getSnapshot().status).toBe("open");
  });

  it("asks less and less often a server that welcomes and then hangs up", async () => {
    let socket = start();
    const waits: number[] = [];
    for (let i = 0; i < 6; i++) {
      const opened = sockets.length;
      socket.drop();
      let waited = 0;
      while (sockets.length === opened) {
        await vi.advanceTimersByTimeAsync(1_000);
        waited += 1;
      }
      waits.push(waited);
      socket = sockets.at(-1) as FakeSocket;
      socket.open();
      socket.serve(welcome);
    }
    expect(waits).toEqual([1, 2, 5, 10, 30, 30]);
    // Once it stays up, the next drop is an ordinary one.
    await vi.advanceTimersByTimeAsync(10_000);
    const opened = sockets.length;
    socket.drop();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sockets).toHaveLength(opened + 1);
  });

  it("replaces a socket that says it's open and carries nothing", async () => {
    const socket = start();
    await vi.advanceTimersByTimeAsync(300_000);
    expect(session.getSnapshot().status).toBe("open");
    // The network changes under it: the next ping gets no answer.
    socket.dead = true;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(session.getSnapshot().status).toBe("connecting");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sockets).toHaveLength(2);
  });

  it("answers what's waiting when the socket won't come back", async () => {
    const socket = start();
    const sent = session.send(room, "hi");
    socket.serve({
      type: "error",
      req: null,
      code: "old-client",
      retryAfter: null,
    });
    expect(await sent).toMatchObject({ ok: false, code: "old-client" });
    expect(listed(session.getSnapshot().conversation, room)[0]).toMatchObject({
      text: "hi",
      local: { state: "failed", error: "old-client" },
    });
    expect(await session.send(room, "again")).toMatchObject({
      ok: false,
      code: "old-client",
    });
  });

  it("shows what you wrote before the room opened, and says what never left", async () => {
    sockets = [];
    session = new CourseChatSession({
      termId: fixtureTermId,
      courseCode: "CMSC351",
      rooms: [room],
      open: (url) => {
        const socket = new FakeSocket(url);
        sockets.push(socket);
        return socket;
      },
    });
    const early = session.send(room, "early");
    const socket = sockets[0] as FakeSocket;
    socket.open();
    socket.serve(welcome);
    expect(listed(session.getSnapshot().conversation, room)).toMatchObject([
      { text: "early", local: { state: "sending" } },
    ]);
    socket.serve({
      type: "ack",
      req: socket.last("send")?.req ?? "",
      message: aChatMessage({ id: "message01", author: me, text: "early" }),
    });
    await early;
    expect(listed(session.getSnapshot().conversation, room)).toHaveLength(1);

    // One that went out may well have arrived; one that didn't is lost.
    const out = session.send(room, "out");
    window.dispatchEvent(new Event("offline"));
    const never = session.send(room, "never");
    session.close();
    expect(await out).toMatchObject({ ok: false, lost: false });
    expect(await never).toMatchObject({ ok: false, lost: true });
  });

  it("drops what was hidden or taken down while it was away", async () => {
    const socket = start();
    session.load(room);
    const at = (n: number) => `2026-09-25T12:0${n}:00.000Z`;
    const m = (n: number, text = `m${n}`) =>
      aChatMessage({ id: `message0${n}`, text, createdAt: at(n) });
    const answer = (to: FakeSocket, messages: ReturnType<typeof m>[]) =>
      to.serve({
        type: "page",
        req: to.last("history")?.req ?? "",
        room,
        messages,
        more: true,
      });
    answer(socket, [m(1), m(2), m(3), m(4)]);
    socket.drop();
    await vi.advanceTimersByTimeAsync(1_000);
    const again = sockets[1] as FakeSocket;
    again.open();
    again.serve(welcome);
    // Sent while the page was on its way: it isn't on it, and stays.
    again.serve({ type: "message", message: m(5) });
    answer(again, [m(2)]);
    expect(
      listed(session.getSnapshot().conversation, room).map((x) => x.text),
    ).toEqual(["m1", "m2", "m5"]);
  });

  it("keeps the last of quick clicks on a reaction, whatever order the answers show", async () => {
    const socket = start();
    const message = aChatMessage({ id: "message01", reactions: {} });
    socket.serve({ type: "message", message });
    const reactions = () =>
      session.getSnapshot().conversation.byId.message01?.reactions;
    const on = session.react(room, "message01", "👍", true);
    const first = socket.last("react")?.req ?? "";
    const off = session.react(room, "message01", "👍", false);
    expect(reactions()).toEqual({});
    socket.serve({
      type: "ack",
      req: first,
      message: { ...message, reactions: { "👍": [me.directoryId] } },
    });
    await on;
    // It doesn't come back for a moment: the second click's answer is coming.
    expect(reactions()).toEqual({});
    socket.serve({
      type: "ack",
      req: socket.last("react")?.req ?? "",
      message: { ...message, reactions: { "👍": ["nhaddad"] } },
    });
    await off;
    expect(reactions()).toEqual({ "👍": ["nhaddad"] });
  });

  it("takes back only your own reaction when it's refused", async () => {
    const socket = start();
    const message = aChatMessage({ id: "message01", text: "old words" });
    socket.serve({ type: "message", message });
    const reacted = session.react(room, "message01", "👍", true);
    const edited = {
      ...message,
      text: "new words",
      reactions: { "👍": ["nhaddad", me.directoryId] },
    };
    socket.serve({ type: "message", message: edited });
    socket.serve({
      type: "error",
      req: socket.last("react")?.req ?? "",
      code: "read-only",
      retryAfter: null,
    });
    await reacted;
    expect(session.getSnapshot().conversation.byId.message01).toMatchObject({
      text: "new words",
      reactions: { "👍": ["nhaddad"] },
    });
    // One that's gone meanwhile stays gone.
    const late = session.react(room, "message01", "🎉", true);
    socket.serve({ type: "deleted", room, id: "message01" });
    socket.serve({
      type: "error",
      req: socket.last("react")?.req ?? "",
      code: "not-found",
      retryAfter: null,
    });
    await late;
    expect(listed(session.getSnapshot().conversation, room)).toEqual([]);
  });

  it("sends a delete still waiting for Undo when the page goes, and says when one's refused", async () => {
    const socket = start();
    for (const id of ["message01", "message02"])
      socket.serve({
        type: "message",
        message: aChatMessage({ id, author: me }),
      });
    session.deleteLater(room, "message01");
    window.dispatchEvent(new Event("pagehide"));
    expect(socket.last("delete")).toMatchObject({ id: "message01" });
    const refused = vi.fn();
    session.deleteLater(room, "message02", refused).send();
    socket.serve({
      type: "error",
      req: socket.last("delete")?.req ?? "",
      code: "read-only",
      retryAfter: null,
    });
    await vi.waitFor(() => expect(refused).toHaveBeenCalledWith("read-only"));
  });

  it("tells the list which messages are new to the room, reworded before they were posted or not", () => {
    const heard: [string, boolean][] = [];
    session = new CourseChatSession({
      termId: fixtureTermId,
      courseCode: "CMSC351",
      rooms: [room],
      open: (url) => {
        sockets = [new FakeSocket(url)];
        return sockets[0] as FakeSocket;
      },
      live: {
        welcome: () => {},
        status: () => {},
        message: (message, fresh) => heard.push([message.text, fresh]),
      },
    });
    const socket = sockets[0] as FakeSocket;
    socket.open();
    socket.serve(welcome);
    const editedAt = "2027-02-01T15:00:00.000Z";
    const reworded = aChatMessage({ id: "message01", text: "one", editedAt });
    socket.serve({ type: "message", message: reworded, fresh: true });
    socket.serve({ type: "message", message: { ...reworded, text: "two" } });
    // Edited before you got here: you count it from the welcome.
    const other = aChatMessage({ id: "message02", text: "three", editedAt });
    socket.serve({ type: "message", message: other });
    // One you have already, said again.
    socket.serve({ type: "message", message: other, fresh: true });
    expect(heard).toEqual([
      ["one", true],
      ["two", false],
      ["three", false],
      ["three", false],
    ]);
  });

  it("says which room is on screen once, and again to a new socket", () => {
    const socket = start();
    const looks = (s: FakeSocket) => s.sent.filter((f) => f.type === "looking");
    session.looking(room);
    session.looking(room);
    expect(looks(socket)).toEqual([{ type: "looking", room }]);
    socket.drop();
    vi.advanceTimersByTime(1_000);
    const again = sockets[1] as FakeSocket;
    again.open();
    again.serve(welcome);
    expect(looks(again)).toEqual([{ type: "looking", room }]);
    session.looking(null);
    expect(again.last("looking")).toEqual({ type: "looking", room: null });
    // Nothing on screen: a new socket starts there.
    again.drop();
    vi.advanceTimersByTime(2_000);
    const third = sockets[2] as FakeSocket;
    third.open();
    third.serve(welcome);
    expect(looks(third)).toEqual([]);
  });

  it("says someone's typing with the next key once it connects, whatever was typed before", () => {
    const socket = start({ connected: false });
    session.typing(room);
    socket.open();
    socket.serve(welcome);
    session.typing(room);
    expect(socket.sent.filter((f) => f.type === "typing")).toHaveLength(1);
  });
});
