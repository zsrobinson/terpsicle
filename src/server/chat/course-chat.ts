// CourseChat: one Durable Object per course per term (V2.md §8.4), named by the
// course room's id (`<termId>:<courseCode>`). It holds every room of the course
// in its own SQLite, speaks the WebSocket protocol in ~/core/schema/chat.ts
// over hibernatable sockets, screens every message with the spam guard and the
// shared moderation service, and deletes itself on schedule.
//
// It's reachable only through the Worker (src/server/chat/socket.ts), which
// checks the session and says who's asking in X-Terpsicle-* headers, through
// moderation's handler (applyDecision), and through reports (report,
// withdrawReport). Nothing here waits for a person: a message is posted, or not
// posted with one plain line to its author.

import { DurableObject } from "cloudflare:workers";
import { z } from "zod";
import {
  CHAT_SEND_LIMITS,
  type ChatRetention,
  canReadRoom,
  chatMessageId,
  chatModeration,
  chatPlaceWords,
  chatPreview,
  chatRetention,
  isListedRoom,
  offersHelpLine,
  replyPreview,
  roomMemberCount,
  roomSectionCodes,
  unavailablePreview,
} from "~/core/chat";
import { chatReportsHide } from "~/core/moderation";
import {
  CHAT_PROTOCOL_VERSION,
  type ChatAuthor,
  type ChatClientFrame,
  ChatClientFrameSchema,
  type ChatErrorCode,
  type ChatLatestMessage,
  type ChatMessage,
  ChatRequestIdSchema,
  type ChatServerFrame,
  CourseCodeSchema,
  DirectoryIdSchema,
  type Moderation,
  type ModerationReason,
  parseRoomId,
  type ReplyPreview,
  type RoomId,
  RoomIdSchema,
  TermIdSchema,
} from "~/core/schema";
import {
  type ExportChatMessage,
  ExportChatMessageSchema,
} from "~/core/schema/data-export";
import { applyStopStatement, recordStopStatement } from "../auth/stops";
import {
  latestDecision,
  logDecision,
  moderate,
  withdrawFromQueue,
} from "../moderation/service";
import { userDataForJob } from "../security/user-keys";
import { type ChatCourse, loadChatCourse, loadTermDates } from "./catalog";
import { chatTargetId } from "./moderation-handler";
import { chatNotifier } from "./notify";
import {
  type MessageRow,
  type MessageStatus,
  ObjectStore,
} from "./object-store";
import { checkCrossRoom } from "./spam-guard";
import {
  type ChatProfile,
  catchUpRead,
  deleteCourseRows,
  markRead,
  memberCounts,
  planSections,
  readGoneNotifications,
  readMarkers,
  readNotifications,
  readProfiles,
  readSeenNotifications,
  recordAuthorCourse,
  recordRoomSections,
  recordVisible,
  recordWithdrawn,
} from "./store";

export type CourseChatNamespace = DurableObjectNamespace<CourseChat>;

/**
 * How the object screens messages. An object, not bare imports, so worker
 * tests can stand in for the models or the spam guard (the object runs in
 * the test's isolate).
 */
export const chatScreening = { moderate, latestDecision, checkCrossRoom };

/** The headers the Worker forwards a socket with; the object trusts them. */
export const CHAT_HEADERS = {
  user: "X-Terpsicle-User",
  term: "X-Terpsicle-Term",
  course: "X-Terpsicle-Course",
  /** CHAT_ENABLED: "on", or "read" (reading works, sending doesn't). */
  level: "X-Terpsicle-Chat",
} as const;

const ForwardedSchema = z.object({
  user: DirectoryIdSchema,
  term: TermIdSchema,
  course: CourseCodeSchema,
  level: z.enum(["on", "read"]),
});

/** Sections kept per socket, so the attachment stays under its 2 KB limit. */
const MAX_SECTIONS = 64;

/** What each socket remembers across hibernation (at most 2 KB). */
const AttachmentSchema = z.object({
  user: DirectoryIdSchema,
  term: TermIdSchema,
  course: CourseCodeSchema,
  /** CHAT_ENABLED was "on" when it connected. */
  canSend: z.boolean(),
  /** A `hello` arrived; nothing else is answered before one. */
  hello: z.boolean(),
  /** This course's sections in any of the person's plans, as of the last `hello`. */
  sections: z.array(z.string()).max(MAX_SECTIONS),
  /** The room on their screen, and when they last said so; null for none. */
  looking: z.object({ room: RoomIdSchema, at: z.number().int() }).nullable(),
});
type Attachment = z.infer<typeof AttachmentSchema>;

/** Close codes the app acts on by reconnecting. */
export const CHAT_CLOSE = {
  /** The term's rooms turned read-only; a new `welcome` says so. */
  readOnly: 4001,
  /** The course's chat was deleted (retention). */
  deleted: 4002,
  /** The account is gone or signed out. */
  signedOut: 4003,
  /** Something failed here before a frame was answered: ask again. */
  failed: 1011,
} as const;

/** A message still `checking` after this long is screened again by the alarm. */
export const RECHECK_MS = 2 * 60_000;
const CATALOG_TTL_MS = 60 * 60_000;
const PROFILE_TTL_MS = 10 * 60_000;
/** Typing frames per person per room, at most one this often. */
const TYPING_EVERY_MS = 2_000;
const MAX_FRAME_CHARS = 16_384;
/**
 * Heard from this lately, by frame or by keepalive (the app pings every 30 s),
 * someone who said they're looking still is. A phone that's locked or put away
 * can stop without saying so, and a push too many beats one that never comes.
 */
export const LOOKING_FOR_MS = 45_000;
/** While retention dates aren't known (no calendar yet), ask again this often. */
const RETENTION_RETRY_MS = 24 * 60 * 60_000;
const RECHECK_BATCH = 20;
const DAY_MS = 86_400_000;

function moderationOf(row: MessageRow): Moderation {
  switch (row.status) {
    case "visible":
      return { state: "visible" };
    case "checking":
      return { state: "held", reason: "checking" };
    case "held":
      return { state: "held", reason: row.held_reason ?? "flagged" };
    case "removed":
      return { state: "removed" };
  }
}

function statusOf(m: Moderation): {
  status: MessageStatus;
  heldReason: MessageRow["held_reason"];
} {
  if (m.state === "visible") return { status: "visible", heldReason: null };
  if (m.state === "removed") return { status: "removed", heldReason: null };
  if (m.reason === "checking") return { status: "checking", heldReason: null };
  return { status: "held", heldReason: m.reason };
}

/** The request id of a frame that didn't parse, if it had a usable one. */
function requestIdOf(value: unknown): string | null {
  if (typeof value !== "object" || value === null || !("req" in value))
    return null;
  const req = ChatRequestIdSchema.safeParse(value.req);
  return req.success ? req.data : null;
}

/**
 * Whether classmates see the message, or may have before an edit: only then
 * can it have notified anyone.
 */
const wasUp = (row: MessageRow): boolean =>
  row.status === "visible" || row.edited_at !== null;

export class CourseChat extends DurableObject<Env> {
  readonly #store: ObjectStore;
  #termId: string | null;
  #courseCode: string | null;
  #catalog: { at: number; value: ChatCourse | null } | null = null;
  /** The catalog's course D1's room rows were last matched to. */
  #indexed: ChatCourse | null = null;
  readonly #profiles = new Map<string, { at: number; profile: ChatProfile }>();
  readonly #typing = new Map<string, number>();
  /** Authors whose chat_author_courses row this instance has written. */
  readonly #authorsRecorded = new Set<string>();
  /** Each person's last write still under way (`#inTurn`). */
  readonly #turns = new Map<string, Promise<void>>();
  /** Screens in flight per message, so the alarm doesn't start another. */
  readonly #screening = new Map<string, number>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#store = new ObjectStore(ctx.storage);
    this.#termId = this.#store.meta("term_id");
    this.#courseCode = this.#store.meta("course_code");
    // Keepalive pings answered without waking the object.
    ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong"),
    );
  }

  // ---------- the socket ----------

  override async fetch(request: Request): Promise<Response> {
    const forwarded = ForwardedSchema.safeParse({
      user: request.headers.get(CHAT_HEADERS.user),
      term: request.headers.get(CHAT_HEADERS.term),
      course: request.headers.get(CHAT_HEADERS.course),
      level: request.headers.get(CHAT_HEADERS.level),
    });
    if (!forwarded.success) return new Response("Bad request", { status: 400 });
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
      return new Response("Expected a WebSocket", {
        status: 426,
        headers: { Upgrade: "websocket" },
      });
    const { user, term, course, level } = forwarded.data;
    this.#bind(term, course);
    if (!(await this.#course()))
      return new Response("No such course", { status: 404 });
    const [client, server] = Object.values(new WebSocketPair()) as [
      WebSocket,
      WebSocket,
    ];
    this.ctx.acceptWebSocket(server, [user]);
    const attachment: Attachment = {
      user,
      term,
      course,
      canSend: level === "on",
      hello: false,
      sections: [],
      looking: null,
    };
    server.serializeAttachment(attachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer,
  ): Promise<void> {
    try {
      await this.#answer(ws, message);
    } catch (error) {
      // D1 or R2 failed, so this frame gets no answer, and a socket that
      // stays open would leave the app waiting for one. Hanging up makes it
      // connect again and ask again; a send's request id stops a copy.
      console.error({ chat: "frame failed", error: String(error) });
      ws.close(CHAT_CLOSE.failed, "Try again.");
    }
  }

  async #answer(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const att = this.#attachment(ws);
    if (!att) return ws.close(CHAT_CLOSE.signedOut, "Sign in again.");
    this.#bind(att.term, att.course);
    if (typeof message !== "string" || message.length > MAX_FRAME_CHARS)
      return this.#error(ws, null, "bad-frame");
    let json: unknown;
    try {
      json = JSON.parse(message);
    } catch {
      return this.#error(ws, null, "bad-frame");
    }
    const parsed = ChatClientFrameSchema.safeParse(json);
    if (!parsed.success) return this.#error(ws, requestIdOf(json), "bad-frame");
    const frame = parsed.data;
    if (frame.type === "hello") return this.#hello(ws, att, frame);
    if (!att.hello) return this.#error(ws, requestIdOf(frame), "bad-frame");
    switch (frame.type) {
      case "history":
        return this.#history(ws, att, frame);
      case "send":
        return this.#send(ws, att, frame);
      case "edit":
        return this.#edit(ws, att, frame);
      case "delete":
        return this.#delete(ws, att, frame);
      case "react":
        return this.#react(ws, att, frame);
      case "typing":
        return this.#typingFrame(att, frame);
      case "read":
        return this.#read(att, frame);
      case "looking":
        return this.#lookingFrame(ws, att, frame);
    }
  }

  override async webSocketClose(
    ws: WebSocket,
    code: number,
    reason: string,
  ): Promise<void> {
    try {
      ws.close(code, reason);
    } catch {
      // Already closed on our side.
    }
  }

  // ---------- frames ----------

  async #hello(
    ws: WebSocket,
    att: Attachment,
    frame: Extract<ChatClientFrame, { type: "hello" }>,
  ): Promise<void> {
    if (frame.protocol < CHAT_PROTOCOL_VERSION)
      return this.#error(ws, null, "old-client");
    const [course, profile, sections] = await Promise.all([
      this.#course(),
      this.#profile(att.user, 0),
      planSections(userDataForJob(this.env), att.user, att.term, att.course),
    ]);
    if (!profile?.active) {
      this.#error(ws, null, "signed-out");
      return ws.close(CHAT_CLOSE.signedOut, "Sign in again.");
    }
    if (!course) return this.#error(ws, null, "not-found");
    // A hello again (after a sync) rechecks which rooms you can read.
    // Read again: a `looking` may have come while D1 answered.
    const next: Attachment = {
      ...(this.#attachment(ws) ?? att),
      hello: true,
      sections: sections.slice(0, MAX_SECTIONS),
    };
    ws.serializeAttachment(next);
    const rooms = [...new Set(frame.rooms)].filter(
      (room) =>
        canReadRoom(course.tree, room, next.sections) &&
        (isListedRoom(course.tree, room) || this.#store.hasRoom(room)),
    );
    const [counts, markers] = await Promise.all([
      memberCounts(this.env.DB, att.term, att.course),
      readMarkers(this.env.DB, att.user, att.term, att.course),
      this.#indexRooms(course),
    ]);
    const unread = this.#store.unread(rooms, markers, att.user);
    // Where this object finds nothing unread, D1's copy of the count is
    // put right too, so Home stops counting a message nobody can open.
    await catchUpRead(
      this.env.DB,
      att.user,
      att.term,
      att.course,
      rooms
        .filter((room) => !unread.get(room))
        .map((room) => ({ room, upTo: this.#store.lastSeq(room) })),
    );
    const readOnly = this.#isReadOnly(course, Date.now());
    this.#sendFrame(ws, {
      type: "welcome",
      protocol: CHAT_PROTOCOL_VERSION,
      you: profile.author,
      rooms: rooms.map((room) => ({
        room,
        members: roomMemberCount(course.tree, room, counts),
        unread: unread.get(room) ?? 0,
        writable: next.canSend && !readOnly && isListedRoom(course.tree, room),
      })),
    });
  }

  /**
   * D1's room rows say whose rooms they are, for `chat/unread`, which reads no
   * catalog. Once per copy of the catalog, as someone opens the course's chat.
   */
  async #indexRooms(course: ChatCourse): Promise<void> {
    if (this.#indexed === course) return;
    const { termId, courseCode, rooms } = course.tree;
    try {
      await recordRoomSections(this.env.DB, termId, courseCode, rooms);
      this.#indexed = course;
    } catch (error) {
      // Only a count is out of date: the chat opens, and the next one retries.
      console.warn({ chat: "room sections not kept", error: String(error) });
    }
  }

  async #history(
    ws: WebSocket,
    att: Attachment,
    frame: Extract<ChatClientFrame, { type: "history" }>,
  ): Promise<void> {
    const { req, room } = frame;
    const course = await this.#course();
    if (!course || !canReadRoom(course.tree, room, att.sections))
      return this.#error(ws, req, "not-a-member");
    let beforeSeq: number | null = null;
    if (frame.before !== null) {
      const before = this.#store.message(frame.before);
      if (before?.room_id !== room) return this.#error(ws, req, "not-found");
      beforeSeq = before.seq;
    }
    const page = this.#store.page(room, {
      beforeSeq,
      limit: frame.limit,
      viewer: att.user,
    });
    this.#sendFrame(ws, {
      type: "page",
      req,
      room,
      messages: await this.#render(page.rows, att.user),
      more: page.more,
    });
  }

  async #send(
    ws: WebSocket,
    att: Attachment,
    frame: Extract<ChatClientFrame, { type: "send" }>,
  ): Promise<void> {
    const row = await this.#inTurn(att.user, () =>
      this.#insert(ws, att, frame),
    );
    if (!row) return;
    const { req } = frame;
    await this.#scheduleAlarm(Date.now());
    await this.#ack(ws, req, row);
    await this.#toAuthor(row, ws, "message");
    if (await this.#spam(row, Date.now())) return;
    await this.#screen(row);
  }

  /** Keeps a new message, `checking`; null when it's refused or a resend, which it answers. */
  async #insert(
    ws: WebSocket,
    att: Attachment,
    frame: Extract<ChatClientFrame, { type: "send" }>,
  ): Promise<MessageRow | null> {
    const { req, room } = frame;
    const gate = await this.#writeGate(ws, att, room, req);
    if (!gate) return null;
    // Before the message exists, so account deletion always finds it,
    // even one that's never shown (V2.md §8.5). Awaited before the checks
    // below, so nothing interleaves between them and the insert.
    if (!this.#authorsRecorded.has(att.user)) {
      await recordAuthorCourse(this.env.DB, att.user, att.term, att.course);
      this.#authorsRecorded.add(att.user);
    }
    // Taken here, not when the frame came: a message's time then goes up
    // with its place in the room, however long the waits above were.
    const now = Date.now();
    // A resend after a reconnect: the first one's answer, not a copy.
    const earlier = this.#store.messageByRequest(att.user, req);
    if (earlier) {
      await this.#ack(ws, req, earlier);
      return null;
    }

    let replyTo: string | null = null;
    if (frame.replyTo !== null) {
      const original = this.#store.message(frame.replyTo);
      // Any message you can see, a reply or a tombstone among them: a reply
      // answers that message itself.
      if (original?.room_id !== room || !this.#canSee(original, att.user)) {
        this.#error(ws, req, "not-found");
        return null;
      }
      replyTo = original.id;
    }
    if (this.#slowDown(ws, att, req, now)) return null;

    const at = new Date(now).toISOString();
    const first = !this.#store.exists;
    const row = this.#store.insertMessage({
      id: chatMessageId(now, crypto.getRandomValues(new Uint8Array(10))),
      room_id: room,
      author_id: att.user,
      author_name: gate.profile.author.name,
      body: frame.text,
      reply_to: replyTo,
      status: "checking",
      held_reason: null,
      client_req: req,
      created_at: at,
      edited_at: null,
      check_after: now + RECHECK_MS,
    });
    this.#store.logSend(att.user, now, now - DAY_MS);
    if (first) {
      this.#store.setMeta("term_id", att.term);
      this.#store.setMeta("course_code", att.course);
    }
    return row;
  }

  async #edit(
    ws: WebSocket,
    att: Attachment,
    frame: Extract<ChatClientFrame, { type: "edit" }>,
  ): Promise<void> {
    const { req, room } = frame;
    const row = await this.#inTurn(att.user, async () => {
      if (!(await this.#writeGate(ws, att, room, req))) return null;
      // Read after the wait above: the message may have gone, or gone up or
      // down, meanwhile.
      const own = this.#ownMessage(ws, att, room, frame.id, req);
      if (!own) return null;
      if (own.body === frame.text) {
        await this.#ack(ws, req, own);
        return null;
      }
      const at = Date.now();
      if (this.#slowDown(ws, att, req, at)) return null;
      this.#store.editMessage(
        own.id,
        frame.text,
        new Date(at).toISOString(),
        at + RECHECK_MS,
      );
      this.#store.logSend(att.user, at, at - DAY_MS);
      // Reports hid it from the room for good: new words don't bring it back.
      if (own.status === "held" && own.held_reason === "reported")
        this.#store.setModeration(own.id, "held", "reported", null);
      return own;
    });
    if (!row) return;
    const now = Date.now();
    // A re-read of the old words waiting in moderation no longer applies.
    if (row.status === "held" && row.held_reason === "reported")
      await this.#forgetReread(row.id);
    const edited = this.#store.message(row.id);
    if (!edited) return;
    if (edited.status === "held") {
      await this.#ack(ws, req, edited);
      return this.#toAuthor(edited, ws, "message");
    }
    await this.#scheduleAlarm(now);
    await this.#ack(ws, req, edited);
    await this.#toAuthor(edited, ws, "message");
    // Classmates don't see the new text until it's checked.
    if (row.status === "visible") await this.#withdrawn(row);
    if (await this.#spam(edited, now)) return;
    await this.#screen(edited);
  }

  async #delete(
    ws: WebSocket,
    att: Attachment,
    frame: Extract<ChatClientFrame, { type: "delete" }>,
  ): Promise<void> {
    const { req, room } = frame;
    const row = await this.#inTurn(att.user, async () => {
      const gate = await this.#writeGate(ws, att, room, req, {
        deleting: true,
      });
      if (!gate) return null;
      // Read after the wait above: one that went up meanwhile leaves a
      // tombstone, since classmates have it.
      const own = this.#ownMessage(ws, att, room, frame.id, req);
      if (own?.status === "visible")
        this.#store.tombstone(own.id, new Date().toISOString());
      else if (own) this.#store.deleteMessage(own.id);
      return own;
    });
    if (!row) return;
    if (row.status !== "visible") {
      // Nobody else sees it now: it went entirely.
      this.#sendFrame(ws, { type: "ack", req, message: null });
      const deleted: ChatServerFrame = { type: "deleted", room, id: row.id };
      for (const other of this.ctx.getWebSockets(att.user))
        if (other !== ws) this.#sendFrame(other, deleted);
      // It may have been up, and named someone, before an edit.
      if (wasUp(row)) await this.#forgetNotified(row);
      return;
    }
    // The room saw it: a tombstone keeps the record, without the text.
    const gone = this.#store.message(row.id);
    if (!gone) return;
    const [message] = await this.#render([gone]);
    this.#sendFrame(ws, { type: "ack", req, message: message ?? null });
    if (message)
      await this.#broadcast(room, () => ({ type: "message", message }), {
        except: ws,
        about: row.id,
      });
    await this.#forgetNotified(row);
  }

  async #react(
    ws: WebSocket,
    att: Attachment,
    frame: Extract<ChatClientFrame, { type: "react" }>,
  ): Promise<void> {
    const { req, room } = frame;
    const row = await this.#inTurn(att.user, async () => {
      if (!(await this.#writeGate(ws, att, room, req))) return null;
      const found = this.#store.message(frame.id);
      if (
        found?.room_id !== room ||
        found.status !== "visible" ||
        found.deleted_at
      ) {
        this.#error(ws, req, "not-found");
        return null;
      }
      const changed = this.#store.setReaction(
        found.id,
        frame.reaction,
        att.user,
        frame.on,
        new Date().toISOString(),
      );
      if (!changed) this.#error(ws, req, "full");
      return changed ? found : null;
    });
    if (!row) return;
    await this.#ack(ws, req, row);
    const reactions = this.#store.reactionsFor([row.id]).get(row.id) ?? {};
    await this.#broadcast(
      room,
      () => ({ type: "reactions", room, id: row.id, reactions }),
      { except: ws, about: row.id },
    );
  }

  async #typingFrame(
    att: Attachment,
    frame: Extract<ChatClientFrame, { type: "typing" }>,
  ): Promise<void> {
    const now = Date.now();
    const course = await this.#course();
    if (
      !course ||
      !att.canSend ||
      !canReadRoom(course.tree, frame.room, att.sections) ||
      this.#isReadOnly(course, now)
    )
      return;
    const key = `${att.user} ${frame.room}`;
    if (now - (this.#typing.get(key) ?? 0) < TYPING_EVERY_MS) return;
    this.#typing.set(key, now);
    const profile = await this.#profile(att.user, PROFILE_TTL_MS);
    if (!profile) return;
    const { directoryId, name } = profile.author;
    await this.#broadcast(frame.room, (other) =>
      other.user === att.user
        ? null
        : { type: "typing", room: frame.room, who: { directoryId, name } },
    );
  }

  async #read(
    att: Attachment,
    frame: Extract<ChatClientFrame, { type: "read" }>,
  ): Promise<void> {
    const course = await this.#course();
    const row = this.#store.message(frame.upTo);
    // Nothing to answer: a stale marker is simply ignored.
    if (
      !course ||
      row?.room_id !== frame.room ||
      !canReadRoom(course.tree, frame.room, att.sections)
    )
      return;
    await markRead(
      this.env.DB,
      att.user,
      frame.room,
      att.term,
      att.course,
      row.seq,
    );
    await readNotifications(
      this.env.DB,
      att.user,
      att.term,
      att.course,
      frame.room,
      row.seq,
      new Date().toISOString(),
    );
  }

  /** Kept on the socket, so it's still known after the object hibernates. */
  #lookingFrame(
    ws: WebSocket,
    att: Attachment,
    frame: Extract<ChatClientFrame, { type: "looking" }>,
  ): void {
    const next: Attachment = {
      ...att,
      looking: frame.room ? { room: frame.room, at: Date.now() } : null,
    };
    ws.serializeAttachment(next);
  }

  // ---------- moderation ----------

  /**
   * The spam guard (docs/MODERATION.md §2): the same text in many courses, or
   * a flood across courses, keeps the message from the room without
   * spending a model call on it. Its author sees which, in one line. True
   * when it stopped it. A D1 failure here lets the models screen it as usual.
   */
  async #spam(row: MessageRow, now: number): Promise<boolean> {
    const term = this.#termId;
    const courseCode = CourseCodeSchema.safeParse(this.#courseCode);
    if (!term || !courseCode.success) return false;
    const course = courseCode.data;
    let rule: Awaited<ReturnType<typeof checkCrossRoom>>;
    try {
      rule = await chatScreening.checkCrossRoom(this.env.DB, {
        userId: row.author_id,
        course,
        text: row.body,
        now: new Date(now),
      });
    } catch (error) {
      console.warn({ chat: "spam guard failed", error: String(error) });
      return false;
    }
    if (!rule) return false;
    await this.#apply(row.id, { state: "held", reason: rule }, row.body);
    // An earlier version may wait for a re-read; it no longer applies.
    await this.#forgetReread(row.id);
    try {
      await logDecision(this.env, {
        kind: "chat",
        targetId: chatTargetId(term, course, row.id),
        stage: "rules",
        verdict: "reject",
        reasons: [
          {
            code: "spam",
            source: "cross-room",
            action: "hold",
            crossRoom: rule,
          },
        ],
        now: new Date(now),
      });
    } catch (error) {
      // The log is for counts; the message stays out of the room either way.
      console.warn({ chat: "spam guard log failed", error: String(error) });
    }
    return true;
  }

  /**
   * Screens a message and applies the outcome. A failure leaves it
   * `checking` with its recheck time, so the alarm tries again.
   */
  async #screen(row: MessageRow): Promise<void> {
    const term = this.#termId;
    const course = this.#courseCode;
    if (!term || !course) return;
    this.#screening.set(row.id, (this.#screening.get(row.id) ?? 0) + 1);
    try {
      const result = await chatScreening.moderate(
        this.env,
        {
          kind: "chat",
          text: row.body,
          context: { targetId: chatTargetId(term, course, row.id), course },
        },
        { now: new Date() },
      );
      await this.#apply(
        row.id,
        chatModeration(result.decision, result.reasons),
        row.body,
        { help: offersHelpLine(result.decision, result.reasons) },
      );
    } catch (error) {
      console.warn({ chat: "screening failed", error: String(error) });
    } finally {
      const left = (this.#screening.get(row.id) ?? 1) - 1;
      if (left > 0) this.#screening.set(row.id, left);
      else this.#screening.delete(row.id);
    }
  }

  /**
   * A later decision from moderation (a re-read of a message posted while
   * the models were down, or the owner's own tools), through its handler.
   * The same decision twice changes nothing for the room, and a message
   * deleted since is ignored; a re-read with the help line's cue tells its
   * author again, and the app shows the line once a stretch anyway.
   */
  async applyDecision(target: {
    termId: string;
    courseCode: string;
    messageId: string;
    decision: "publish" | "hold" | "remove";
    /** Why, when moderation says (a retry's reasons); none from the owner's approve. */
    reasons?: readonly ModerationReason[];
    /**
     * The words it's about, a re-read's or the owner's: it applies only
     * while the message still says them, so it never lands on an edit.
     */
    text?: string;
    /**
     * A re-read's: it applies only to a message that's up or being checked,
     * so it never lifts what the spam guard or reports kept out.
     */
    retry?: true;
  }): Promise<{ changedTo: string } | null> {
    this.#bind(target.termId, target.courseCode);
    const moderation = chatModeration(target.decision, target.reasons ?? []);
    const row = this.#store.message(target.messageId);
    if (!row) return null;
    if (target.text !== undefined && row.body !== target.text)
      // Deleted since: only its tombstone's left, with nothing to decide.
      return row.deleted_at ? null : { changedTo: row.body };
    if (target.retry && row.status !== "visible" && row.status !== "checking")
      return null;
    await this.#apply(
      row.id,
      moderation,
      target.text,
      target.retry
        ? { help: offersHelpLine(target.decision, target.reasons ?? []) }
        : // The owner's own tools: what they say goes.
          { lift: true },
    );
    return null;
  }

  /** Drops a re-read waiting in moderation for this message: it's moot now. */
  async #forgetReread(messageId: string): Promise<void> {
    if (!this.#termId || !this.#courseCode) return;
    try {
      await withdrawFromQueue(
        this.env.DB,
        "chat",
        chatTargetId(this.#termId, this.#courseCode, messageId),
      );
    } catch (error) {
      // A stale re-read is harmless now (applyDecision checks the words).
      console.warn({ chat: "dropping a re-read failed", error: String(error) });
    }
  }

  /**
   * What reports/create needs about a message (docs/MODERATION.md §6), for
   * someone reporting it: whether they wrote it, whether classmates see it
   * now, and its text (never its author). Null when the reporter couldn't be
   * looking at it: no such message, a room they can't read, or one kept from
   * everyone but its author. One hidden by reports may still be on
   * someone's screen, so it's still found.
   */
  async reportTarget(target: {
    termId: string;
    courseCode: string;
    messageId: string;
    reporterId: string;
  }): Promise<{ own: boolean; shown: boolean; text: string } | null> {
    this.#bind(target.termId, target.courseCode);
    const row = this.#store.message(target.messageId);
    if (!row) return null;
    if (row.author_id === target.reporterId)
      return { own: true, shown: row.status === "visible", text: row.body };
    const reported = row.status === "held" && row.held_reason === "reported";
    if (row.status !== "visible" && !reported) return null;
    const [course, sections] = await Promise.all([
      this.#course(),
      planSections(
        userDataForJob(this.env),
        target.reporterId,
        target.termId,
        target.courseCode,
      ),
    ]);
    if (!course || !canReadRoom(course.tree, row.room_id, sections))
      return null;
    return { own: false, shown: row.status === "visible", text: row.body };
  }

  /**
   * A report (docs/MODERATION.md §6), with nobody to read it: the message is
   * hidden for its reporter at once, on every device, and from the room once
   * `CHAT_HIDE_AT_REPORTERS` different people have reported it. Null when
   * there's nothing the reporter could report. Reporting twice changes nothing.
   */
  async report(target: {
    termId: string;
    courseCode: string;
    messageId: string;
    reporterId: string;
  }): Promise<{ hidden: boolean } | null> {
    this.#bind(target.termId, target.courseCode);
    const row = this.#store.message(target.messageId);
    if (!row || row.author_id === target.reporterId) return null;
    const reporters = this.#store.hide(
      row.id,
      target.reporterId,
      new Date().toISOString(),
    );
    // The reporter's other tabs and devices drop it too.
    const gone: ChatServerFrame = {
      type: "moderation",
      room: row.room_id,
      id: row.id,
      moderation: { state: "removed" },
    };
    for (const ws of this.ctx.getWebSockets(target.reporterId))
      this.#sendFrame(ws, gone);
    if (row.status !== "visible" || !chatReportsHide(reporters))
      return { hidden: false };
    await this.#apply(row.id, { state: "held", reason: "reported" }, row.body);
    return { hidden: true };
  }

  /**
   * A report taken back (its Undo): the message is back for its reporter,
   * and, if that report was what hid it from the room, it's screened again
   * (its author may have changed its words since) and goes back up if it
   * passes. Null when this person had no report on it, or it's gone.
   */
  async withdrawReport(target: {
    termId: string;
    courseCode: string;
    messageId: string;
    reporterId: string;
  }): Promise<{ restored: boolean } | null> {
    this.#bind(target.termId, target.courseCode);
    const row = this.#store.message(target.messageId);
    if (!row || row.author_id === target.reporterId) return null;
    const reporters = this.#store.unhide(row.id, target.reporterId);
    if (reporters === null) return null;
    if (
      row.status === "held" &&
      row.held_reason === "reported" &&
      !chatReportsHide(reporters)
    ) {
      const now = Date.now();
      this.#store.setModeration(row.id, "checking", null, now + RECHECK_MS);
      await this.#scheduleAlarm(now);
      const checking = this.#store.message(row.id);
      if (checking) await this.#screen(checking);
      return { restored: this.#store.message(row.id)?.status === "visible" };
    }
    if (row.status === "visible") {
      const course = await this.#course();
      const [message] = await this.#render([row]);
      if (course && message)
        for (const ws of this.ctx.getWebSockets(target.reporterId)) {
          const att = this.#attachment(ws);
          if (att?.hello && canReadRoom(course.tree, row.room_id, att.sections))
            this.#sendFrame(ws, { type: "message", message });
        }
    }
    return { restored: false };
  }

  /**
   * The owner's chat/remove (V2.md §10) found a message outside the queue:
   * its words for the queue, never its author. Null when it's gone or
   * already removed.
   */
  async messageForOwner(target: {
    termId: string;
    courseCode: string;
    messageId: string;
  }): Promise<{ text: string } | null> {
    this.#bind(target.termId, target.courseCode);
    const row = this.#store.message(target.messageId);
    // Already taken down: nothing left to remove (its item has the Undo).
    return row && row.status !== "removed" ? { text: row.body } : null;
  }

  /**
   * "Stop this author posting in Chat" (V2.md §10), through one of their
   * messages: the object knows who wrote it, records the stop on them and
   * puts it in force. False when the message is gone. Idempotent per stop.
   */
  async stopAuthor(target: {
    termId: string;
    courseCode: string;
    messageId: string;
    stop: { id: string; until: string };
  }): Promise<boolean> {
    this.#bind(target.termId, target.courseCode);
    const row = this.#store.message(target.messageId);
    if (!row) return false;
    await this.env.DB.batch([
      recordStopStatement(this.env.DB, {
        id: target.stop.id,
        surface: "chat",
        userId: row.author_id,
        until: target.stop.until,
        now: new Date(),
      }),
      applyStopStatement(this.env.DB, "chat", target.stop.id),
    ]);
    return true;
  }

  /**
   * Account deletion (V2.md §4.7, the daily purge): everything the person
   * left in this course goes, whatever its state: their messages with the
   * reactions on them, their reactions elsewhere, their send log and any
   * socket still open. Classmates see the messages go, as when an author
   * deletes one; moderation keeps its decisions but no longer waits on
   * them. Idempotent: a second call finds nothing and changes nothing.
   */
  async purgeAuthor(target: {
    termId: string;
    courseCode: string;
    userId: string;
  }): Promise<{ messages: number }> {
    this.#bind(target.termId, target.courseCode);
    // Should the same directory ID write here again, it's recorded again.
    this.#authorsRecorded.delete(target.userId);
    for (const ws of this.ctx.getWebSockets(target.userId))
      ws.close(CHAT_CLOSE.signedOut, "Sign in again.");
    const gone = this.#store.purgeAuthor(target.userId);
    for (const row of gone) {
      await withdrawFromQueue(
        this.env.DB,
        "chat",
        chatTargetId(target.termId, target.courseCode, row.id),
      );
      if (wasUp(row)) await this.#forgetNotified(row);
      if (row.status !== "visible") continue;
      await this.#broadcast(row.room_id, () => ({
        type: "deleted",
        room: row.room_id,
        id: row.id,
      }));
      await this.#recordWithdrawn(row);
    }
    return { messages: gone.length };
  }

  /**
   * The person's own messages in this course, for their data file
   * (docs/DATA.md §5.6): their words and where they are. A reply names
   * what it answers by id only, never someone else's words.
   */
  async exportAuthor(target: {
    termId: string;
    courseCode: string;
    userId: string;
  }): Promise<ExportChatMessage[]> {
    this.#bind(target.termId, target.courseCode);
    return this.#store.authorMessages(target.userId).flatMap((row) => {
      const message = ExportChatMessageSchema.safeParse({
        termId: target.termId,
        courseCode: target.courseCode,
        roomId: row.room_id,
        id: row.id,
        body: row.body,
        replyTo: row.reply_to,
        status: row.status,
        createdAt: row.created_at,
        editedAt: row.edited_at,
      });
      return message.success ? [message.data] : [];
    });
  }

  /**
   * Moves a message to a moderation state and tells whoever may see the
   * change. `screenedText`: the text the decision was about; if the author
   * edited it since, the edit's own screening decides instead. `help`: the
   * screening read self-harm in a message that's up, so its author's app may
   * show the help line (~/core/chat help-line); only they are told, even when
   * nothing else changed (a re-read of a message that was already up).
   */
  async #apply(
    id: string,
    moderation: Moderation,
    screenedText?: string,
    options: { lift?: boolean; help?: boolean } = {},
  ): Promise<void> {
    const row = this.#store.message(id);
    if (!row || (screenedText !== undefined && row.body !== screenedText))
      return;
    // What the owner removed stays removed, and what the spam guard or
    // reports kept out stays out, whatever a screening says; only the
    // owner's own tools (`lift`) change it.
    if (!options.lift && row.status === "removed") return;
    if (
      moderation.state === "visible" &&
      !options.lift &&
      row.status === "held" &&
      (row.held_reason === "reported" ||
        row.held_reason === "repeat" ||
        row.held_reason === "flood")
    )
      return;
    const { status, heldReason } = statusOf(moderation);
    // Still checking means moderation's cron retries it and calls back.
    this.#store.setModeration(id, status, heldReason, null);
    const changed = row.status !== status || row.held_reason !== heldReason;
    const help = options.help === true && status === "visible";
    if (!changed && !help) return;
    let after: MessageRow = {
      ...row,
      status,
      held_reason: heldReason,
      check_after: null,
    };
    // One that waited for its author or the owner is posted now, not when it
    // was written. A check alone takes a moment, and keeps its place.
    const waited = row.status !== "checking" || row.edited_at !== null;
    if (status === "visible" && !row.shown && waited)
      after = this.#store.postLast(after, new Date().toISOString());
    const frame: ChatServerFrame = {
      type: "moderation",
      room: row.room_id,
      id,
      moderation,
      ...(help ? { help: true } : {}),
    };
    for (const ws of this.ctx.getWebSockets(row.author_id))
      this.#sendFrame(ws, frame);
    if (!changed) return;
    if (after.seq !== row.seq) await this.#toAuthor(after, null, "message");
    if (status === "visible") await this.#published(after);
    else if (row.status === "visible") await this.#withdrawn(row);
    // Not up, and not on its way back: an edit still being checked waits.
    if ((status === "held" || status === "removed") && wasUp(row))
      await this.#forgetNotified(row);
  }

  /** Nobody can open it any more, so nobody's bell counts it. */
  async #forgetNotified(row: MessageRow): Promise<void> {
    const parsed = parseRoomId(row.room_id);
    if (!parsed) return;
    await readGoneNotifications(
      this.env.DB,
      parsed.termId,
      parsed.courseCode,
      row.id,
      new Date().toISOString(),
    );
  }

  /** Whether a message still is as `row` has it, after a wait. */
  #isCurrent(row: MessageRow): boolean {
    const now = this.#store.message(row.id);
    return now?.status === row.status && now.body === row.body;
  }

  /** A message everyone in the room may now see. */
  async #published(row: MessageRow): Promise<void> {
    const [message] = await this.#render([row]);
    if (!message) return;
    // Its names and rooms are read first: deleted or edited meanwhile, its
    // old words don't go out after what took their place.
    const current = () => this.#isCurrent(row);
    await this.#broadcast(
      row.room_id,
      (other) =>
        other.user === row.author_id || !current()
          ? null
          : {
              type: "message",
              message,
              ...(row.shown ? {} : { fresh: true }),
            },
      { about: row.id },
    );
    if (current()) this.#store.markShown(row.id);
    await this.#recordVisible(row);
    if (!current()) return;
    // Pushes go out after the room has the message (V2.md §8.4 step 4).
    this.ctx.waitUntil(this.#notify(row));
  }

  /**
   * Mentions and replies (V2.md §6.1): who the message is for hears about
   * it, with a push unless they're looking at the room now. A failure here
   * never undoes the message; it's logged and the person still has it
   * unread.
   */
  async #notify(row: MessageRow): Promise<void> {
    try {
      const course = await this.#course();
      if (!course) return;
      // A reply notifies the author of the message it answers.
      const original = row.reply_to ? this.#store.message(row.reply_to) : null;
      const actor = await this.#profile(row.author_id, PROFILE_TTL_MS);
      const looking = this.#looking(row.room_id, course, Date.now());
      const told = await chatNotifier.message(this.env, {
        row,
        course,
        actorName: actor?.author.name ?? row.author_name,
        repliedTo:
          original && original.status !== "removed" ? original.author_id : null,
        looking,
        hiddenFrom: this.#store.hiders(row.id),
        now: new Date(),
      });
      // Someone looking may have read it before their row was there to clear.
      const seen = told.map((r) => r.userId).filter((id) => looking.has(id));
      await readSeenNotifications(this.env.DB, row, seen, new Date());
      // Gone, or not posted after an edit, while that was written: read it,
      // as those do.
      const still = this.#store.message(row.id);
      if (
        !still ||
        still.deleted_at ||
        (still.status !== "visible" && still.status !== "checking")
      )
        await this.#forgetNotified(row);
    } catch (error) {
      console.warn({ chat: "notify failed", error: String(error) });
    }
  }

  /**
   * People with the room on their screen now. A socket alone doesn't say so:
   * the app keeps one for every class in the list, in a hidden tab too.
   */
  #looking(room: RoomId, course: ChatCourse, now: number): Set<string> {
    const out = new Set<string>();
    for (const ws of this.ctx.getWebSockets()) {
      const att = this.#attachment(ws);
      if (
        att?.looking?.room !== room ||
        !canReadRoom(course.tree, room, att.sections)
      )
        continue;
      // Pings are answered without waking the object, which can still tell when.
      const pinged = this.ctx.getWebSocketAutoResponseTimestamp(ws);
      const heard = Math.max(att.looking.at, pinged?.getTime() ?? 0);
      if (now - heard <= LOOKING_FOR_MS) out.add(att.user);
    }
    return out;
  }

  /**
   * The daily chat digest (V2.md §6.6) asks for the messages it lists, per
   * reader: the ones still visible, in rooms the reader can still read,
   * with their text and where they are. Deleted, held and removed ones are
   * left out, so are ones the reader reported, and so is a section's room
   * once its section left the reader's plans.
   */
  async digestMessages(target: {
    termId: string;
    courseCode: string;
    readers: readonly { userId: string; ids: readonly string[] }[];
  }): Promise<
    {
      userId: string;
      messages: {
        id: string;
        text: string;
        place: string;
      }[];
    }[]
  > {
    this.#bind(target.termId, target.courseCode);
    const course = await this.#course();
    const data = userDataForJob(this.env);
    const out = [];
    for (const { userId, ids } of target.readers) {
      const rows = this.#store.exists
        ? ids.flatMap((id) => {
            const row = this.#store.message(id);
            return row?.status === "visible" &&
              !row.deleted_at &&
              !this.#store.hiders(row.id).has(userId)
              ? [row]
              : [];
          })
        : [];
      // One reader whose plans won't open (no key, or a body that won't)
      // reads only the course's room: the others' digests still go.
      const sections =
        course && rows.some((r) => parseRoomId(r.room_id)?.kind !== "course")
          ? await planSections(
              data,
              userId,
              target.termId,
              target.courseCode,
            ).catch((error: unknown) => {
              console.warn({
                chat: "digest reader's plans didn't open",
                error: error instanceof Error ? error.name : "error",
              });
              return [];
            })
          : [];
      out.push({
        userId,
        messages: rows
          .filter(
            (row) => course && canReadRoom(course.tree, row.room_id, sections),
          )
          .map((row) => ({
            id: row.id,
            text: row.body,
            place: chatPlaceWords(
              row.room_id,
              course?.tree.byId.get(row.room_id) ?? null,
            ),
          })),
      });
    }
    return out;
  }

  /**
   * The newest message in each of `rooms` that the person can read, for the
   * chat list's second line: a preview, or a tombstone's flag. Rooms with
   * nothing shown yet are left out.
   */
  async latestFor(target: {
    termId: string;
    courseCode: string;
    userId: string;
    rooms: readonly RoomId[];
  }): Promise<ChatLatestMessage[]> {
    this.#bind(target.termId, target.courseCode);
    if (!this.#store.exists) return [];
    const course = await this.#course();
    if (!course) return [];
    const sections = await planSections(
      userDataForJob(this.env),
      target.userId,
      target.termId,
      target.courseCode,
    );
    const rows = target.rooms.flatMap((room) => {
      if (!canReadRoom(course.tree, room, sections)) return [];
      const row = this.#store.latestVisible(room, target.userId);
      return row ? [row] : [];
    });
    const profiles = await this.#profilesFor(rows.map((r) => r.author_id));
    return rows.map((row) => ({
      id: row.id,
      room: row.room_id,
      author: profiles.get(row.author_id)?.author ?? {
        directoryId: row.author_id,
        name: row.author_name,
      },
      text: row.deleted_at ? "" : chatPreview(row.body),
      deleted: row.deleted_at !== null,
      createdAt: row.created_at,
    }));
  }

  /** A message classmates saw that's gone for now (edited, held or removed). */
  async #withdrawn(row: MessageRow): Promise<void> {
    await this.#broadcast(row.room_id, (other) =>
      other.user === row.author_id
        ? null
        : {
            type: "moderation",
            room: row.room_id,
            id: row.id,
            moderation: { state: "removed" },
          },
    );
    await this.#recordWithdrawn(row);
  }

  /** D1's room row stops counting a message the room no longer shows. */
  async #recordWithdrawn(row: MessageRow): Promise<void> {
    const parsed = parseRoomId(row.room_id);
    if (!parsed) return;
    const newest = this.#store.latestVisible(row.room_id, "");
    await recordWithdrawn(this.env.DB, {
      termId: parsed.termId,
      courseCode: parsed.courseCode,
      roomId: row.room_id,
      goneSeq: row.seq,
      newest: newest ? { seq: newest.seq, at: newest.created_at } : null,
    });
  }

  async #recordVisible(row: MessageRow): Promise<void> {
    const course = await this.#course();
    const parsed = parseRoomId(row.room_id);
    if (!parsed) return;
    await recordVisible(this.env.DB, {
      termId: parsed.termId,
      courseCode: parsed.courseCode,
      roomId: row.room_id,
      kind: parsed.kind,
      sections: course ? roomSectionCodes(course.tree, row.room_id) : [],
      seq: row.seq,
      at: row.created_at,
      authorId: row.author_id,
    });
  }

  // ---------- retention and rechecks (alarms) ----------

  override async alarm(): Promise<void> {
    if (!this.#store.exists) return;
    const term = this.#store.meta("term_id");
    const course = this.#store.meta("course_code");
    if (term && course) this.#bind(term, course);
    const now = Date.now();
    const retention = await this.#retention(now);
    if (retention && now >= retention.deleteAt) return this.#purge();
    if (
      retention &&
      now >= retention.readOnlyAt &&
      this.#store.meta("read_only_announced") !== "1"
    ) {
      this.#store.setMeta("read_only_announced", "1");
      // The app reconnects and its new welcome says the rooms are read-only.
      for (const ws of this.ctx.getWebSockets())
        ws.close(CHAT_CLOSE.readOnly, "This term's chat is read-only now.");
    }
    await this.#recheck(now);
    await this.#scheduleAlarm(now);
  }

  /**
   * Messages still `checking` past their recheck time (the object was
   * evicted mid-check, or moderation threw): take moderation's latest
   * decision if it's about this text, or screen again.
   */
  async #recheck(now: number): Promise<void> {
    const term = this.#termId;
    const course = this.#courseCode;
    if (!term || !course) return;
    for (const row of this.#store.dueForCheck(now, RECHECK_BATCH)) {
      if (this.#screening.has(row.id)) continue;
      this.#store.setCheckAfter(row.id, now + RECHECK_MS);
      try {
        const latest = await chatScreening.latestDecision(
          this.env.DB,
          "chat",
          chatTargetId(term, course, row.id),
        );
        if (latest && latest.decidedAt >= (row.edited_at ?? row.created_at))
          await this.#apply(
            row.id,
            chatModeration(latest.decision, latest.reasons),
            row.body,
            { help: offersHelpLine(latest.decision, latest.reasons) },
          );
        else await this.#screen(row);
      } catch (error) {
        console.warn({ chat: "recheck failed", error: String(error) });
      }
    }
  }

  /** When this course's rooms turn read-only and are deleted, stored once known. */
  async #retention(now: number): Promise<ChatRetention | null> {
    const readOnlyAt = this.#store.meta("read_only_at");
    const deleteAt = this.#store.meta("delete_at");
    if (readOnlyAt && deleteAt)
      return { readOnlyAt: Number(readOnlyAt), deleteAt: Number(deleteAt) };
    if (!this.#termId) return null;
    const { term, calendar } = await loadTermDates(this.env.DATA, this.#termId);
    const retention = chatRetention(calendar, term, now);
    if (retention && this.#store.exists) {
      this.#store.setMeta("read_only_at", String(retention.readOnlyAt));
      this.#store.setMeta("delete_at", String(retention.deleteAt));
    }
    return retention;
  }

  #isReadOnly(course: ChatCourse, now: number): boolean {
    const stored = this.#store.meta("read_only_at");
    const readOnlyAt = stored
      ? Number(stored)
      : chatRetention(course.calendar, course.term, now)?.readOnlyAt;
    return readOnlyAt !== undefined && now >= readOnlyAt;
  }

  /** The next alarm: the earliest recheck, read-only time or deletion. */
  async #scheduleAlarm(now: number): Promise<void> {
    if (!this.#store.exists) return;
    const retention = await this.#retention(now);
    const next = retention
      ? now < retention.readOnlyAt
        ? retention.readOnlyAt
        : retention.deleteAt
      : now + RETENTION_RETRY_MS;
    const check = this.#store.nextCheck();
    const at = check === null ? next : Math.min(next, check);
    const current = await this.ctx.storage.getAlarm();
    if (current === null || current > at) await this.ctx.storage.setAlarm(at);
  }

  /** Retention's end: the object's storage and the course's D1 rows. */
  async #purge(): Promise<void> {
    if (this.#termId && this.#courseCode)
      await deleteCourseRows(this.env.DB, this.#termId, this.#courseCode);
    for (const ws of this.ctx.getWebSockets())
      ws.close(CHAT_CLOSE.deleted, "This term's chat was deleted.");
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.#store.forget();
  }

  // ---------- helpers ----------

  #bind(term: string, course: string): void {
    this.#termId ??= term;
    this.#courseCode ??= course;
  }

  async #course(): Promise<ChatCourse | null> {
    const now = Date.now();
    if (this.#catalog && now - this.#catalog.at < CATALOG_TTL_MS)
      return this.#catalog.value;
    if (!this.#termId || !this.#courseCode) return null;
    const value = await loadChatCourse(
      this.env.DATA,
      this.#termId,
      this.#courseCode,
    );
    this.#catalog = { at: now, value };
    return value;
  }

  /** A person as they are now; `maxAge` 0 reads D1 fresh (blocks, deletion). */
  async #profile(userId: string, maxAge: number): Promise<ChatProfile | null> {
    return (await this.#profilesFor([userId], maxAge)).get(userId) ?? null;
  }

  async #profilesFor(
    ids: readonly string[],
    maxAge = PROFILE_TTL_MS,
  ): Promise<Map<string, ChatProfile>> {
    const now = Date.now();
    const out = new Map<string, ChatProfile>();
    const missing: string[] = [];
    for (const id of new Set(ids)) {
      const hit = this.#profiles.get(id);
      if (hit && now - hit.at < maxAge) out.set(id, hit.profile);
      else missing.push(id);
    }
    if (missing.length > 0)
      for (const [id, profile] of await readProfiles(this.env.DB, missing)) {
        this.#profiles.set(id, { at: now, profile });
        out.set(id, profile);
      }
    return out;
  }

  /**
   * Messages as the protocol sends them, with reactions and, on a reply,
   * the quote of the message it answers. `viewer`: one reader's page, so
   * an original they reported quotes as unavailable for them; frames to the
   * whole room leave it out (the app quotes what it has loaded first).
   */
  async #render(
    rows: readonly MessageRow[],
    viewer?: string,
  ): Promise<ChatMessage[]> {
    const ids = rows.map((r) => r.id);
    const reactions = this.#store.reactionsFor(ids);
    const originals = this.#store.messages(
      rows.flatMap((r) => (r.reply_to ? [r.reply_to] : [])),
    );
    const profiles = await this.#profilesFor([
      ...rows.map((r) => r.author_id),
      ...[...originals.values()].map((o) => o.author_id),
    ]);
    const authorOf = (row: MessageRow): ChatAuthor =>
      profiles.get(row.author_id)?.author ?? {
        // The account is gone: the name it wrote under.
        directoryId: row.author_id,
        name: row.author_name,
      };
    const quote = (row: MessageRow, id: string): ReplyPreview => {
      const original = originals.get(id);
      // Gone, or (older rows) somewhere else: nothing to show.
      if (original?.room_id !== row.room_id) return unavailablePreview(id);
      return replyPreview({
        id,
        authorName: authorOf(original).name,
        text: original.body,
        // Only what everyone in the room sees: never a held, removed or
        // re-checking message's words, and not one this reader reported.
        shown:
          original.status === "visible" &&
          original.deleted_at === null &&
          (viewer === undefined || !this.#store.hiders(id).has(viewer)),
      });
    };
    return rows.map((row) => ({
      id: row.id,
      room: row.room_id,
      author: authorOf(row),
      text: row.body,
      createdAt: row.created_at,
      editedAt: row.edited_at,
      replyTo: row.reply_to,
      replyPreview: row.reply_to === null ? null : quote(row, row.reply_to),
      reactions: reactions.get(row.id) ?? {},
      moderation: moderationOf(row),
      deleted: row.deleted_at !== null,
    }));
  }

  /** Visible to everyone in the room; checking and held ones to their author only. */
  #canSee(row: MessageRow, userId: string): boolean {
    return (
      row.status === "visible" ||
      (row.author_id === userId && row.status !== "removed")
    );
  }

  /** The author's own message in the room, or an error sent. */
  #ownMessage(
    ws: WebSocket,
    att: Attachment,
    room: RoomId,
    id: string,
    req: string,
  ): MessageRow | null {
    const row = this.#store.message(id);
    if (
      row?.room_id !== room ||
      row.status === "removed" ||
      row.deleted_at !== null
    ) {
      this.#error(ws, req, "not-found");
      return null;
    }
    if (row.author_id !== att.user) {
      this.#error(ws, req, "not-yours");
      return null;
    }
    return row;
  }

  /**
   * Whether the person may write in the room now: they can read it, the
   * term isn't over, Chat isn't read-only, the room is still listed, and
   * no admin block holds them. Sends the error and returns null otherwise.
   * `deleting`: a read-only room still lets you take back your own words.
   */
  async #writeGate(
    ws: WebSocket,
    att: Attachment,
    room: RoomId,
    req: string,
    { deleting = false } = {},
  ): Promise<{ course: ChatCourse; profile: ChatProfile } | null> {
    const [course, profile] = await Promise.all([
      this.#course(),
      this.#profile(att.user, 0),
    ]);
    const now = Date.now();
    if (!profile?.active) {
      this.#error(ws, req, "signed-out");
      return null;
    }
    if (!course || !canReadRoom(course.tree, room, att.sections)) {
      this.#error(ws, req, "not-a-member");
      return null;
    }
    if (
      !deleting &&
      (!att.canSend ||
        this.#isReadOnly(course, now) ||
        !isListedRoom(course.tree, room))
    ) {
      this.#error(ws, req, "read-only");
      return null;
    }
    const blockedUntil = profile.chatBlockedUntil
      ? Date.parse(profile.chatBlockedUntil)
      : Number.NaN;
    // A stop is from posting: their own words are still theirs to take back.
    if (!deleting && blockedUntil > now) {
      this.#error(
        ws,
        req,
        "slow-down",
        Math.max(1, Math.ceil((blockedUntil - now) / 1000)),
        new Date(blockedUntil).toISOString(),
      );
      return null;
    }
    return { course, profile };
  }

  /**
   * One person's writes, one at a time: each waits on D1 before it touches
   * the store, and D1 may answer a later frame first, which would swap two
   * messages or leave on a reaction just taken off.
   */
  async #inTurn<T>(userId: string, write: () => Promise<T>): Promise<T> {
    const turn = (this.#turns.get(userId) ?? Promise.resolve()).then(write);
    const over = turn.then(
      () => {},
      () => {},
    );
    this.#turns.set(userId, over);
    try {
      return await turn;
    } finally {
      if (this.#turns.get(userId) === over) this.#turns.delete(userId);
    }
  }

  /** Sends `slow-down` and returns true past a send limit. */
  #slowDown(ws: WebSocket, att: Attachment, req: string, now: number): boolean {
    let wait = 0;
    for (const limit of CHAT_SEND_LIMITS) {
      const window = limit.seconds * 1000;
      const { count, first } = this.#store.sendsSince(att.user, now - window);
      if (count >= limit.count && first !== null)
        wait = Math.max(wait, Math.ceil((first + window - now) / 1000));
    }
    if (wait <= 0) return false;
    this.#error(ws, req, "slow-down", Math.max(1, wait));
    return true;
  }

  async #ack(ws: WebSocket, req: string, row: MessageRow): Promise<void> {
    const [message] = await this.#render([row]);
    this.#sendFrame(ws, { type: "ack", req, message: message ?? null });
  }

  /** The author's other sockets (other tabs and devices) get their own message too; all of them with no `except`. */
  async #toAuthor(
    row: MessageRow,
    except: WebSocket | null,
    type: "message",
  ): Promise<void> {
    const others = this.ctx
      .getWebSockets(row.author_id)
      .filter((ws) => ws !== except);
    if (others.length === 0) return;
    const [message] = await this.#render([row]);
    // Changed while its names were read: what changed it says so itself.
    if (!message || !this.#isCurrent(row)) return;
    for (const ws of others) this.#sendFrame(ws, { type, message });
  }

  /**
   * A frame to every socket that has said hello and can read the room.
   * `about`: the message it's about, which anyone who reported it doesn't
   * get.
   */
  async #broadcast(
    room: RoomId,
    frameFor: (att: Attachment) => ChatServerFrame | null,
    options: { except?: WebSocket; about?: string } = {},
  ): Promise<void> {
    const course = await this.#course();
    if (!course) return;
    const hiders = options.about
      ? this.#store.hiders(options.about)
      : new Set<string>();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === options.except) continue;
      const att = this.#attachment(ws);
      if (
        !att?.hello ||
        hiders.has(att.user) ||
        !canReadRoom(course.tree, room, att.sections)
      )
        continue;
      const frame = frameFor(att);
      if (frame) this.#sendFrame(ws, frame);
    }
  }

  #attachment(ws: WebSocket): Attachment | null {
    const parsed = AttachmentSchema.safeParse(ws.deserializeAttachment());
    return parsed.success ? parsed.data : null;
  }

  #error(
    ws: WebSocket,
    req: string | null,
    code: ChatErrorCode,
    retryAfter: number | null = null,
    until: string | null = null,
  ): void {
    this.#sendFrame(ws, {
      type: "error",
      req,
      code,
      retryAfter,
      ...(until ? { until } : {}),
    });
  }

  #sendFrame(ws: WebSocket, frame: ChatServerFrame): void {
    try {
      ws.send(JSON.stringify(frame));
    } catch {
      // The socket closed under us; its close handler cleans up.
    }
  }
}
