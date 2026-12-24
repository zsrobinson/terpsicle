// Terpsicle Chat end to end (V2.md §8): the socket route, the CourseChat
// object over real WebSockets against D1 and R2, the moderation paths,
// retention alarms, the chat/* routes and chat_members from sync pushes.
// Every frame the object sends is checked against ChatServerFrameSchema.
import {
  createExecutionContext,
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from "vitest";
import { findTestUser } from "~/core/auth";
import { addDays } from "~/core/ics";
import { SLURS, textFingerprint } from "~/core/moderation";
import {
  type AcademicCalendar,
  CHAT_PROTOCOL_VERSION,
  type ChatClientFrame,
  ChatJoinsResultSchema,
  type ChatMembersResult,
  ChatMembersResultSchema,
  type ChatServerFrame,
  ChatServerFrameSchema,
  type ChatUnreadResult,
  ChatUnreadResultSchema,
  calendarKey,
  courseRoomId,
  deptChunkKey,
  IsoDateSchema,
  type ModerationInput,
  type ModerationReason,
  type ModerationResult,
  manifestKey,
  type Plan,
  professorRoomId,
  type SettingsDoc,
  sectionRoomId,
  TERMS_KEY,
} from "~/core/schema";
import { NotificationsInboxResultSchema } from "~/core/schema/notifications";
import {
  aCourse,
  aDeptChunk,
  aManifest,
  aManifestDepartment,
  aPlan,
  aPlanCourse,
  aPublishedCalendar,
  aSavedCourse,
  aSection,
  aSettingsDoc,
  aTerm,
  aTermsFile,
  FIXTURE_HASH,
} from "~/fixtures";
import { type ApiEnv, handleApi } from "../api/router";
import { startSession } from "../auth/session";
import { upsertUser } from "../auth/store";
import { moderationHandlers } from "../moderation/handlers";
import { sendChatDigests } from "../notifications/digest";
import { openedBodyFor } from "../sync/testing";
import { createWorker } from "../worker";
import {
  CHAT_CLOSE,
  type CourseChat,
  chatScreening,
  LOOKING_FOR_MS,
} from "./course-chat";
import { chatTargetId } from "./moderation-handler";
import { chatNotifier, notifyChatMessage } from "./notify";

const ORIGIN = "https://terpsicle.com";
const TERM = "202701";
const COURSE = "CMSC351";
const DAY = 86_400_000;

const courseRoom = courseRoomId(TERM, COURSE);
const brandtRoom = professorRoomId(TERM, COURSE, ["Ada Brandt"]);
const mossRoom = professorRoomId(TERM, COURSE, ["Lee Moss"]);
const room0101 = sectionRoomId(TERM, COURSE, "0101");
const room0201 = sectionRoomId(TERM, COURSE, "0201");

// ---------- the catalog in R2 ----------

/** A calendar whose last day of classes is `days` from today. */
function calendarEndingIn(days: number): AcademicCalendar {
  // Counted from today on campus: retention turns on at midnight Eastern
  // (src/core/chat/retention.ts), so a UTC date is a day ahead from 00:00 to
  // 04:00 UTC and the room would still be writable.
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
  }).format(new Date());
  const end = addDays(IsoDateSchema.parse(today), days);
  return aPublishedCalendar({ termId: TERM, classesEnd: end });
}

/** CMSC351, with who teaches 0102 and 0101 (both Ada Brandt's, unless it says). */
async function putCatalog(
  calendar: AcademicCalendar = calendarEndingIn(60),
  of0102 = "Ada Brandt",
  of0101 = "Ada Brandt",
) {
  const course = aCourse({
    code: COURSE,
    sections: [
      aSection({ code: "0101", instructors: [of0101] }),
      aSection({ code: "0102", instructors: [of0102] }),
      aSection({ code: "0201", instructors: ["Lee Moss"] }),
    ],
  });
  await Promise.all([
    env.DATA.put(TERMS_KEY, JSON.stringify(aTermsFile({ terms: [aTerm()] }))),
    env.DATA.put(
      manifestKey(TERM),
      JSON.stringify(
        aManifest({
          departments: [
            aManifestDepartment({ code: "CMSC", hash: FIXTURE_HASH }),
          ],
        }),
      ),
    ),
    env.DATA.put(
      deptChunkKey(TERM, "CMSC", FIXTURE_HASH),
      JSON.stringify(aDeptChunk({ courses: [course] })),
    ),
    env.DATA.put(calendarKey(TERM), JSON.stringify(calendar)),
  ]);
}

// ---------- moderation, stood in for ----------

/** The context moderation calls a handler with (MODERATION.md §6). */
const decided = (reasons: ModerationReason[] = []) => ({
  db: env.DB,
  now: new Date(),
  reasons,
});

const clean = (decision: ModerationResult["decision"]): ModerationResult => ({
  decision,
  reasons: [],
  model: { guard: null, policy: null },
  scores: {},
});

/**
 * The models' answers by marker in the text: "[hold]" is graded work,
 * "[remove]" spam, "[retry]" a model that didn't answer, "[throw]" a D1
 * failure, "[self-harm]" Guard's self-harm read (posted); anything else
 * publishes.
 */
async function fakeModerate(
  _env: unknown,
  input: ModerationInput,
): Promise<ModerationResult> {
  const { text } = input;
  if (text.includes("[throw]")) throw new Error("D1 is down");
  // What moderate() gives chat: posted or not posted, never held for anyone.
  if (text.includes("[hold]"))
    return {
      ...clean("remove"),
      reasons: [
        { code: "targets-person", source: "policy", action: "hold", score: 1 },
      ],
    };
  if (text.includes("[remove]"))
    return {
      ...clean("remove"),
      reasons: [{ code: "slur", source: "rules", action: "remove" }],
    };
  // Talk of self-harm goes up, with Guard's read (the help line's cue).
  if (text.includes("[self-harm]"))
    return {
      ...clean("publish"),
      reasons: [
        { code: "self-harm", source: "guard", action: "flag", category: "S11" },
      ],
    };
  // The models were down: posted on the rules alone, read again later.
  if (text.includes("[retry]"))
    return {
      ...clean("publish"),
      reasons: [
        { code: "model-unavailable", source: "system", action: "flag" },
      ],
    };
  return clean("publish");
}

let moderateSpy: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  await env.DB.batch(
    [
      "chat_members",
      "chat_follows",
      "chat_rooms",
      "chat_read_markers",
      "chat_room_prefs",
      "chat_author_courses",
      "chat_send_hashes",
      "notifications",
      "notification_settings",
      "notification_deliveries",
      "sync_docs",
      "sync_heads",
      "counters",
      "sessions",
      "moderation_decisions",
      "moderation_queue",
      "moderation_author_stops",
      "author_stops",
      "reports",
      "users",
    ].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
  );
  await putCatalog();
  moderateSpy = vi
    .spyOn(chatScreening, "moderate")
    .mockImplementation(fakeModerate);
  opened.length = 0;
});

afterEach(() => {
  for (const client of opened) client.close();
  vi.restoreAllMocks();
});

// ---------- people, plans and sockets ----------

const worker = createWorker({ fetch: () => new Response("app") });
const ctx = createExecutionContext();

function testEnv(level: "on" | "read" | "off" = "on"): Env {
  return { ...env, CHAT_ENABLED: level } as unknown as Env;
}

const opened: Client[] = [];

class Person {
  constructor(
    readonly id: string,
    readonly cookie: string,
  ) {}

  api(
    path: string,
    body: unknown,
    level: "on" | "off" = "on",
    now: Date = new Date(),
  ) {
    return handleApi(
      new Request(`${ORIGIN}/api/${path}`, {
        method: "POST",
        body: JSON.stringify(body),
        headers: {
          "Content-Type": "application/json",
          Origin: ORIGIN,
          "Sec-Fetch-Site": "same-origin",
          Cookie: this.cookie,
        },
      }),
      { ...env, CHAT_ENABLED: level } as unknown as ApiEnv,
      { waitUntil: () => {} },
      now,
    );
  }

  /** Saves plans (and settings) through sync/push, which refreshes chat_members. */
  async push(plans: Plan[], settings?: SettingsDoc, baseRevs: number[] = []) {
    const docs = [
      ...plans.map((plan, i) => ({
        kind: "plan" as const,
        id: plan.id,
        baseRev: baseRevs[i] ?? 0,
        body: plan,
      })),
      ...(settings
        ? [
            {
              kind: "settings" as const,
              id: "settings",
              baseRev: 0,
              body: settings,
            },
          ]
        : []),
    ];
    const response = await this.api("sync/push", { docs });
    expect(response.status).toBe(200);
    return (await response.json()) as {
      results: { status: string; rev?: number }[];
    };
  }

  socketRequest(
    query = `term=${TERM}&course=${COURSE}`,
    headers: Record<string, string> = {},
  ): Request {
    return new Request(`${ORIGIN}/api/chat/socket?${query}`, {
      headers: {
        Upgrade: "websocket",
        Origin: ORIGIN,
        "Sec-Fetch-Site": "same-origin",
        Cookie: this.cookie,
        ...headers,
      },
    });
  }

  async connect(level: "on" | "read" = "on", query?: string): Promise<Client> {
    const response = await worker.fetch(
      this.socketRequest(query),
      testEnv(level),
      ctx,
    );
    expect(response.status).toBe(101);
    const ws = response.webSocket;
    if (!ws) throw new Error("no socket");
    const client = new Client(ws);
    opened.push(client);
    return client;
  }

  /** Connects and says hello for `rooms`; returns the client and its welcome. */
  async join(rooms: string[], level: "on" | "read" = "on") {
    const client = await this.connect(level);
    client.send({ type: "hello", protocol: CHAT_PROTOCOL_VERSION, rooms });
    const welcome = await client.next("welcome");
    return { client, welcome };
  }
}

/**
 * Signs the person in. Unless `opened` is false they've opened Chat before
 * (migrations/0029), so their membership is kept from their first push.
 */
async function signIn(
  userId: string,
  at = new Date(),
  { opened = true }: { opened?: boolean } = {},
): Promise<Person> {
  const user = findTestUser(userId);
  if (!user) throw new Error(`no test user ${userId}`);
  await upsertUser(env.DB, user.identity, at);
  if (opened)
    await env.DB.prepare(
      "UPDATE users SET chat_opened_at = ?2 WHERE id = ?1 AND chat_opened_at IS NULL",
    )
      .bind(userId, at.toISOString())
      .run();
  const setCookie = await startSession(env.DB, userId, at);
  return new Person(userId, setCookie.split(";")[0] ?? "");
}

type Frame<T extends ChatServerFrame["type"]> = Extract<
  ChatServerFrame,
  { type: T }
>;

/** A socket that checks every frame against the protocol and queues it. */
class Client {
  readonly frames: ChatServerFrame[] = [];
  readonly closes: number[] = [];
  /** Keepalives answered. */
  pongs = 0;
  #taken = new Set<number>();
  #waiters: (() => void)[] = [];
  #req = 0;

  constructor(readonly ws: WebSocket) {
    ws.accept();
    ws.addEventListener("message", (event) => {
      if (event.data === "pong") {
        this.pongs++;
        return;
      }
      // Protocol conformance: every server frame parses.
      const frame = ChatServerFrameSchema.parse(JSON.parse(String(event.data)));
      this.frames.push(frame);
      for (const wake of this.#waiters.splice(0)) wake();
    });
    ws.addEventListener("close", (event) => {
      this.closes.push(event.code);
      for (const wake of this.#waiters.splice(0)) wake();
    });
  }

  send(frame: ChatClientFrame | Record<string, unknown> | string) {
    this.ws.send(typeof frame === "string" ? frame : JSON.stringify(frame));
  }

  req(): string {
    return `r${++this.#req}`;
  }

  /** The next unread frame of a type (and matching `when`), waiting up to 5 s. */
  async next<T extends ChatServerFrame["type"]>(
    type: T,
    when: (f: Frame<T>) => boolean = () => true,
  ): Promise<Frame<T>> {
    const deadline = Date.now() + 5_000;
    for (;;) {
      const i = this.frames.findIndex(
        (f, n) => !this.#taken.has(n) && f.type === type && when(f as Frame<T>),
      );
      if (i >= 0) {
        this.#taken.add(i);
        return this.frames[i] as Frame<T>;
      }
      if (Date.now() > deadline)
        throw new Error(
          `no ${type} frame; got ${JSON.stringify(this.frames.map((f) => f.type))}`,
        );
      await new Promise<void>((resolve) => {
        this.#waiters.push(resolve);
        setTimeout(resolve, 100);
      });
    }
  }

  /** Says the room's on screen (null: none is), and waits until it's kept. */
  async looks(room: string | null) {
    this.send({ type: "looking", room });
    await this.flush();
  }

  /** Waits for the next close. */
  async closed(): Promise<number> {
    const deadline = Date.now() + 5_000;
    while (this.closes.length === 0) {
      if (Date.now() > deadline) throw new Error("not closed");
      await new Promise((r) => setTimeout(r, 50));
    }
    return this.closes[0] ?? 0;
  }

  /** Frames of a type that arrived and weren't taken yet. */
  pending(type: ChatServerFrame["type"]): ChatServerFrame[] {
    return this.frames.filter((f, n) => !this.#taken.has(n) && f.type === type);
  }

  /** A round trip: every frame sent to this socket before it has arrived. */
  async flush(room = courseRoom): Promise<void> {
    const req = this.req();
    this.send({
      type: "history",
      req,
      room,
      before: null,
      limit: 1,
    });
    await this.next("page", (f) => f.req === req);
  }

  async sendText(room: string, text: string, replyTo: string | null = null) {
    const req = this.req();
    this.send({ type: "send", req, room, text, replyTo });
    return this.next("ack", (f) => f.req === req);
  }

  async editText(room: string, id: string, text: string) {
    const req = this.req();
    this.send({ type: "edit", req, room, id, text });
    return this.next("ack", (f) => f.req === req);
  }

  async history(
    room: string,
    options: {
      before?: string | null;
      limit?: number;
    } = {},
  ) {
    const req = this.req();
    this.send({
      type: "history",
      req,
      room,
      before: options.before ?? null,
      limit: options.limit ?? 50,
    });
    return this.next("page", (f) => f.req === req);
  }

  async error(req: string) {
    return this.next("error", (f) => f.req === req);
  }

  close() {
    try {
      this.ws.close(1000, "done");
    } catch {
      // Already closed.
    }
  }
}

/** tstudent in 0101 (Brandt), tclassmate in 0201 (Moss), both following along. */
async function twoPeople() {
  const student = await signIn("tstudent");
  const classmate = await signIn("tclassmate");
  await student.push([
    aPlan({
      id: "plan_student_1",
      courses: [aPlanCourse({ courseCode: COURSE, sectionCode: "0101" })],
    }),
  ]);
  await classmate.push([
    aPlan({
      id: "plan_classmate_1",
      courses: [aPlanCourse({ courseCode: COURSE, sectionCode: "0201" })],
    }),
  ]);
  return { student, classmate };
}

const stub = () =>
  env.COURSE_CHAT.get(
    env.COURSE_CHAT.idFromName(courseRoom),
  ) as DurableObjectStub<CourseChat>;

/** Tables in the course object's SQLite. */
const objectTables = () =>
  runInDurableObject(stub(), (_instance, state) =>
    Number(
      state.storage.sql
        .exec("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table'")
        .one().n,
    ),
  );

/** Wipes the course object between tests: messages, meta and alarm. */
async function resetObject() {
  await runInDurableObject(stub(), async (_instance, state) => {
    await state.storage.deleteAlarm();
    await state.storage.deleteAll();
  });
  await evictDurableObject(stub(), { webSockets: "close" }).catch(() => {});
}

beforeEach(resetObject);

/**
 * Holds the course object's D1 reads of who's writing (each write's gate)
 * until they're let go, one by one, in any order: what a slow answer does.
 */
async function holdGates() {
  const held: (() => void)[] = [];
  let holding = true;
  await runInDurableObject(stub(), (instance) => {
    const object = instance as unknown as { env: Env };
    const db = env.DB;
    object.env = new Proxy(object.env, {
      get: (target, key) =>
        key !== "DB"
          ? Reflect.get(target, key)
          : {
              batch: (s: D1PreparedStatement[]) => db.batch(s),
              prepare: (sql: string) => {
                const statement = db.prepare(sql);
                if (!holding || !/chat_blocked_until/.test(sql))
                  return statement;
                return {
                  bind: (...values: unknown[]) => ({
                    all: async () => {
                      const answer = statement.bind(...values).all();
                      await new Promise<void>((go) => held.push(go));
                      return answer;
                    },
                  }),
                };
              },
            },
    });
  });
  return {
    /** Waits until `n` reads are held. */
    waiting: (n: number) =>
      vi.waitFor(() => expect(held.length).toBeGreaterThanOrEqual(n)),
    /** Lets the i-th held read answer. */
    release: (i: number) =>
      runInDurableObject(stub(), async () => {
        held[i]?.();
        await new Promise((r) => setTimeout(r, 20));
      }),
    releaseAll: () =>
      runInDurableObject(stub(), () => {
        holding = false;
        for (const go of held) go();
      }),
  };
}

// ---------- the socket route ----------

describe("GET /api/chat/socket", () => {
  it("opens for a signed-in person on our origin", async () => {
    const student = await signIn("tstudent");
    const client = await student.connect();
    client.send({
      type: "hello",
      protocol: CHAT_PROTOCOL_VERSION,
      rooms: [courseRoom],
    });
    const welcome = await client.next("welcome");
    expect(welcome.you).toEqual({
      directoryId: "tstudent",
      name: "Test Student",
    });
    expect(welcome.protocol).toBe(CHAT_PROTOCOL_VERSION);
  });

  it("refuses when Chat is off, signed out, cross-site, or not a WebSocket", async () => {
    const student = await signIn("tstudent");
    const status = async (request: Request, level: "on" | "off" = "on") =>
      (await worker.fetch(request, testEnv(level), ctx)).status;
    expect(await status(student.socketRequest(), "off")).toBe(503);
    expect(
      await status(
        new Request(`${ORIGIN}/api/chat/socket?term=${TERM}&course=${COURSE}`, {
          headers: { Upgrade: "websocket", Origin: ORIGIN },
        }),
      ),
    ).toBe(401);
    expect(
      await status(
        student.socketRequest(undefined, { Origin: "https://evil.example" }),
      ),
    ).toBe(403);
    expect(
      await status(
        student.socketRequest(undefined, { "Sec-Fetch-Site": "cross-site" }),
      ),
    ).toBe(403);
    expect(
      await status(
        new Request(`${ORIGIN}/api/chat/socket?term=${TERM}&course=${COURSE}`, {
          headers: { Origin: ORIGIN, Cookie: student.cookie },
        }),
      ),
    ).toBe(426);
  });

  it("hangs up when it can't answer, so the app connects and asks again", async () => {
    const student = await signIn("tstudent");
    const { client } = await student.join([courseRoom]);
    const { client: other } = await student.join([courseRoom]);
    await runInDurableObject(stub(), (instance) => {
      const object = instance as unknown as { env: Env };
      const down = () => {
        throw new Error("D1 went away");
      };
      object.env = new Proxy(object.env, {
        get: (target, key) =>
          key === "DB"
            ? { prepare: down, batch: down }
            : Reflect.get(target, key),
      });
    });
    client.send({
      type: "send",
      req: "r1",
      room: courseRoom,
      text: "hello",
      replyTo: null,
    });
    expect(await client.closed()).toBe(CHAT_CLOSE.failed);
    // Only the socket that asked.
    expect(other.closes).toEqual([]);
  });

  it("checks the term and course", async () => {
    const student = await signIn("tstudent");
    const status = async (query: string) =>
      (await worker.fetch(student.socketRequest(query), testEnv(), ctx)).status;
    expect(await status("term=202701")).toBe(400);
    expect(await status(`term=${TERM}&course=cmsc351`)).toBe(400);
    expect(await status(`term=${TERM}&course=${COURSE}&extra=1`)).toBe(400);
    expect(await status(`term=202608&course=${COURSE}`)).toBe(404);
    expect(await status(`term=${TERM}&course=CMSC999`)).toBe(404);
  });

  it("limits sockets per person per hour", async () => {
    const student = await signIn("tstudent");
    await env.DB.prepare(
      "INSERT INTO counters (name, window_start, count) VALUES (?1, ?2, 600)",
    )
      .bind(
        "user:tstudent:chat/socket",
        new Date(Math.floor(Date.now() / 3_600_000) * 3_600_000).toISOString(),
      )
      .run();
    const response = await worker.fetch(
      student.socketRequest(),
      testEnv(),
      ctx,
    );
    expect(response.status).toBe(429);
  });
});

// ---------- hello and rooms ----------

describe("hello", () => {
  it("welcomes with the rooms you can read, their members and unread counts", async () => {
    const { student } = await twoPeople();
    const { welcome } = await student.join([
      courseRoom,
      brandtRoom,
      room0101,
      mossRoom,
      room0201,
      courseRoomId(TERM, "CMSC131"),
    ]);
    expect(welcome.rooms).toEqual([
      { room: courseRoom, members: 2, unread: 0, writable: true },
      { room: brandtRoom, members: 1, unread: 0, writable: true },
      { room: room0101, members: 1, unread: 0, writable: true },
    ]);
  });

  it("answers an old client, and nothing before a hello", async () => {
    const student = await signIn("tstudent");
    const client = await student.connect();
    client.send({ type: "typing", room: courseRoom });
    expect((await client.next("error")).code).toBe("bad-frame");
    client.send({
      type: "history",
      req: "early",
      room: courseRoom,
      before: null,
      limit: 5,
    });
    expect(await client.error("early")).toMatchObject({ code: "bad-frame" });
    client.send({ type: "hello", protocol: 0, rooms: [courseRoom] });
    expect((await client.next("error")).code).toBe("bad-frame");
    client.send("not json");
    expect((await client.next("error")).code).toBe("bad-frame");
    client.send({
      type: "send",
      req: "bad",
      room: courseRoom,
      text: "",
      replyTo: null,
    });
    expect(await client.error("bad")).toMatchObject({ code: "bad-frame" });
  });

  it("stores nothing for a course until its first message", async () => {
    const { student } = await twoPeople();
    const { client } = await student.join([courseRoom, room0101]);
    const page = await client.history(courseRoom);
    expect(page.messages).toEqual([]);
    expect(await objectTables()).toBe(0);
    expect(
      await env.DB.prepare("SELECT COUNT(*) AS n FROM chat_rooms").first("n"),
    ).toBe(0);
  });
});

// ---------- sending and moderation ----------

describe("sending", () => {
  it("acks as checking, then publishes to the room", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "anyone at office hours?");
    expect(ack.message).toMatchObject({
      room: courseRoom,
      text: "anyone at office hours?",
      author: { directoryId: "tstudent", name: "Test Student" },
      moderation: { state: "held", reason: "checking" },
      replyTo: null,
      replyPreview: null,
      reactions: {},
      editedAt: null,
    });
    const id = ack.message?.id ?? "";
    expect(await a.client.next("moderation", (f) => f.id === id)).toMatchObject(
      { moderation: { state: "visible" } },
    );
    const seen = await b.client.next("message", (f) => f.message.id === id);
    expect(seen.message.moderation).toEqual({ state: "visible" });
    expect(
      (await b.client.history(courseRoom)).messages.map((m) => m.id),
    ).toEqual([id]);
    expect(moderateSpy).toHaveBeenCalledWith(
      expect.anything(),
      {
        kind: "chat",
        text: "anyone at office hours?",
        context: { targetId: chatTargetId(TERM, COURSE, id), course: COURSE },
      },
      expect.anything(),
    );
    // The room's index row and the author's course, now that it has a message.
    expect(
      await env.DB.prepare(
        "SELECT room_id, kind, last_seq FROM chat_rooms",
      ).all(),
    ).toMatchObject({
      results: [{ room_id: courseRoom, kind: "course", last_seq: 1 }],
    });
    expect(
      await env.DB.prepare(
        "SELECT user_id, course_code FROM chat_author_courses",
      ).all(),
    ).toMatchObject({
      results: [{ user_id: "tstudent", course_code: COURSE }],
    });
    expect(await objectTables()).toBeGreaterThan(0);
  });

  it("keeps what isn't allowed from the room: only its author sees it, and an edit can fix it", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "you're pathetic [hold]");
    const id = ack.message?.id ?? "";
    expect(await a.client.next("moderation", (f) => f.id === id)).toMatchObject(
      { moderation: { state: "held", reason: "flagged" } },
    );
    await b.client.flush();
    expect(b.client.pending("message")).toEqual([]);
    expect((await b.client.history(courseRoom)).messages).toEqual([]);
    expect((await a.client.history(courseRoom)).messages).toMatchObject([
      { id, moderation: { state: "held", reason: "flagged" } },
    ]);
    expect(
      await env.DB.prepare("SELECT COUNT(*) AS n FROM chat_rooms").first("n"),
    ).toBe(0);
    // Nothing waits for the owner.
    expect(
      await env.DB.prepare("SELECT COUNT(*) AS n FROM moderation_queue").first(
        "n",
      ),
    ).toBe(0);

    // New words are screened again, and go out if they pass.
    const edited = await a.client.editText(courseRoom, id, "sorry, rough day");
    expect(edited.message?.moderation).toEqual({
      state: "held",
      reason: "checking",
    });
    expect(
      await a.client.next(
        "moderation",
        (f) => f.id === id && f.moderation.state === "visible",
      ),
    ).toBeTruthy();
    expect(
      (await b.client.next("message", (f) => f.message.id === id)).message.text,
    ).toBe("sorry, rough day");
  });

  it("tells only its author when a message touches on self-harm: it's posted, with the help line's cue", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const ack = await a.client.sendText(
      courseRoom,
      "honestly not doing great lately [self-harm]",
    );
    const id = ack.message?.id ?? "";
    expect(await a.client.next("moderation", (f) => f.id === id)).toEqual({
      type: "moderation",
      room: courseRoom,
      id,
      moderation: { state: "visible" },
      help: true,
    });
    // The room gets the message as any other, and nothing about the cue.
    const seen = await b.client.next("message", (f) => f.message.id === id);
    expect(seen).not.toHaveProperty("help");
    expect(seen.message).not.toHaveProperty("help");
    await b.client.flush();
    expect(b.client.pending("moderation")).toEqual([]);
    // Nothing about it is kept: the history has the message, not the cue.
    expect((await a.client.history(courseRoom)).messages).toMatchObject([
      { id, moderation: { state: "visible" } },
    ]);
    expect(
      JSON.stringify((await a.client.history(courseRoom)).messages),
    ).not.toContain("help");

    // An ordinary message has no cue.
    const plain = await a.client.sendText(courseRoom, "see you in lecture");
    const ordinary = await a.client.next(
      "moderation",
      (f) => f.id === plain.message?.id,
    );
    expect(ordinary).not.toHaveProperty("help");
  });

  it("gives the help line's cue from a later read of a message that was already up", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    // Posted on the rules alone while the models were down.
    const text = "i don't see the point anymore [retry]";
    const ack = await a.client.sendText(courseRoom, text);
    const id = ack.message?.id ?? "";
    await a.client.next("moderation", (f) => f.id === id);
    await b.client.next("message", (f) => f.message.id === id);
    await moderationHandlers(env).chat?.(
      chatTargetId(TERM, COURSE, id),
      "publish",
      {
        ...decided([
          {
            code: "self-harm",
            source: "guard",
            action: "flag",
            category: "S11",
          },
        ]),
        text,
        retry: true,
      },
    );
    expect(
      await a.client.next("moderation", (f) => f.id === id && !!f.help),
    ).toMatchObject({ moderation: { state: "visible" }, help: true });
    await b.client.flush();
    expect(b.client.pending("moderation")).toEqual([]);
    expect(b.client.pending("message")).toEqual([]);
  });

  it("takes down a message a later read finds isn't allowed", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    // Posted on the rules alone while the models were down.
    const ack = await a.client.sendText(
      courseRoom,
      "is the exam curved [retry]",
    );
    const id = ack.message?.id ?? "";
    await b.client.next("message", (f) => f.message.id === id);
    // The cron's re-read finds a problem and calls Chat's handler.
    await moderationHandlers(env).chat?.(
      chatTargetId(TERM, COURSE, id),
      "remove",
      {
        ...decided([
          { code: "violence", source: "guard", action: "hold", category: "S1" },
        ]),
        text: "is the exam curved [retry]",
        retry: true,
      },
    );
    expect(
      await a.client.next(
        "moderation",
        (f) => f.id === id && f.moderation.state === "held",
      ),
    ).toMatchObject({ moderation: { state: "held", reason: "flagged" } });
    expect(await b.client.next("moderation", (f) => f.id === id)).toMatchObject(
      { moderation: { state: "removed" } },
    );
  });

  it("lets one course's rooms share a message, and keeps it out of a third course, without a model or the owner", async () => {
    const { student } = await twoPeople();
    const a = await student.join([courseRoom, brandtRoom, room0101]);
    const spam = "Join my discord for free exam answers discord.gg/abc123";
    // The course room, the professor room and your section room: one course.
    for (const room of [courseRoom, brandtRoom, room0101]) {
      const ack = await a.client.sendText(room, spam);
      expect(
        await a.client.next("moderation", (f) => f.id === ack.message?.id),
      ).toMatchObject({ moderation: { state: "visible" } });
    }
    expect(moderateSpy).toHaveBeenCalledTimes(3);

    // The same person posted it in two other courses' chats just now.
    const earlier = new Date(Date.now() - 60_000).toISOString();
    for (const other of ["CMSC131", "MATH140"])
      await env.DB.prepare(
        "INSERT INTO chat_send_hashes (user_id, course_code, text_hash, created_at) VALUES ('tstudent', ?1, ?2, ?3)",
      )
        .bind(other, textFingerprint(`${spam} ${other}`), earlier)
        .run();
    // Near-same counts: a course code tacked on doesn't make it new.
    const ack = await a.client.sendText(room0101, `${spam} CMSC351`);
    const id = ack.message?.id ?? "";
    expect(ack.message?.moderation).toEqual({
      state: "held",
      reason: "checking",
    });
    // Its author is told which rule, in one line.
    expect(await a.client.next("moderation", (f) => f.id === id)).toMatchObject(
      { moderation: { state: "held", reason: "repeat" } },
    );
    expect(moderateSpy).toHaveBeenCalledTimes(3);

    const ref = chatTargetId(TERM, COURSE, id);
    expect(
      await env.DB.prepare("SELECT COUNT(*) AS n FROM moderation_queue").first(
        "n",
      ),
    ).toBe(0);
    const decision = await env.DB.prepare(
      "SELECT stage, verdict, labels FROM moderation_decisions WHERE ref = ?1",
    )
      .bind(ref)
      .first<{ stage: string; verdict: string; labels: string }>();
    expect(decision).toMatchObject({ stage: "rules", verdict: "reject" });
    expect(JSON.parse(decision?.labels ?? "[]")).toEqual([
      {
        code: "spam",
        source: "cross-room",
        action: "hold",
        crossRoom: "repeat",
      },
    ]);
    // The log keeps the course and a fingerprint, never the words.
    const logged = await env.DB.prepare(
      "SELECT user_id, course_code, text_hash FROM chat_send_hashes ORDER BY created_at",
    ).all<{ user_id: string; course_code: string; text_hash: string }>();
    expect(logged.results.map((r) => r.course_code)).toEqual([
      "CMSC131",
      "MATH140",
      COURSE,
      COURSE,
      COURSE,
      COURSE,
    ]);
    expect(JSON.stringify(logged.results)).not.toContain("discord");
  });

  it("lets the guard fail open to the usual screening", async () => {
    vi.spyOn(chatScreening, "checkCrossRoom").mockRejectedValue(
      new Error("D1 is down"),
    );
    const { student } = await twoPeople();
    const a = await student.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "anyone at office hours?");
    expect(
      await a.client.next("moderation", (f) => f.id === ack.message?.id),
    ).toMatchObject({ moderation: { state: "visible" } });
    expect(moderateSpy).toHaveBeenCalledTimes(1);
  });

  it("treats a removal by the rules like any other: its author keeps it, with the line", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "slur here [remove]");
    const id = ack.message?.id ?? "";
    expect(await a.client.next("moderation", (f) => f.id === id)).toMatchObject(
      { moderation: { state: "held", reason: "flagged" } },
    );
    await b.client.flush();
    expect(b.client.pending("message")).toEqual([]);
    expect(
      (await a.client.history(courseRoom)).messages.map((m) => m.id),
    ).toEqual([id]);
  });

  it("runs the real moderation service: a rule keeps a slur out without a model", async () => {
    moderateSpy.mockRestore();
    const { student } = await twoPeople();
    const a = await student.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, `you ${SLURS[0]}`);
    const id = ack.message?.id ?? "";
    expect(await a.client.next("moderation", (f) => f.id === id)).toMatchObject(
      { moderation: { state: "held", reason: "flagged" } },
    );
    const logged = await env.DB.prepare(
      "SELECT surface, ref, verdict FROM moderation_decisions",
    ).all();
    expect(logged.results).toEqual([
      {
        surface: "chat",
        ref: chatTargetId(TERM, COURSE, id),
        verdict: "reject",
      },
    ]);
  });

  it("posts on the rules alone while the models are down: the room never waits", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const ack = await a.client.sendText(
      courseRoom,
      "is the exam curved [retry]",
    );
    const id = ack.message?.id ?? "";
    expect(await a.client.next("moderation", (f) => f.id === id)).toMatchObject(
      { moderation: { state: "visible" } },
    );
    await b.client.next("message", (f) => f.message.id === id);
    // The cron's re-read passes: Chat's handler changes nothing.
    await moderationHandlers(env).chat?.(
      chatTargetId(TERM, COURSE, id),
      "publish",
      { ...decided(), text: "is the exam curved [retry]", retry: true },
    );
    await a.client.flush();
    expect(a.client.pending("moderation")).toEqual([]);
  });

  it("screens again from the alarm when moderation fails", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "hello there [throw]");
    const id = ack.message?.id ?? "";
    await a.client.flush();
    expect(a.client.pending("moderation")).toEqual([]);
    // The recheck comes due; this time the check answers.
    await runInDurableObject(stub(), (_i, state) => {
      state.storage.sql.exec("UPDATE messages SET check_after = 1");
    });
    moderateSpy.mockImplementation(async () => clean("publish"));
    const latest = vi
      .spyOn(chatScreening, "latestDecision")
      .mockResolvedValue(null);
    expect(await runDurableObjectAlarm(stub())).toBe(true);
    expect(latest).toHaveBeenCalled();
    await b.client.next("message", (f) => f.message.id === id);
    // And the retention alarm is back for later.
    expect(
      await runInDurableObject(stub(), (_i, state) => state.storage.getAlarm()),
    ).toBeGreaterThan(Date.now());
  });

  it("takes moderation's decision about the same text instead of screening twice", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const ack = await a.client.sendText(
      courseRoom,
      "evicted mid-check [throw]",
    );
    const id = ack.message?.id ?? "";
    await runInDurableObject(stub(), (_i, state) => {
      state.storage.sql.exec("UPDATE messages SET check_after = 1");
    });
    vi.spyOn(chatScreening, "latestDecision").mockResolvedValue({
      decision: "publish",
      reasons: [],
      decidedAt: new Date().toISOString(),
    });
    moderateSpy.mockClear();
    await runDurableObjectAlarm(stub());
    expect(moderateSpy).not.toHaveBeenCalled();
    await b.client.next("message", (f) => f.message.id === id);
  });

  it("gives the help line's cue from moderation's decision when the alarm takes it", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "can't do this [throw]");
    const id = ack.message?.id ?? "";
    await runInDurableObject(stub(), (_i, state) => {
      state.storage.sql.exec("UPDATE messages SET check_after = 1");
    });
    vi.spyOn(chatScreening, "latestDecision").mockResolvedValue({
      decision: "publish",
      reasons: [
        { code: "self-harm", source: "guard", action: "flag", category: "S11" },
      ],
      decidedAt: new Date().toISOString(),
    });
    await runDurableObjectAlarm(stub());
    expect(await a.client.next("moderation", (f) => f.id === id)).toMatchObject(
      { moderation: { state: "visible" }, help: true },
    );
    const seen = await b.client.next("message", (f) => f.message.id === id);
    expect(seen).not.toHaveProperty("help");
  });

  it("is idempotent per request id", async () => {
    const { student } = await twoPeople();
    const a = await student.join([courseRoom]);
    const frame = {
      type: "send",
      req: "same-req",
      room: courseRoom,
      text: "once",
      replyTo: null,
    } as const;
    a.client.send(frame);
    const first = await a.client.next("ack", (f) => f.req === "same-req");
    a.client.send(frame);
    const second = await a.client.next("ack", (f) => f.req === "same-req");
    expect(second.message?.id).toBe(first.message?.id);
    expect((await a.client.history(courseRoom)).messages).toHaveLength(1);
  });

  it("slows down past 10 messages in 30 seconds", async () => {
    const { student } = await twoPeople();
    const a = await student.join([courseRoom]);
    for (let i = 0; i < 10; i++)
      await a.client.sendText(courseRoom, `message ${i}`);
    const req = a.client.req();
    a.client.send({
      type: "send",
      req,
      room: courseRoom,
      text: "one more",
      replyTo: null,
    });
    const error = await a.client.error(req);
    expect(error.code).toBe("slow-down");
    expect(error.retryAfter).toBeGreaterThanOrEqual(1);
    expect(error.retryAfter).toBeLessThanOrEqual(30);
  });

  it("holds back someone the owner blocked", async () => {
    const { student } = await twoPeople();
    await env.DB.prepare(
      "UPDATE users SET chat_blocked_until = ?1 WHERE id = 'tstudent'",
    )
      .bind(new Date(Date.now() + 3_600_000).toISOString())
      .run();
    const a = await student.join([courseRoom]);
    const req = a.client.req();
    a.client.send({
      type: "send",
      req,
      room: courseRoom,
      text: "hi",
      replyTo: null,
    });
    const error = await a.client.error(req);
    expect(error.code).toBe("slow-down");
    expect(error.retryAfter).toBeGreaterThan(3_500);
    // The frame says until when, for "You can't post in Chat until …".
    expect(Date.parse(error.until ?? "")).toBeGreaterThan(Date.now());
  });

  it("keeps professor and section rooms to their sections", async () => {
    const { student } = await twoPeople();
    const a = await student.join([courseRoom]);
    const req = a.client.req();
    a.client.send({
      type: "send",
      req,
      room: room0201,
      text: "hi",
      replyTo: null,
    });
    expect((await a.client.error(req)).code).toBe("not-a-member");
    const page = a.client.req();
    a.client.send({
      type: "history",
      req: page,
      room: mossRoom,
      before: null,
      limit: 5,
    });
    expect((await a.client.error(page)).code).toBe("not-a-member");
    // A section room of your own works, and its index row carries its section.
    const ack = await a.client.sendText(room0101, "0101 people: study group?");
    await a.client.next("moderation", (f) => f.id === ack.message?.id);
    expect(
      await env.DB.prepare(
        "SELECT kind, sections FROM chat_rooms WHERE room_id = ?1",
      )
        .bind(room0101)
        .first(),
    ).toEqual({ kind: "section", sections: '["0101"]' });
  });

  it("lets people read but not send while Chat is read-only", async () => {
    const { student } = await twoPeople();
    const { client, welcome } = await student.join([courseRoom], "read");
    expect(welcome.rooms[0]?.writable).toBe(false);
    const req = client.req();
    client.send({
      type: "send",
      req,
      room: courseRoom,
      text: "hi",
      replyTo: null,
    });
    expect((await client.error(req)).code).toBe("read-only");
  });
});

// ---------- edits, deletes, reactions, replies, typing, read markers ----------

describe("a conversation", () => {
  async function published(
    client: Client,
    room: string,
    text: string,
    replyTo: string | null = null,
  ) {
    const ack = await client.sendText(room, text, replyTo);
    const id = ack.message?.id ?? "";
    await client.next("moderation", (f) => f.id === id);
    return id;
  }

  it("screens an edit again, hiding it from classmates meanwhile", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const id = await published(a.client, courseRoom, "first try");
    await b.client.next("message", (f) => f.message.id === id);

    const req = a.client.req();
    a.client.send({
      type: "edit",
      req,
      room: courseRoom,
      id,
      text: "second try",
    });
    const ack = await a.client.next("ack", (f) => f.req === req);
    expect(ack.message).toMatchObject({
      text: "second try",
      moderation: { state: "held", reason: "checking" },
    });
    expect(ack.message?.editedAt).not.toBeNull();
    expect(await b.client.next("moderation", (f) => f.id === id)).toMatchObject(
      {
        moderation: { state: "removed" },
      },
    );
    const again = await b.client.next("message", (f) => f.message.id === id);
    expect(again.message.text).toBe("second try");

    const theirs = b.client.req();
    b.client.send({
      type: "edit",
      req: theirs,
      room: courseRoom,
      id,
      text: "mine now",
    });
    expect((await b.client.error(theirs)).code).toBe("not-yours");
  });

  it("leaves a tombstone when the message went up while its delete was on its way", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    let answer = (_: ModerationResult) => {};
    moderateSpy.mockImplementationOnce(
      () =>
        new Promise<ModerationResult>((r) => {
          answer = r;
        }),
    );
    const id =
      (await a.client.sendText(courseRoom, "regret")).message?.id ?? "";
    const gates = await holdGates();
    const req = a.client.req();
    a.client.send({ type: "delete", req, room: courseRoom, id });
    await gates.waiting(1);
    // The check passes while the delete waits on D1: classmates have it.
    await runInDurableObject(stub(), () => answer(clean("publish")));
    await b.client.next("message", (f) => f.message.id === id);
    await gates.releaseAll();
    await a.client.next("ack", (f) => f.req === req);
    expect(
      (await b.client.next("message", (f) => f.message.id === id)).message,
    ).toMatchObject({ deleted: true, text: "" });
  });

  it("never sends classmates the words of a message deleted as it was being posted", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    // It isn't checked in time: moderation posts it later.
    const id =
      (await a.client.sendText(courseRoom, "wrong room [throw]")).message?.id ??
      "";
    await a.client.flush();
    // Names are read again: the object woke with none.
    await evictDurableObject(stub());
    const gates = await holdGates();
    const posting = stub().applyDecision({
      termId: TERM,
      courseCode: COURSE,
      messageId: id,
      decision: "publish",
    });
    await gates.waiting(1);
    const req = a.client.req();
    a.client.send({ type: "delete", req, room: courseRoom, id });
    await gates.waiting(2);
    await gates.release(1);
    await a.client.next("ack", (f) => f.req === req);
    await gates.releaseAll();
    await posting;
    await b.client.flush();
    const got = b.client.frames.flatMap((f) =>
      f.type === "message" && f.message.id === id ? [f.message.text] : [],
    );
    expect(got).toEqual([""]);
  });

  it("never brings back a deleted message with an edit made just before", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const phone = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const id = await published(a.client, courseRoom, "regret");
    const gates = await holdGates();
    const editing = a.client.req();
    a.client.send({
      type: "edit",
      req: editing,
      room: courseRoom,
      id,
      text: "reworded",
    });
    await gates.waiting(1);
    const deleting = phone.client.req();
    phone.client.send({ type: "delete", req: deleting, room: courseRoom, id });
    await new Promise((r) => setTimeout(r, 50));
    // The delete's read answers first, the edit's after.
    await gates.release(1);
    await gates.releaseAll();
    await phone.client.next("ack", (f) => f.req === deleting);
    await a.client.flush();
    for (const { client } of [a, b])
      expect(
        (await client.history(courseRoom)).messages.map((m) => m.text),
      ).not.toContain("reworded");
  });

  it("keeps one person's messages and reactions in the order they were made", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const id = await published(a.client, courseRoom, "hello");
    const gates = await holdGates();
    const reqs: string[] = [];
    const send = (frame: Record<string, unknown>) => {
      const req = a.client.req();
      reqs.push(req);
      a.client.send({ ...frame, req, room: courseRoom });
    };
    send({ type: "send", text: "one", replyTo: null });
    send({ type: "send", text: "two", replyTo: null });
    send({ type: "react", id, reaction: "👍", on: true });
    send({ type: "react", id, reaction: "👍", on: false });
    await gates.waiting(1);
    await new Promise((r) => setTimeout(r, 100));
    // The later ones' reads answer first.
    for (const i of [3, 2, 1, 0]) await gates.release(i);
    await gates.releaseAll();
    for (const req of reqs) await a.client.next("ack", (f) => f.req === req);
    const { messages } = await a.client.history(courseRoom);
    expect(messages.map((m) => m.text)).toEqual(["hello", "one", "two"]);
    expect(messages[0]?.reactions).toEqual({});
    const times = messages.map((m) => m.createdAt);
    expect(times).toEqual([...times].sort());
    await b.client.flush();
  });

  it("keeps down what the owner removed, whatever a check still running says", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    let answer = (_: ModerationResult) => {};
    moderateSpy.mockImplementationOnce(
      () =>
        new Promise<ModerationResult>((r) => {
          answer = r;
        }),
    );
    const id = (await a.client.sendText(courseRoom, "awful")).message?.id ?? "";
    await moderationHandlers(env).chat?.(
      chatTargetId(TERM, COURSE, id),
      "remove",
      decided([
        {
          code: "admin",
          source: "admin",
          action: "remove",
          adminReason: "hate",
        },
      ]),
    );
    await a.client.next("moderation", (f) => f.moderation.state === "removed");
    await runInDurableObject(stub(), () => answer(clean("publish")));
    await a.client.flush();
    expect((await b.client.history(courseRoom)).messages).toEqual([]);
  });

  it("fans a room's messages out to every list socket that names it, with counts at hello", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom, brandtRoom, room0101]);
    // The classmate's list listens to their rooms without opening any.
    const b = await classmate.join([courseRoom, mossRoom, room0201]);
    const other = await classmate.join([courseRoom, mossRoom, room0201]);
    const id = await published(a.client, courseRoom, "exam moved to Friday");
    for (const socket of [b.client, other.client])
      expect(
        (await socket.next("message", (f) => f.message.id === id)).message,
      ).toMatchObject({ room: courseRoom, text: "exam moved to Friday" });
    // A section room they don't read never reaches them.
    const mine = await published(a.client, room0101, "0101 only");
    await b.client.flush();
    expect(
      b.client
        .pending("message")
        .some((f) => f.type === "message" && f.message.id === mine),
    ).toBe(false);
    // A list that opens later starts from each room's unread count.
    const later = await classmate.join([courseRoom, room0201]);
    expect(later.welcome.rooms.find((r) => r.room === courseRoom)?.unread).toBe(
      1,
    );
  });

  it("leaves a tombstone for everyone when its author deletes a message", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const id = await published(a.client, courseRoom, "oops");
    await b.client.next("message", (f) => f.message.id === id);
    const react = b.client.req();
    b.client.send({
      type: "react",
      req: react,
      room: courseRoom,
      id,
      reaction: "👀",
      on: true,
    });
    await b.client.next("ack", (f) => f.req === react);
    const req = a.client.req();
    a.client.send({ type: "delete", req, room: courseRoom, id });
    // The text and reactions go; the record that something was there stays.
    const tombstone = {
      id,
      text: "",
      deleted: true,
      reactions: {},
      author: { directoryId: "tstudent", name: "Test Student" },
    };
    expect(
      (await a.client.next("ack", (f) => f.req === req)).message,
    ).toMatchObject(tombstone);
    expect(
      (
        await b.client.next(
          "message",
          (f) => f.message.id === id && f.message.deleted,
        )
      ).message,
    ).toMatchObject(tombstone);
    expect((await b.client.history(courseRoom)).messages).toMatchObject([
      tombstone,
    ]);
    // It can't be edited, reacted to or deleted again.
    const again = a.client.req();
    a.client.send({ type: "delete", req: again, room: courseRoom, id });
    expect((await a.client.error(again)).code).toBe("not-found");
    const edit = a.client.req();
    a.client.send({
      type: "edit",
      req: edit,
      room: courseRoom,
      id,
      text: "back",
    });
    expect((await a.client.error(edit)).code).toBe("not-found");
    // The list's second line says so too.
    const latest = await classmate.api("chat/latest", {
      termId: TERM,
      courseCode: COURSE,
      rooms: [courseRoom],
    });
    expect(await latest.json()).toMatchObject({
      latest: [{ room: courseRoom, text: "", deleted: true }],
    });
  });

  it("lets someone the owner blocked delete their own message", async () => {
    const { student } = await twoPeople();
    const a = await student.join([courseRoom]);
    const id = await published(a.client, courseRoom, "my number is…");
    await env.DB.prepare(
      "UPDATE users SET chat_blocked_until = ?1 WHERE id = 'tstudent'",
    )
      .bind(new Date(Date.now() + 7 * DAY).toISOString())
      .run();
    const edit = a.client.req();
    a.client.send({
      type: "edit",
      req: edit,
      room: courseRoom,
      id,
      text: "hi",
    });
    expect((await a.client.error(edit)).code).toBe("slow-down");
    const req = a.client.req();
    a.client.send({ type: "delete", req, room: courseRoom, id });
    expect(
      (await a.client.next("ack", (f) => f.req === req)).message,
    ).toMatchObject({ id, deleted: true, text: "" });
  });

  it("lets you delete your own message in a read-only room, and change nothing else", async () => {
    const { student, classmate } = await twoPeople();
    const before = await student.join([courseRoom]);
    const id = await published(before.client, courseRoom, "oops");
    const other = await published(before.client, courseRoom, "my number is…");
    const b = await classmate.join([courseRoom]);
    const theirs = await published(b.client, courseRoom, "see you all");

    // Chat is read-only for everyone.
    const a = await student.join([courseRoom], "read");
    const edit = a.client.req();
    a.client.send({
      type: "edit",
      req: edit,
      room: courseRoom,
      id,
      text: "never mind",
    });
    expect((await a.client.error(edit)).code).toBe("read-only");
    const req = a.client.req();
    a.client.send({ type: "delete", req, room: courseRoom, id });
    expect(
      (await a.client.next("ack", (f) => f.req === req)).message,
    ).toMatchObject({ id, deleted: true, text: "" });
    await b.client.next(
      "message",
      (f) => f.message.id === id && f.message.deleted,
    );
    const notMine = a.client.req();
    a.client.send({
      type: "delete",
      req: notMine,
      room: courseRoom,
      id: theirs,
    });
    expect((await a.client.error(notMine)).code).toBe("not-yours");

    // The term is over.
    await runInDurableObject(stub(), (_i, state) => {
      state.storage.sql.exec(
        "UPDATE meta SET value = ?1 WHERE key = 'read_only_at'",
        String(Date.now() - 1),
      );
    });
    await runDurableObjectAlarm(stub());
    const after = await student.join([courseRoom]);
    expect(after.welcome.rooms[0]?.writable).toBe(false);
    const late = after.client.req();
    after.client.send({
      type: "delete",
      req: late,
      room: courseRoom,
      id: other,
    });
    expect(
      (await after.client.next("ack", (f) => f.req === late)).message,
    ).toMatchObject({ id: other, deleted: true });
  });

  it("deletes a message only its author saw entirely, with no tombstone", async () => {
    const { student } = await twoPeople();
    const a = await student.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "here you go [hold]");
    const id = ack.message?.id ?? "";
    await a.client.next("moderation", (f) => f.id === id);
    const req = a.client.req();
    a.client.send({ type: "delete", req, room: courseRoom, id });
    expect(
      (await a.client.next("ack", (f) => f.req === req)).message,
    ).toBeNull();
    expect((await a.client.history(courseRoom)).messages).toEqual([]);
  });

  it("reacts and takes a reaction back", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const id = await published(a.client, courseRoom, "exam moved to Friday");
    const req = b.client.req();
    b.client.send({
      type: "react",
      req,
      room: courseRoom,
      id,
      reaction: "✅",
      on: true,
    });
    expect(
      (await b.client.next("ack", (f) => f.req === req)).message?.reactions,
    ).toEqual({
      "✅": ["tclassmate"],
    });
    expect(await a.client.next("reactions")).toEqual({
      type: "reactions",
      room: courseRoom,
      id,
      reactions: { "✅": ["tclassmate"] },
    });
    b.client.send({
      type: "react",
      req: b.client.req(),
      room: courseRoom,
      id,
      reaction: "✅",
      on: false,
    });
    expect((await a.client.next("reactions")).reactions).toEqual({});
  });

  it("holds 12 distinct reactions, a skin tone counting as its base", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const id = await published(a.client, courseRoom, "pick one");
    const react = async (reaction: string) => {
      const req = b.client.req();
      b.client.send({
        type: "react",
        req,
        room: courseRoom,
        id,
        reaction,
        on: true,
      });
      return req;
    };
    for (const emoji of [
      "😀",
      "😃",
      "😄",
      "😁",
      "😆",
      "😅",
      "🤣",
      "😂",
      "🙂",
      "🙃",
      "😉",
      "👍",
    ]) {
      const req = await react(emoji);
      await b.client.next("ack", (f) => f.req === req);
    }
    // A thirteenth is refused, and nobody hears of it.
    expect((await b.client.error(await react("🎉"))).code).toBe("full");
    // Another skin tone of one already there still fits.
    const toned = await react("👍🏽");
    expect(
      Object.keys(
        (await b.client.next("ack", (f) => f.req === toned)).message
          ?.reactions ?? {},
      ),
    ).toHaveLength(13);
  });

  it("refuses a reaction that isn't one emoji", async () => {
    const { student } = await twoPeople();
    const a = await student.join([courseRoom]);
    const id = await published(a.client, courseRoom, "hi");
    for (const reaction of ["heart", "👍👍", "<b>hi</b>"]) {
      a.client.send({
        type: "react",
        req: a.client.req(),
        room: courseRoom,
        id,
        reaction,
        on: true,
      });
      expect((await a.client.next("error")).code).toBe("bad-frame");
    }
  });

  it("reads reactions saved as words, from before any emoji, as their emoji", async () => {
    const { student } = await twoPeople();
    const a = await student.join([courseRoom]);
    const id = await published(a.client, courseRoom, "old message");
    await runInDurableObject(stub(), (_instance, state) => {
      for (const [word, user] of [
        ["thumbs", "tstudent"],
        ["thumbs", "tclassmate"],
        ["laugh", "tstudent"],
      ])
        state.storage.sql.exec(
          "INSERT INTO reactions (message_id, reaction, user_id, at) VALUES (?, ?, ?, ?)",
          id,
          word,
          user,
          "2026-09-01T12:00:00.000Z",
        );
      // Someone who had both the word and its emoji keeps one.
      state.storage.sql.exec(
        "INSERT INTO reactions (message_id, reaction, user_id, at) VALUES (?, ?, ?, ?)",
        id,
        "👍",
        "tstudent",
        "2026-09-01T12:01:00.000Z",
      );
    });
    // Waking again, the object moves them over.
    await evictDurableObject(stub(), { webSockets: "close" }).catch(() => {});
    const words = await runInDurableObject(stub(), (_instance, state) =>
      state.storage.sql
        .exec("SELECT reaction, user_id FROM reactions ORDER BY rowid")
        .toArray(),
    );
    expect(words.map((r) => `${r.reaction} ${r.user_id}`).sort()).toEqual(
      ["👍 tclassmate", "👍 tstudent", "😂 tstudent"].sort(),
    );
  });

  it("puts replies in the room's stream, each quoting the message it answers", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const root = await published(
      a.client,
      courseRoom,
      "who's in the Tuesday lab?",
    );
    const reply = await published(b.client, courseRoom, "me", root);
    const seen = await a.client.next("message", (f) => f.message.id === reply);
    expect(seen.message).toMatchObject({
      replyTo: root,
      replyPreview: {
        id: root,
        authorName: "Test Student",
        text: "who's in the Tuesday lab?",
        deleted: false,
      },
    });
    // A reply to a reply answers that reply, not the first message.
    const nested = await published(a.client, courseRoom, "same", reply);
    const page = await a.client.history(courseRoom);
    expect(page.messages.map((m) => [m.id, m.replyTo])).toEqual([
      [root, null],
      [reply, root],
      [nested, reply],
    ]);
    expect(page.messages[2]?.replyPreview).toMatchObject({
      id: reply,
      authorName: seen.message.author.name,
      text: "me",
      deleted: false,
    });
    expect(page.messages[0]?.replyPreview).toBeNull();
  });

  it("never quotes what the room can't see: held, then deleted", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const root = await published(a.client, courseRoom, "see you at 3");
    const reply = await published(b.client, courseRoom, "where?", root);
    // Edited into something that isn't allowed: held, so its words go.
    await a.client.editText(courseRoom, root, "you're pathetic [hold]");
    await a.client.next(
      "moderation",
      (f) =>
        f.id === root &&
        f.moderation.state === "held" &&
        f.moderation.reason === "flagged",
    );
    for (const client of [a.client, b.client]) {
      const quote = (await client.history(courseRoom)).messages.find(
        (m) => m.id === reply,
      )?.replyPreview;
      expect(quote).toEqual({
        id: root,
        authorName: "",
        text: "",
        deleted: true,
      });
    }
    // Deleted by its author: a tombstone, which quotes as deleted too.
    const other = await published(a.client, courseRoom, "lab is in IRB");
    const answer = await published(b.client, courseRoom, "thanks", other);
    const req = a.client.req();
    a.client.send({ type: "delete", req, room: courseRoom, id: other });
    await a.client.next("ack", (f) => f.req === req);
    const page = await b.client.history(courseRoom);
    expect(page.messages.find((m) => m.id === answer)?.replyPreview).toEqual({
      id: other,
      authorName: "",
      text: "",
      deleted: true,
    });
  });

  it("refuses a reply to a message you can't see", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const held = await a.client.sendText(courseRoom, "you're pathetic [hold]");
    const id = held.message?.id ?? "";
    await a.client.next("moderation", (f) => f.id === id);
    const req = b.client.req();
    b.client.send({
      type: "send",
      req,
      room: courseRoom,
      text: "what?",
      replyTo: id,
    });
    expect((await b.client.error(req)).code).toBe("not-found");
  });

  it("pages history oldest first, before a message", async () => {
    const { student } = await twoPeople();
    const a = await student.join([courseRoom]);
    const ids: string[] = [];
    for (let i = 0; i < 5; i++)
      ids.push(await published(a.client, courseRoom, `m${i}`));
    const newest = await a.client.history(courseRoom, { limit: 2 });
    expect(newest.messages.map((m) => m.id)).toEqual(ids.slice(3));
    expect(newest.more).toBe(true);
    const older = await a.client.history(courseRoom, {
      limit: 10,
      before: ids[3],
    });
    expect(older.messages.map((m) => m.id)).toEqual(ids.slice(0, 3));
    expect(older.more).toBe(false);
  });

  it("shows typing to others, at most every couple of seconds", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    a.client.send({ type: "typing", room: courseRoom });
    a.client.send({ type: "typing", room: courseRoom });
    expect(await b.client.next("typing")).toEqual({
      type: "typing",
      room: courseRoom,
      who: { directoryId: "tstudent", name: "Test Student" },
    });
    await b.client.flush();
    expect(b.client.pending("typing")).toEqual([]);
    await a.client.flush();
    expect(a.client.pending("typing")).toEqual([]);
  });

  it("counts unread from read markers, in the socket and chat/unread", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const first = await published(a.client, courseRoom, "one");
    await published(a.client, courseRoom, "two");
    const unreadFor = async (p: typeof student): Promise<ChatUnreadResult> =>
      ChatUnreadResultSchema.parse(
        await (await p.api("chat/unread", { termId: TERM })).json(),
      );
    expect((await unreadFor(classmate)).rooms).toMatchObject([
      {
        room: courseRoom,
        courseCode: COURSE,
        lastSeq: 2,
        unread: 2,
        muted: false,
      },
    ]);
    const b = await classmate.join([courseRoom]);
    expect(b.welcome.rooms[0]?.unread).toBe(2);
    b.client.send({ type: "read", room: courseRoom, upTo: first });
    await b.client.flush();
    expect((await unreadFor(classmate)).rooms[0]?.unread).toBe(1);
    const again = await classmate.join([courseRoom]);
    expect(again.welcome.rooms[0]?.unread).toBe(1);
  });

  it("doesn't count a message its author deleted as unread", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const first = await published(a.client, courseRoom, "one");
    await published(a.client, courseRoom, "two");
    const req = a.client.req();
    a.client.send({ type: "delete", req, room: courseRoom, id: first });
    await a.client.next("ack", (f) => f.req === req);
    const b = await classmate.join([courseRoom]);
    expect(b.welcome.rooms[0]?.unread).toBe(1);
  });

  it("puts a stale chat/unread count right once the room's object says nothing is unread (review r20)", async () => {
    const { classmate } = await twoPeople();
    // A count D1 holds for a message this object never had (previews share
    // one D1 database, and each has its own objects).
    await env.DB.prepare(
      `INSERT INTO chat_rooms (term_id, course_code, room_id, kind, sections, last_seq, last_message_at)
       VALUES (?1, ?2, ?3, 'course', '[]', 1, '2027-01-26T15:00:00.000Z')`,
    )
      .bind(TERM, COURSE, courseRoom)
      .run();
    const unreadFor = async (p: typeof classmate) =>
      ChatUnreadResultSchema.parse(
        await (await p.api("chat/unread", { termId: TERM })).json(),
      ).rooms;
    expect((await unreadFor(classmate))[0]?.unread).toBe(1);
    const b = await classmate.join([courseRoom]);
    expect(b.welcome.rooms[0]?.unread).toBe(0);
    expect((await unreadFor(classmate))[0]?.unread).toBe(0);
  });

  it("says a message is new to the room only the first time it's posted", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "[hold] not like this");
    const id = ack.message?.id ?? "";
    await a.client.next("moderation", (f) => f.id === id);
    // Reworded, it passes: classmates never had the first one.
    await a.client.editText(courseRoom, id, "like this");
    const first = await b.client.next("message", (f) => f.message.id === id);
    expect(first).toMatchObject({
      fresh: true,
      message: { text: "like this" },
    });
    expect(first.message.editedAt).not.toBeNull();
    // An edit of what they've seen isn't new.
    await a.client.editText(courseRoom, id, "or this");
    const next = await b.client.next("message", (f) => f.message.id === id);
    expect(next.message.text).toBe("or this");
    expect(next.fresh).toBeUndefined();

    // An object from before this was kept knows what it had shown.
    await runInDurableObject(stub(), (_i, state) => {
      state.storage.sql.exec("ALTER TABLE messages DROP COLUMN shown");
    });
    await evictDurableObject(stub());
    await a.client.editText(courseRoom, id, "or that");
    const last = await b.client.next("message", (f) => f.message.id === id);
    expect(last.message.text).toBe("or that");
    expect(last.fresh).toBeUndefined();
  });

  it("posts a reworded message after what was said meanwhile, so it's unread and can be read", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "[hold] not like this");
    const id = ack.message?.id ?? "";
    await a.client.next("moderation", (f) => f.id === id);
    const meanwhile = await published(b.client, courseRoom, "anyone here?");
    const read = async (upTo: string) => {
      b.client.send({ type: "read", room: courseRoom, upTo });
      await b.client.flush();
    };
    await read(meanwhile);
    await a.client.editText(courseRoom, id, "like this");
    const posted = await b.client.next("message", (f) => f.message.id === id);
    const unread = async () =>
      ChatUnreadResultSchema.parse(
        await (await classmate.api("chat/unread", { termId: TERM })).json(),
      ).rooms[0]?.unread ?? 0;
    await vi.waitFor(async () => expect(await unread()).toBe(1));
    for (const { client } of [a, b])
      expect(
        (await client.history(courseRoom)).messages.map((m) => m.text),
      ).toEqual(["anyone here?", "like this"]);
    // Its author's copy moved with it.
    const mine = await a.client.next(
      "message",
      (f) => f.message.id === id && f.message.text === "like this",
    );
    expect(mine.message.createdAt).toBe(posted.message.createdAt);
    await read(id);
    expect(await unread()).toBe(0);
  });

  it("stops counting a professor's old room once their section has someone else", async () => {
    const { student, classmate } = await twoPeople();
    const third = await signIn("tadmin");
    await third.push([
      aPlan({
        id: "plan_third_1",
        courses: [aPlanCourse({ courseCode: COURSE, sectionCode: "0102" })],
      }),
    ]);
    const a = await student.join([courseRoom, brandtRoom, room0101]);
    await published(a.client, brandtRoom, "Brandt's sections only");
    const unreadIn = async (p: typeof student) =>
      ChatUnreadResultSchema.parse(
        await (await p.api("chat/unread", { termId: TERM })).json(),
      ).rooms.map((r) => [r.room, r.unread]);
    expect(await unreadIn(third)).toEqual([[brandtRoom, 1]]);
    // Testudo gives 0102 to Lee Moss.
    await putCatalog(calendarEndingIn(60), "Lee Moss");
    await evictDurableObject(stub());
    // Anyone opening the course's chat is enough, whoever it is.
    await classmate.join([courseRoom]);
    expect(await unreadIn(third)).toEqual([]);
    // Whose room it still is keeps it, and one nobody teaches goes.
    expect(await unreadIn(student)).toEqual([[brandtRoom, 1]]);
    await putCatalog(calendarEndingIn(60), "Lee Moss", "Lee Moss");
    await evictDurableObject(stub());
    await classmate.join([courseRoom]);
    expect(await unreadIn(student)).toEqual([]);
  });

  it("survives the object hibernating between frames", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    await evictDurableObject(stub());
    const id = await published(a.client, courseRoom, "still here?");
    await b.client.next("message", (f) => f.message.id === id);
  });
});

// ---------- retention ----------

describe("retention", () => {
  it("turns rooms read-only 10 days after classes end", async () => {
    await putCatalog(calendarEndingIn(-11));
    const { student } = await twoPeople();
    const { client, welcome } = await student.join([courseRoom]);
    expect(welcome.rooms[0]?.writable).toBe(false);
    const req = client.req();
    client.send({
      type: "send",
      req,
      room: courseRoom,
      text: "hi",
      replyTo: null,
    });
    expect((await client.error(req)).code).toBe("read-only");
    expect(await objectTables()).toBe(0);
  });

  it("sets its alarm with the first message, then closes sockets when read-only", async () => {
    await putCatalog(calendarEndingIn(5));
    const { student } = await twoPeople();
    const a = await student.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "last week of class!");
    const alarm = () =>
      runInDurableObject(stub(), (_i, state) => state.storage.getAlarm());
    // First the message's recheck time, in case its screening dies midway.
    expect(await alarm()).toBeLessThanOrEqual(Date.now() + 2 * 60_000);
    await a.client.next("moderation", (f) => f.id === ack.message?.id);
    // Nothing left to recheck: the alarm moves to the read-only time.
    expect(await runDurableObjectAlarm(stub())).toBe(true);
    const readOnlyAt = await alarm();
    // Midnight after the 10th day past the last day of classes.
    expect(readOnlyAt).toBeGreaterThan(Date.now() + 15 * DAY);
    expect(readOnlyAt).toBeLessThan(Date.now() + 17 * DAY);

    await runInDurableObject(stub(), (_i, state) => {
      state.storage.sql.exec(
        "UPDATE meta SET value = ?1 WHERE key = 'read_only_at'",
        String(Date.now() - 1),
      );
    });
    await runDurableObjectAlarm(stub());
    expect(await a.client.closed()).toBe(CHAT_CLOSE.readOnly);
    const again = await student.join([courseRoom]);
    expect(again.welcome.rooms[0]?.writable).toBe(false);
    expect((await again.client.history(courseRoom)).messages).toHaveLength(1);
    // Next: deletion, 60 days on.
    const deleteAt = await runInDurableObject(stub(), (_i, state) =>
      state.storage.getAlarm(),
    );
    expect(deleteAt).toBeGreaterThan(Date.now() + 59 * DAY);
  });

  it("deletes the object's storage and the course's D1 rows 60 days after", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "see you all");
    await a.client.next("moderation", (f) => f.id === ack.message?.id);
    b.client.send({
      type: "read",
      room: courseRoom,
      upTo: ack.message?.id ?? "",
    });
    await b.client.flush();
    await classmate.api("chat/mute", {
      termId: TERM,
      courseCode: COURSE,
      roomId: courseRoom,
      muted: true,
    });
    const count = (table: string) =>
      env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<number>("n");
    expect(await count("chat_rooms")).toBe(1);
    expect(await count("chat_read_markers")).toBe(1);

    await runInDurableObject(stub(), (_i, state) => {
      state.storage.sql.exec(
        "UPDATE meta SET value = '1' WHERE key IN ('read_only_at', 'delete_at')",
      );
    });
    await runDurableObjectAlarm(stub());
    expect(await a.client.closed()).toBe(CHAT_CLOSE.deleted);
    expect(await objectTables()).toBe(0);
    for (const table of [
      "chat_rooms",
      "chat_read_markers",
      "chat_room_prefs",
      "chat_author_courses",
    ])
      expect(await count(table), table).toBe(0);
    // Membership describes people, not rooms: it stays.
    expect(await count("chat_members")).toBe(2);
  });
});

// ---------- account deletion (V2.md §4.7) ----------

describe("purgeAuthor", () => {
  async function published(
    client: Client,
    room: string,
    text: string,
    replyTo: string | null = null,
  ) {
    const ack = await client.sendText(room, text, replyTo);
    const id = ack.message?.id ?? "";
    await client.next("moderation", (f) => f.id === id);
    return id;
  }

  const inObject = (sql: string, ...params: string[]) =>
    runInDurableObject(stub(), (_i, state) =>
      state.storage.sql.exec(sql, ...params).toArray(),
    );

  it("records where someone wrote at the first send, even a message that's never shown", async () => {
    const { student } = await twoPeople();
    const a = await student.join([courseRoom]);
    await a.client.sendText(courseRoom, "here you go [hold]");
    expect(
      (
        await env.DB.prepare(
          "SELECT user_id, term_id, course_code FROM chat_author_courses",
        ).all()
      ).results,
    ).toEqual([{ user_id: "tstudent", term_id: TERM, course_code: COURSE }]);
  });

  it("removes everything the person left in the course, and tells the room", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const shown = await published(a.client, courseRoom, "exam moved to Friday");
    const held = (await a.client.sendText(courseRoom, "here you go [hold]"))
      .message?.id;
    // What moderation queued for the owner (the models are stood in for).
    await env.DB.prepare(
      `INSERT INTO moderation_queue (id, surface, ref, snapshot, status, created_at)
       VALUES ('q1', 'chat', ?1, '{}', 'open', ?2)`,
    )
      .bind(chatTargetId(TERM, COURSE, held ?? ""), new Date().toISOString())
      .run();
    const theirs = await published(b.client, courseRoom, "thanks, which room?");
    const reply = await published(
      b.client,
      courseRoom,
      "is it still at 2?",
      shown,
    );
    const react = a.client.req();
    a.client.send({
      type: "react",
      req: react,
      room: courseRoom,
      id: theirs,
      reaction: "✅",
      on: true,
    });
    await a.client.next("ack", (f) => f.req === react);
    b.client.send({
      type: "react",
      req: b.client.req(),
      room: courseRoom,
      id: shown,
      reaction: "👍",
      on: true,
    });
    await b.client.flush();

    expect(
      await stub().purgeAuthor({
        termId: TERM,
        courseCode: COURSE,
        userId: "tstudent",
      }),
    ).toEqual({ messages: 2 });
    // Their socket is closed; classmates see the shown message go.
    expect(await a.client.closed()).toBe(CHAT_CLOSE.signedOut);
    expect(await b.client.next("deleted", (f) => f.id === shown)).toEqual({
      type: "deleted",
      room: courseRoom,
      id: shown,
    });
    // The classmate's reply stays in the stream, its quote now unavailable.
    const page = await b.client.history(courseRoom);
    expect(
      page.messages.map((m) => [m.id, m.reactions, m.replyPreview?.deleted]),
    ).toEqual([
      [theirs, {}, undefined],
      [reply, {}, true],
    ]);
    for (const table of ["messages", "sends"])
      expect(
        await inObject(
          `SELECT * FROM ${table} WHERE author_id = ?`,
          "tstudent",
        ),
        table,
      ).toEqual([]);
    expect(
      await inObject(
        "SELECT * FROM reactions WHERE user_id = ?1 OR message_id = ?2",
        "tstudent",
        shown,
      ),
    ).toEqual([]);
    // A classmate's reply stays theirs.
    expect(await inObject("SELECT id FROM messages ORDER BY seq")).toEqual([
      { id: theirs },
      { id: reply },
    ]);
    // Moderation no longer waits on the held one.
    expect(
      await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM moderation_queue WHERE status IN ('retry', 'open')",
      ).first("n"),
    ).toBe(0);

    // Again: nothing left, nothing changes.
    expect(
      await stub().purgeAuthor({
        termId: TERM,
        courseCode: COURSE,
        userId: "tstudent",
      }),
    ).toEqual({ messages: 0 });
  });

  it("is a no-op on a course nobody wrote in", async () => {
    expect(
      await stub().purgeAuthor({
        termId: TERM,
        courseCode: COURSE,
        userId: "tstudent",
      }),
    ).toEqual({ messages: 0 });
    expect(await objectTables()).toBe(0);
  });
});

// ---------- chat_members from sync pushes ----------

describe("chat_members", () => {
  const members = async (userId: string) =>
    (
      await env.DB.prepare(
        "SELECT term_id, course_code, section_code FROM chat_members WHERE user_id = ?1 ORDER BY term_id, course_code",
      )
        .bind(userId)
        .all()
    ).results;

  it("follows the main schedule: the first tab, or the settings doc's choice", async () => {
    const student = await signIn("tstudent");
    const planA = aPlan({
      id: "plan_a_000001",
      order: 0,
      courses: [
        aPlanCourse({ courseCode: COURSE, sectionCode: "0101" }),
        aSavedCourse("MUSC130"),
      ],
    });
    const planB = aPlan({
      id: "plan_b_000001",
      name: "Schedule B",
      order: 1,
      courses: [aPlanCourse({ courseCode: COURSE, sectionCode: "0201" })],
    });
    const fall = aPlan({
      id: "plan_fall_001",
      termId: "202608",
      courses: [aPlanCourse({ courseCode: "ENGL101", sectionCode: "0303" })],
    });
    await student.push([planA, planB, fall]);
    expect(await members("tstudent")).toEqual(
      [
        { term_id: TERM, course_code: COURSE, section_code: "0101" },
        { term_id: TERM, course_code: "MUSC130", section_code: "" },
        { term_id: "202608", course_code: "ENGL101", section_code: "0303" },
      ].sort(
        (x, y) =>
          x.term_id.localeCompare(y.term_id) ||
          x.course_code.localeCompare(y.course_code),
      ),
    );

    // Making Schedule B main moves this term only.
    await student.push([], aSettingsDoc({ mainPlans: { [TERM]: planB.id } }));
    expect(await members("tstudent")).toEqual([
      { term_id: "202608", course_code: "ENGL101", section_code: "0303" },
      { term_id: TERM, course_code: COURSE, section_code: "0201" },
    ]);

    // Deleting the chosen plan falls back to the first tab.
    const deleted = await student.api("sync/push", {
      docs: [{ kind: "plan", id: planB.id, baseRev: 2, body: null }],
    });
    expect(
      ((await deleted.json()) as { results: { status: string }[] }).results[0]
        ?.status,
    ).toBe("ok");
    expect(await members("tstudent")).toEqual([
      { term_id: "202608", course_code: "ENGL101", section_code: "0303" },
      { term_id: TERM, course_code: COURSE, section_code: "0101" },
      { term_id: TERM, course_code: "MUSC130", section_code: "" },
    ]);
  });

  it("reads the main schedule from a build that still calls it chatPlans", async () => {
    const student = await signIn("tstudent");
    const planA = aPlan({
      id: "plan_a_000001",
      courses: [aPlanCourse({ courseCode: COURSE, sectionCode: "0101" })],
    });
    const planB = aPlan({
      id: "plan_b_000001",
      name: "Schedule B",
      order: 1,
      courses: [aPlanCourse({ courseCode: COURSE, sectionCode: "0201" })],
    });
    await student.push([planA, planB]);
    const { mainPlans: _, chatPlans: __, ...rest } = aSettingsDoc();
    const response = await student.api("sync/push", {
      docs: [
        {
          kind: "settings",
          id: "settings",
          baseRev: 0,
          body: { ...rest, chatPlans: { [TERM]: planB.id } },
        },
      ],
    });
    expect(response.status).toBe(200);
    expect(await members("tstudent")).toEqual([
      { term_id: TERM, course_code: COURSE, section_code: "0201" },
    ]);
    // Stored with both names, so that build and this one read it back.
    const stored = await env.DB.prepare(
      "SELECT body FROM sync_docs WHERE user_id = 'tstudent' AND kind = 'settings'",
    ).first<{ body: string }>();
    expect(
      await openedBodyFor(
        env,
        "tstudent",
        "settings",
        "settings",
        stored?.body ?? "",
      ),
    ).toMatchObject({
      mainPlans: { [TERM]: planB.id },
      chatPlans: { [TERM]: planB.id },
    });
  });

  it("leaves membership alone when nothing was saved", async () => {
    const student = await signIn("tstudent");
    const plan = aPlan({
      id: "plan_a_000001",
      courses: [aPlanCourse({ courseCode: COURSE, sectionCode: "0101" })],
    });
    await student.push([plan]);
    // A conflict (stale base rev) saves nothing.
    const changed = {
      ...plan,
      courses: [aPlanCourse({ courseCode: COURSE, sectionCode: "0201" })],
    };
    const result = await student.push([changed], undefined, [0]);
    expect(result.results[0]?.status).toBe("conflict");
    expect(await members("tstudent")).toEqual([
      { term_id: TERM, course_code: COURSE, section_code: "0101" },
    ]);
  });
});

// ---------- chat/* routes ----------

describe("reports", () => {
  const report = (
    who: Person,
    ref: string,
    reason = "spam",
    level: "on" | "off" = "on",
    note: string | null = null,
  ) => who.api("reports/create", { surface: "chat", ref, reason, note }, level);
  const withdraw = (who: Person, ref: string) =>
    who.api("reports/withdraw", { surface: "chat", ref });

  /** Someone else in CMSC351 (section 0102), reading the course's room. */
  async function reader(id: string) {
    const person = await signIn(id);
    await person.push([
      aPlan({
        id: `plan_${id}_1`,
        courses: [aPlanCourse({ courseCode: COURSE, sectionCode: "0102" })],
      }),
    ]);
    return person;
  }

  it("hides a reported message for its reporter at once, on every device, and queues nothing", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const bOther = await classmate.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "selling my old textbook");
    const id = ack.message?.id ?? "";
    await b.client.next("message", (f) => f.message.id === id);
    const ref = chatTargetId(TERM, COURSE, id);

    expect(await (await report(classmate, ref)).json()).toEqual({
      status: "reported",
    });
    // The reporter's other tab drops it; their pages leave it out.
    expect(
      await bOther.client.next("moderation", (f) => f.id === id),
    ).toMatchObject({ moderation: { state: "removed" } });
    expect((await b.client.history(courseRoom)).messages).toEqual([]);
    // Everyone else, its author included, still has it.
    expect(
      (await a.client.history(courseRoom)).messages[0]?.moderation,
    ).toEqual({ state: "visible" });
    const other = await reader("e2ereader1");
    const c = await other.join([courseRoom]);
    expect(
      (await c.client.history(courseRoom)).messages.map((m) => m.id),
    ).toEqual([id]);
    // Its reactions and later versions don't reach the reporter either.
    a.client.send({
      type: "react",
      req: a.client.req(),
      room: courseRoom,
      id,
      reaction: "👍",
      on: true,
    });
    await c.client.next("reactions", (f) => f.id === id);
    await b.client.flush();
    expect(b.client.pending("reactions")).toEqual([]);

    // Asking again changes nothing; your own message isn't yours to report.
    expect(await (await report(classmate, ref)).json()).toEqual({
      status: "reported",
    });
    expect(await (await report(student, ref)).json()).toEqual({
      status: "own",
    });
    // Nobody reads it, so nothing waits: no queue, no note, no owner.
    expect(
      await env.DB.prepare("SELECT COUNT(*) AS n FROM moderation_queue").first(
        "n",
      ),
    ).toBe(0);
    expect(
      await env.DB.prepare("SELECT reason, note FROM reports").all(),
    ).toMatchObject({ results: [{ reason: "spam", note: null }] });
    // Account deletion reaches the object that remembers who reported.
    expect(
      (
        await env.DB.prepare(
          "SELECT user_id FROM chat_author_courses ORDER BY user_id",
        ).all<{ user_id: string }>()
      ).results.map((r) => r.user_id),
    ).toEqual(["tclassmate", "tstudent"]);
  });

  it("hides a message from the room once three different people report it", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "meet me after class");
    const id = ack.message?.id ?? "";
    await a.client.next("moderation", (f) => f.id === id);
    const ref = chatTargetId(TERM, COURSE, id);
    const second = await reader("e2ereader1");
    const third = await reader("e2ereader2");
    const watcher = await (await reader("e2ereader3")).join([courseRoom]);

    // A threat report alone hides it for its reporter only: one person can't
    // take down anyone's message.
    await report(classmate, ref, "threat");
    await report(second, ref, "hate");
    expect(
      (await watcher.client.history(courseRoom)).messages.map((m) => m.id),
    ).toEqual([id]);
    await report(third, ref, "hate");
    expect(
      await a.client.next(
        "moderation",
        (f) => f.id === id && f.moderation.state === "held",
      ),
    ).toMatchObject({ moderation: { state: "held", reason: "reported" } });
    expect(
      await watcher.client.next("moderation", (f) => f.id === id),
    ).toMatchObject({ moderation: { state: "removed" } });
    expect((await watcher.client.history(courseRoom)).messages).toEqual([]);
    // The log says it was hidden, not by whom; nothing is queued.
    const logged = await env.DB.prepare(
      "SELECT stage, verdict, labels FROM moderation_decisions WHERE ref = ?1 AND stage = 'reports'",
    )
      .bind(ref)
      .all<{ stage: string; verdict: string; labels: string }>();
    expect(logged.results).toMatchObject([{ verdict: "hide" }]);
    for (const who of ["tclassmate", "e2ereader1", "e2ereader2"])
      expect(logged.results[0]?.labels).not.toContain(who);
    expect(
      await env.DB.prepare("SELECT COUNT(*) AS n FROM moderation_queue").first(
        "n",
      ),
    ).toBe(0);

    // New words don't bring it back.
    const edited = await a.client.editText(courseRoom, id, "see you all");
    expect(edited.message?.moderation).toEqual({
      state: "held",
      reason: "reported",
    });
    await watcher.client.flush();
    expect(watcher.client.pending("message")).toEqual([]);
  });

  it("stops counting a message the room no longer shows as unread (review r20)", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "meet me after class");
    const id = ack.message?.id ?? "";
    await a.client.next("moderation", (f) => f.id === id);
    const unreadOf = async (p: Person) =>
      ChatUnreadResultSchema.parse(
        await (await p.api("chat/unread", { termId: TERM })).json(),
      ).rooms;
    const watcher = await reader("e2ereader3");
    expect(await unreadOf(watcher)).toMatchObject([
      { room: courseRoom, unread: 1 },
    ]);
    const ref = chatTargetId(TERM, COURSE, id);
    await report(classmate, ref, "hate");
    await report(await reader("e2ereader1"), ref, "hate");
    await report(await reader("e2ereader2"), ref, "hate");
    // The room reads "No messages yet", so Home's "Unread chat" says nothing.
    expect(
      (await (await watcher.join([courseRoom])).client.history(courseRoom))
        .messages,
    ).toEqual([]);
    expect(await unreadOf(watcher)).toEqual([]);
  });

  it("takes a report back: the message returns for its reporter, and to the room if it hid it", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "office hours moved?");
    const id = ack.message?.id ?? "";
    await b.client.next("message", (f) => f.message.id === id);
    const ref = chatTargetId(TERM, COURSE, id);

    await report(classmate, ref);
    expect(await (await withdraw(classmate, ref)).json()).toEqual({
      status: "withdrawn",
    });
    expect(
      (await b.client.next("message", (f) => f.message.id === id)).message.text,
    ).toBe("office hours moved?");
    expect(
      (await b.client.history(courseRoom)).messages.map((m) => m.id),
    ).toEqual([id]);
    expect(
      await env.DB.prepare("SELECT COUNT(*) AS n FROM reports").first("n"),
    ).toBe(0);
    // Nothing of theirs to take back now.
    expect(await (await withdraw(classmate, ref)).json()).toEqual({
      status: "not-found",
    });

    // The third report hid it; taking that one back shows it again.
    const second = await reader("e2ereader1");
    const third = await reader("e2ereader2");
    await report(classmate, ref);
    await report(second, ref);
    await report(third, ref);
    await a.client.next(
      "moderation",
      (f) => f.id === id && f.moderation.state === "held",
    );
    await withdraw(third, ref);
    expect(
      await a.client.next(
        "moderation",
        (f) => f.id === id && f.moderation.state === "visible",
      ),
    ).toBeTruthy();
    expect(
      await env.DB.prepare(
        "SELECT verdict FROM moderation_decisions WHERE ref = ?1 AND stage = 'reports' ORDER BY created_at",
      )
        .bind(ref)
        .all(),
    ).toMatchObject({ results: [{ verdict: "hide" }, { verdict: "restore" }] });
    expect(
      await (
        await withdraw(classmate, chatTargetId(TERM, COURSE, "nosuchmessage1"))
      ).json(),
    ).toEqual({ status: "not-found" });
  });

  it("lets only a reporter take a report back, and screens a restored message again", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "see you at the review");
    const id = ack.message?.id ?? "";
    await a.client.next("moderation", (f) => f.id === id);
    const ref = chatTargetId(TERM, COURSE, id);
    const second = await reader("e2ereader1");
    const third = await reader("e2ereader2");
    const outsider = await reader("e2ereader3");
    for (const who of [classmate, second, third]) await report(who, ref);
    await a.client.next(
      "moderation",
      (f) => f.id === id && f.moderation.state === "held",
    );
    // Someone who never reported it can't bring it back.
    expect(await (await withdraw(outsider, ref)).json()).toEqual({
      status: "not-found",
    });
    // Its author changes its words while it's hidden; they stay hidden.
    await a.client.editText(courseRoom, id, "you're all pathetic [hold]");
    // One reporter takes theirs back: under 3, so it's screened again, and
    // its new words aren't posted.
    expect(await (await withdraw(third, ref)).json()).toEqual({
      status: "withdrawn",
    });
    expect(
      await a.client.next(
        "moderation",
        (f) =>
          f.id === id &&
          f.moderation.state === "held" &&
          f.moderation.reason === "flagged",
      ),
    ).toBeTruthy();
    const watcher = await outsider.join([courseRoom]);
    expect((await watcher.client.history(courseRoom)).messages).toEqual([]);
  });

  it("never lets a later re-read undo what reports or the spam guard kept out", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    // Posted on the rules alone while the models were down.
    const text = "is the curve out yet [retry]";
    const ack = await a.client.sendText(courseRoom, text);
    const id = ack.message?.id ?? "";
    await a.client.next("moderation", (f) => f.id === id);
    const ref = chatTargetId(TERM, COURSE, id);
    const second = await reader("e2ereader1");
    const third = await reader("e2ereader2");
    for (const who of [classmate, second, third]) await report(who, ref);
    await a.client.next(
      "moderation",
      (f) => f.id === id && f.moderation.state === "held",
    );
    // The cron's re-read passes the words it read: nothing changes.
    await moderationHandlers(env).chat?.(ref, "publish", {
      ...decided(),
      text,
      retry: true,
    });
    await a.client.flush();
    expect(a.client.pending("moderation")).toEqual([]);
    expect(
      (await a.client.history(courseRoom)).messages[0]?.moderation,
    ).toEqual({ state: "held", reason: "reported" });

    // A re-read of older words never lands on an edit.
    const other = await a.client.sendText(courseRoom, "hello all [retry]");
    const otherId = other.message?.id ?? "";
    await a.client.next("moderation", (f) => f.id === otherId);
    await a.client.editText(courseRoom, otherId, "hello everyone");
    await a.client.next(
      "moderation",
      (f) => f.id === otherId && f.moderation.state === "visible",
    );
    await moderationHandlers(env).chat?.(
      chatTargetId(TERM, COURSE, otherId),
      "remove",
      {
        ...decided([
          { code: "violence", source: "guard", action: "hold", category: "S1" },
        ]),
        text: "hello all [retry]",
        retry: true,
      },
    );
    await a.client.flush();
    expect(a.client.pending("moderation")).toEqual([]);
  });

  it("finds only messages the reporter could be reading", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom, room0101]);
    const inSection = await a.client.sendText(room0101, "0101 folks, hi");
    const held = await a.client.sendText(courseRoom, "psst [hold]");
    await a.client.next("moderation", (f) => f.id === inSection.message?.id);
    await a.client.next("moderation", (f) => f.id === held.message?.id);
    // tclassmate is in 0201: 0101's room isn't theirs, and held text is hidden.
    for (const id of [
      inSection.message?.id,
      held.message?.id,
      "nosuchmessage1",
    ])
      expect(
        await (
          await report(classmate, chatTargetId(TERM, COURSE, id ?? ""))
        ).json(),
      ).toEqual({ status: "not-found" });
    expect(await (await report(classmate, "202701:CMSC351")).json()).toEqual({
      status: "not-found",
    });
    expect(
      await env.DB.prepare("SELECT COUNT(*) AS n FROM reports").first("n"),
    ).toBe(0);
  });

  it("follow Chat's switch, not Reviews'", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "quiz tomorrow?");
    const ref = chatTargetId(TERM, COURSE, ack.message?.id ?? "");
    expect((await report(classmate, ref, "spam", "off")).status).toBe(503);
  });

  it("takes abuse reasons only, and keeps no note: nobody would read it", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "quiz tomorrow?");
    const ref = chatTargetId(TERM, COURSE, ack.message?.id ?? "");
    await a.client.next("moderation", (f) => f.id === ack.message?.id);
    for (const reason of ["graded-work", "off-topic", "misconduct-claim"])
      expect((await report(classmate, ref, reason)).status, reason).toBe(400);
    expect(
      await env.DB.prepare("SELECT COUNT(*) AS n FROM reports").first("n"),
    ).toBe(0);
    expect(
      await (
        await report(classmate, ref, "other", "on", "keeps DMing people")
      ).json(),
    ).toEqual({ status: "reported" });
    expect(
      await env.DB.prepare("SELECT reason, note FROM reports").first(),
    ).toEqual({ reason: "other", note: null });
  });
});

describe("the owner's actions", () => {
  /**
   * tadmin through the admin routes. Identity's test mode makes them the
   * admin, and it only runs on localhost and previews.
   */
  async function owner() {
    const admin = await signIn("tadmin");
    const local = "http://localhost:3000";
    return async (path: string, body: unknown) => {
      const response = await handleApi(
        new Request(`${local}/api/${path}`, {
          method: "POST",
          body: JSON.stringify(body),
          headers: {
            "Content-Type": "application/json",
            Origin: local,
            "Sec-Fetch-Site": "same-origin",
            Cookie: admin.cookie,
          },
        }),
        {
          ...env,
          CHAT_ENABLED: "on",
          AUTH_TEST_MODE: "true",
        } as unknown as ApiEnv,
        { waitUntil: () => {} },
      );
      return { status: response.status, text: await response.text() };
    };
  }

  /** Nothing the owner was shown names tstudent. */
  function expectNoAuthor(text: string) {
    for (const secret of ["tstudent", "Test Student"])
      expect(text).not.toContain(secret);
  }

  const blockedUntil = () =>
    env.DB.prepare(
      "SELECT chat_blocked_until FROM users WHERE id = 'tstudent'",
    ).first<string | null>("chat_blocked_until");

  // Chat never waits for the owner (2026-12-05), but the owner's own tools
  // still work: "Paste a chat link" in /admin removes a message and can
  // stop its author.
  it("stops a message's author for 7 days, and undo lifts it", async () => {
    const { student } = await twoPeople();
    const admin = await owner();
    const a = await student.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "buy my notes, cheap");
    const id = ack.message?.id ?? "";
    await a.client.next("moderation", (f) => f.id === id);

    const before = Date.now();
    const resolved = await admin("admin/chat/remove", {
      termId: TERM,
      courseCode: COURSE,
      messageId: id,
      reason: "spam",
      authorAction: "stop",
    });
    expect(resolved.status).toBe(200);
    expectNoAuthor(resolved.text);
    const { item: closed } = JSON.parse(resolved.text);
    const item = closed;
    expect(closed.status).toBe("closed");
    const until = Date.parse(closed.stoppedUntil);
    expect(until - before).toBeGreaterThanOrEqual(7 * DAY - 60_000);
    expect(until - before).toBeLessThanOrEqual(7 * DAY + 60_000);
    expect(await blockedUntil()).toBe(closed.stoppedUntil);

    // The author's next message waits, and says until when.
    const req = a.client.req();
    a.client.send({
      type: "send",
      req,
      room: courseRoom,
      text: "hi",
      replyTo: null,
    });
    const refused = await a.client.error(req);
    expect(refused).toMatchObject({
      code: "slow-down",
      until: closed.stoppedUntil,
    });
    expect(refused.retryAfter).toBeGreaterThan(6 * 86_400);

    // The log says a stop happened, not who.
    const log = await admin("admin/decisions", { surface: "chat" });
    expectNoAuthor(log.text);
    expect(JSON.parse(log.text).decisions[0]).toMatchObject({
      stage: "human",
      verdict: "remove",
      reasons: [{ code: "author-stopped" }],
    });
    for (const table of [
      "moderation_decisions",
      "moderation_queue",
      "moderation_author_stops",
    ])
      expectNoAuthor(
        JSON.stringify(
          (await env.DB.prepare(`SELECT * FROM ${table}`).all()).results,
        ),
      );

    // Undo puts the message back in the queue and lifts the stop.
    const undone = await admin("admin/moderation/undo", { id: item.id });
    expect(JSON.parse(undone.text)).toMatchObject({
      status: "ok",
      item: { status: "open", stoppedUntil: null },
    });
    expect(await blockedUntil()).toBeNull();
    expect(
      (await a.client.sendText(courseRoom, "sorry all")).message,
    ).not.toBeNull();
  });

  it("keeps a longer stop that was already running, and undo leaves it", async () => {
    const { student } = await twoPeople();
    const admin = await owner();
    const later = new Date(Date.now() + 20 * DAY).toISOString();
    const a = await student.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "spam spam");
    const id = ack.message?.id ?? "";
    await a.client.next("moderation", (f) => f.id === id);
    await env.DB.prepare(
      "UPDATE users SET chat_blocked_until = ?1 WHERE id = 'tstudent'",
    )
      .bind(later)
      .run();
    const removed = JSON.parse(
      (
        await admin("admin/chat/remove", {
          termId: TERM,
          courseCode: COURSE,
          messageId: id,
          reason: "spam",
          authorAction: "stop",
        })
      ).text,
    );
    // The item says when its own stop ends; the longer one stays in force.
    expect(Date.parse(removed.item.stoppedUntil)).toBeLessThan(
      Date.parse(later),
    );
    expect(await blockedUntil()).toBe(later);
    await admin("admin/moderation/undo", { id: removed.item.id });
    expect(await blockedUntil()).toBe(later);
  });

  it("removes a message found outside the queue, logged without its author", async () => {
    const { student, classmate } = await twoPeople();
    const admin = await owner();
    const a = await student.join([courseRoom]);
    const b = await classmate.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "dm me for the exam key");
    const id = ack.message?.id ?? "";
    await a.client.next("moderation", (f) => f.id === id);
    await b.client.next("message", (f) => f.message.id === id);

    const input = {
      termId: TERM,
      courseCode: COURSE,
      messageId: id,
      reason: "academic-integrity",
    };
    expect((await student.api("admin/chat/remove", input)).status).toBe(403);
    const removed = await admin("admin/chat/remove", input);
    expect(removed.status).toBe(200);
    expectNoAuthor(removed.text);
    expect(JSON.parse(removed.text)).toMatchObject({
      status: "ok",
      item: {
        kind: "chat",
        targetId: chatTargetId(TERM, COURSE, id),
        text: "dm me for the exam key",
        status: "closed",
        resolution: { decision: "remove", reason: "academic-integrity" },
        stoppedUntil: null,
      },
    });
    // Classmates see it go; its author is told.
    expect(await b.client.next("moderation", (f) => f.id === id)).toMatchObject(
      {
        moderation: { state: "removed" },
      },
    );
    expect(await a.client.next("moderation", (f) => f.id === id)).toMatchObject(
      {
        moderation: { state: "removed" },
      },
    );
    expect((await b.client.history(courseRoom)).messages).toEqual([]);
    const decisions = await env.DB.prepare(
      "SELECT stage, verdict, decided_by, reason FROM moderation_decisions WHERE ref = ?1",
    )
      .bind(chatTargetId(TERM, COURSE, id))
      .all();
    expect(decisions.results).toEqual([
      {
        stage: "human",
        verdict: "remove",
        decided_by: "admin",
        reason: "academic-integrity",
      },
    ]);
    expectNoAuthor(
      JSON.stringify(
        (await env.DB.prepare("SELECT * FROM moderation_decisions").all())
          .results,
      ),
    );

    // Undo: back in the queue, held for its author only.
    const undone = await admin("admin/moderation/undo", {
      id: JSON.parse(removed.text).item.id,
    });
    expect(JSON.parse(undone.text)).toMatchObject({
      status: "ok",
      item: { status: "open" },
    });
    expect(await a.client.next("moderation", (f) => f.id === id)).toMatchObject(
      {
        moderation: { state: "held" },
      },
    );

    // A message that isn't there.
    expect(
      JSON.parse(
        (
          await admin("admin/chat/remove", {
            ...input,
            messageId: "nosuchmessage1",
          })
        ).text,
      ),
    ).toEqual({ status: "not-found" });
  });
});

describe("chat routes", () => {
  it("follow, unfollow and mute", async () => {
    const { student } = await twoPeople();
    const a = await student.join([courseRoomId(TERM, COURSE)]);
    const ack = await a.client.sendText(courseRoom, "hi all");
    await a.client.next("moderation", (f) => f.id === ack.message?.id);
    // Someone with CMSC351 in no plan sees its course room once they follow it.
    const admin = await signIn("tadmin");
    const rooms = async () =>
      ChatUnreadResultSchema.parse(
        await (await admin.api("chat/unread", { termId: TERM })).json(),
      ).rooms;
    expect(await rooms()).toEqual([]);
    expect(
      await (
        await admin.api("chat/follow", { termId: TERM, courseCode: COURSE })
      ).json(),
    ).toEqual({ status: "ok" });
    expect(
      await (
        await admin.api("chat/follow", { termId: TERM, courseCode: COURSE })
      ).json(),
    ).toEqual({ status: "ok" });
    expect((await rooms()).map((r) => r.room)).toEqual([courseRoom]);
    expect(
      await (
        await admin.api("chat/mute", {
          termId: TERM,
          courseCode: COURSE,
          roomId: courseRoom,
          muted: true,
        })
      ).json(),
    ).toEqual({ status: "ok" });
    expect((await rooms())[0]?.muted).toBe(true);
    await admin.api("chat/unfollow", { termId: TERM, courseCode: COURSE });
    expect(await rooms()).toEqual([]);
    // A room from another course is refused.
    const bad = await admin.api("chat/mute", {
      termId: TERM,
      courseCode: "CMSC131",
      roomId: courseRoom,
      muted: true,
    });
    expect(bad.status).toBe(400);
  });

  it("joins only Chat's term: not one that's over or still to come", async () => {
    // Spring 2027 in session; Testudo lists Summer 2026 and Fall 2027 too.
    const at = new Date("2027-03-01T15:00:00Z");
    await Promise.all([
      env.DATA.put(
        TERMS_KEY,
        JSON.stringify(
          aTermsFile({
            terms: [
              aTerm(),
              aTerm({ id: "202708", name: "Fall 2027", season: "fall" }),
              aTerm({
                id: "202605",
                name: "Summer 2026",
                season: "summer",
                year: 2026,
                status: "archived",
              }),
            ],
          }),
        ),
      ),
      env.DATA.put(
        calendarKey(TERM),
        JSON.stringify(aPublishedCalendar({ termId: TERM })),
      ),
    ]);
    const admin = await signIn("tadmin", at);
    const follow = async (termId: string) =>
      (
        await admin.api("chat/follow", { termId, courseCode: COURSE }, "on", at)
      ).json();
    expect(await follow("202708")).toEqual({ status: "other-term" });
    expect(await follow("202605")).toEqual({ status: "other-term" });
    // Nothing was saved for either.
    const saved = await env.DB.prepare(
      "SELECT term_id FROM chat_follows WHERE user_id = ?1",
    )
      .bind("tadmin")
      .all();
    expect(saved.results).toEqual([]);
    expect(await follow(TERM)).toEqual({ status: "ok" });
  });

  it("between terms, joins a winter only for someone with a class in it", async () => {
    // December 22: Fall 2026's rooms are read-only, Winter starts in
    // January and Spring at the end of it.
    const at = new Date("2026-12-22T15:00:00Z");
    const WINTER = "202612";
    await Promise.all([
      env.DATA.put(
        TERMS_KEY,
        JSON.stringify(
          aTermsFile({
            terms: [
              aTerm(),
              aTerm({
                id: WINTER,
                name: "Winter 2027",
                season: "winter",
                year: 2027,
              }),
              aTerm({
                id: "202608",
                name: "Fall 2026",
                season: "fall",
                year: 2026,
              }),
            ],
          }),
        ),
      ),
      env.DATA.put(
        calendarKey("202608"),
        JSON.stringify(
          aPublishedCalendar({
            termId: "202608",
            classesStart: "2026-08-31",
            classesEnd: "2026-12-11",
            noClasses: [],
          }),
        ),
      ),
      env.DATA.put(
        calendarKey(TERM),
        JSON.stringify(
          aPublishedCalendar({
            termId: TERM,
            classesStart: "2027-01-27",
            classesEnd: "2027-05-11",
          }),
        ),
      ),
    ]);
    const plan = (termId: string) =>
      aPlan({
        id: `plan_${termId}_01`,
        termId,
        courses: [aPlanCourse({ courseCode: COURSE, sectionCode: "0101" })],
      });
    const springOnly = await signIn("tstudent", at);
    await springOnly.push([plan(TERM)]);
    const both = await signIn("tclassmate", at);
    await both.push([plan(TERM), plan(WINTER)]);
    const follow = (person: Person, termId: string) =>
      person
        .api("chat/follow", { termId, courseCode: COURSE }, "on", at)
        .then((response) => response.json());
    // Spring only: Spring, not a winter they aren't taking.
    expect(await follow(springOnly, WINTER)).toEqual({ status: "other-term" });
    expect(await follow(springOnly, TERM)).toEqual({ status: "ok" });
    // A winter class: Winter, until it ends.
    expect(await follow(both, TERM)).toEqual({ status: "other-term" });
    expect(await follow(both, WINTER)).toEqual({ status: "ok" });
  });

  it("lists who joined a room and when, and a push that keeps the section keeps the time", async () => {
    const { student } = await twoPeople();
    const joins = async (roomId: string) =>
      ChatJoinsResultSchema.parse(
        await (
          await student.api("chat/joins", {
            termId: TERM,
            courseCode: COURSE,
            roomId,
          })
        ).json(),
      );
    const everyone = await joins(courseRoom);
    expect(
      everyone.status === "ok" && everyone.joins.map((j) => j.author.name),
    ).toEqual(["Test Student", "Test Classmate"]);
    // Both are there by their main plan: the asker hasn't joined by hand.
    expect(everyone).toMatchObject({ following: false });
    const course = { termId: TERM, courseCode: COURSE };
    await student.api("chat/follow", course);
    expect(await joins(courseRoom)).toMatchObject({ following: true });
    expect(await joins(room0101)).toMatchObject({ following: true });
    await student.api("chat/unfollow", course);
    expect(await joins(courseRoom)).toMatchObject({ following: false });
    const section = await joins(room0101);
    expect(section).toMatchObject({
      status: "ok",
      joins: [{ author: { directoryId: "tstudent" } }],
    });
    // Another section's room isn't yours.
    expect(await joins(room0201)).toEqual({ status: "not-a-member" });

    // Saved again with the same section: the join stays when it was.
    const before = section.status === "ok" ? section.joins[0]?.at : null;
    await student.push(
      [
        aPlan({
          id: "plan_student_1",
          name: "Renamed",
          courses: [aPlanCourse({ courseCode: COURSE, sectionCode: "0101" })],
        }),
      ],
      undefined,
      [1],
    );
    const again = await joins(room0101);
    expect(again.status === "ok" && again.joins[0]?.at).toBe(before);
  });

  it("lists and keeps nobody who hasn't opened Chat, until they open a room", async () => {
    const student = await signIn("tstudent");
    const classmate = await signIn("tclassmate", new Date(), {
      opened: false,
    });
    await student.push([
      aPlan({
        id: "plan_student_1",
        courses: [aPlanCourse({ courseCode: COURSE, sectionCode: "0101" })],
      }),
    ]);
    await classmate.push([
      aPlan({
        id: "plan_classmate_1",
        courses: [aPlanCourse({ courseCode: COURSE, sectionCode: "0201" })],
      }),
    ]);
    const stored = async (userId: string) =>
      (
        await env.DB.prepare(
          "SELECT course_code, section_code, joined_at FROM chat_members WHERE user_id = ?1",
        )
          .bind(userId)
          .all<{
            course_code: string;
            section_code: string;
            joined_at: string | null;
          }>()
      ).results;
    const listed = async () =>
      ChatMembersResultSchema.parse(
        await (
          await student.api("chat/members", {
            termId: TERM,
            courseCode: COURSE,
            roomId: courseRoom,
          })
        ).json(),
      );
    // Their plan saved, but nothing about it is kept for Chat.
    expect(await stored("tclassmate")).toEqual([]);
    expect(await listed()).toEqual({
      status: "ok",
      total: 1,
      members: [{ directoryId: "tstudent", name: "Test Student" }],
    });

    // Their own unread counts still come from their plan.
    const a = await student.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "hello");
    await a.client.next("moderation", (f) => f.id === ack.message?.id);
    expect(
      ChatUnreadResultSchema.parse(
        await (await classmate.api("chat/unread", { termId: TERM })).json(),
      ).rooms,
    ).toMatchObject([{ room: courseRoom, courseCode: COURSE, unread: 1 }]);
    expect(await stored("tclassmate")).toEqual([]);

    // Their plans don't open the first time: the next try starts over.
    const noKeys = {
      ...testEnv(),
      USER_KEYS: {
        get: () => Promise.reject(new Error("R2 is down")),
      },
    } as unknown as Env;
    await worker
      .fetch(classmate.socketRequest(), noKeys, ctx)
      .catch(() => null);
    expect(await stored("tclassmate")).toEqual([]);

    // Opening a room opens Chat: their membership is filled, joined now.
    await classmate.join([courseRoom]);
    expect(await stored("tclassmate")).toMatchObject([
      { course_code: COURSE, section_code: "0201" },
    ]);
    expect((await stored("tclassmate"))[0]?.joined_at).not.toBeNull();
    expect(await listed()).toMatchObject({ status: "ok", total: 2 });
  });

  it("lists members of rooms you can read", async () => {
    const { student } = await twoPeople();
    const list = async (roomId: string): Promise<ChatMembersResult> =>
      ChatMembersResultSchema.parse(
        await (
          await student.api("chat/members", {
            termId: TERM,
            courseCode: COURSE,
            roomId,
          })
        ).json(),
      );
    expect(await list(courseRoom)).toEqual({
      status: "ok",
      total: 2,
      members: [
        { directoryId: "tclassmate", name: "Test Classmate" },
        { directoryId: "tstudent", name: "Test Student" },
      ],
    });
    expect(await list(brandtRoom)).toEqual({
      status: "ok",
      total: 1,
      members: [{ directoryId: "tstudent", name: "Test Student" }],
    });
    expect(await list(room0201)).toEqual({ status: "not-a-member" });
    expect(
      ChatMembersResultSchema.parse(
        await (
          await student.api("chat/members", {
            termId: TERM,
            courseCode: "CMSC999",
            roomId: courseRoomId(TERM, "CMSC999"),
          })
        ).json(),
      ),
    ).toEqual({ status: "not-found" });
  });

  it("are off with Chat", async () => {
    const student = await signIn("tstudent");
    expect(
      (await student.api("chat/unread", { termId: TERM }, "off")).status,
    ).toBe(503);
  });
});

// ---------- mentions, replies and the digest (V2.md §6.1, §6.6) ----------

describe("mentions and replies", () => {
  let notifySpy: MockInstance<typeof chatNotifier.notify>;
  let messageSpy: MockInstance<typeof chatNotifier.message>;
  beforeEach(() => {
    notifySpy = vi.spyOn(chatNotifier, "notify");
    messageSpy = vi.spyOn(chatNotifier, "message");
  });

  /**
   * Waits until the object has worked out who a message notifies (it does
   * each time the message is published), `times` times, and finished.
   */
  async function notified(id: string, times = 1) {
    await vi.waitFor(() =>
      expect(
        messageSpy.mock.calls.filter(([, input]) => input.row.id === id),
      ).toHaveLength(times),
    );
    await Promise.all(messageSpy.mock.results.map((r) => r.value));
  }

  /** Sends, and waits until classmates can see it and the object has notified. */
  async function published(
    client: Client,
    room: string,
    text: string,
    replyTo: string | null = null,
  ) {
    const ack = await client.sendText(room, text, replyTo);
    const id = ack.message?.id ?? "";
    await client.next("moderation", (f) => f.id === id);
    await notified(id);
    return id;
  }

  /**
   * Who was pushed to, with its type and what it says, in order: calls to
   * notify() with a push that wrote a new inbox row (a message published
   * again finds its row there, and pushes nothing).
   */
  const pushes = () =>
    notifySpy.mock.calls.flatMap(([, userId, n], i) => {
      const settled = notifySpy.mock.settledResults[i];
      return n.push &&
        settled?.type === "fulfilled" &&
        settled.value.inbox === "new"
        ? [{ userId, type: n.type, push: n.push }]
        : [];
    });

  const rows = async () =>
    (
      await env.DB.prepare(
        "SELECT user_id, type, room_id, actor_id, read_at FROM notifications ORDER BY user_id",
      ).all()
    ).results;

  it("pushes to the person mentioned, among the room's members only", async () => {
    const { student } = await twoPeople();
    await signIn("tadmin"); // Signed in, but CMSC351 is in no plan of theirs.
    const a = await student.join([courseRoom]);
    const id = await published(
      a.client,
      courseRoom,
      "@Test Classmate did you start the homework? @Test Admin @Test Student",
    );
    await vi.waitFor(() => expect(pushes()).toHaveLength(1));
    expect(pushes()).toEqual([
      {
        userId: "tclassmate",
        type: "chat-mention",
        push: {
          event: {
            type: "chat-mention",
            actor: "Test Student",
            place: "CMSC351 · Everyone",
            text: "@Test Classmate did you start the homework? @Test Admin @Test Student",
          },
          url: `/chat/${COURSE}/everyone?message=${id}`,
        },
      },
    ]);
    expect(notifySpy.mock.calls[0]?.[2]).toMatchObject({
      key: `chat-mention:tclassmate:${id}`,
      inbox: [
        {
          id: `tclassmate:${TERM}:${COURSE}:${id}`,
          groupKey: `chat-mention:${courseRoom}`,
        },
      ],
    });
    expect(await rows()).toEqual([
      {
        user_id: "tclassmate",
        type: "chat-mention",
        room_id: courseRoom,
        actor_id: "tstudent",
        read_at: null,
      },
    ]);
  });

  it("notifies nobody when the person mentioned has left, whoever shares their first name", async () => {
    const { student } = await twoPeople();
    await signIn("tadmin"); // In the class until they dropped it.
    const rename = env.DB.prepare("UPDATE users SET name = ?2 WHERE id = ?1");
    await env.DB.batch([
      rename.bind("tclassmate", "Hannah Lee"),
      rename.bind("tadmin", "Hannah Leemans"),
    ]);
    const a = await student.join([courseRoom]);
    await published(a.client, courseRoom, "@Hannah Leemans did you get 3b?");
    expect(pushes()).toEqual([]);
    expect(await rows()).toEqual([]);
    // Their first name alone is still the Hannah who's here.
    await published(a.client, courseRoom, "@Hannah did you get 3b?");
    await vi.waitFor(() => expect(pushes()).toHaveLength(1));
    expect(pushes()[0]?.userId).toBe("tclassmate");
  });

  it("keeps a section room's mentions to its section", async () => {
    const { student } = await twoPeople();
    const a = await student.join([room0101]);
    // tclassmate is in 0201, so not in the 0101 room.
    await published(a.client, room0101, "@Test Classmate hello?");
    expect(pushes()).toEqual([]);
    expect(await rows()).toEqual([]);
  });

  it("pushes the author of the message a reply answers", async () => {
    const { student, classmate } = await twoPeople();
    const b = await classmate.join([courseRoom]);
    const root = await published(b.client, courseRoom, "anyone have notes?");
    b.client.close();
    const a = await student.join([courseRoom]);
    const reply = await published(a.client, courseRoom, "yes, here", root);
    await published(a.client, courseRoom, "and more", root);
    // A reply to your own message notifies nobody, whoever started it all.
    await published(a.client, courseRoom, "one more thing", reply);
    await vi.waitFor(() => expect(pushes()).toHaveLength(2));
    expect(pushes()[0]).toEqual({
      userId: "tclassmate",
      type: "chat-reply",
      push: {
        event: {
          type: "chat-reply",
          actor: "Test Student",
          place: "CMSC351 · Everyone",
          text: "yes, here",
        },
        url: `/chat/${COURSE}/everyone?message=${reply}`,
      },
    });
    // The replies to one message are one group.
    expect(
      notifySpy.mock.calls.map(([, , n]) => n.inbox?.[0]?.groupKey),
    ).toEqual([`chat-reply:${root}`, `chat-reply:${root}`]);
    expect(pushes()).toHaveLength(2);
  });

  it("pushes a reply's author, not the first message's, when someone answers the reply", async () => {
    const { student, classmate } = await twoPeople();
    // The classmate stays in the room throughout (a socket that sends again
    // after a reconnect would reuse its request ids, its idempotency keys).
    const b = await classmate.join([courseRoom]);
    const root = await published(b.client, courseRoom, "anyone have notes?");
    const a = await student.join([courseRoom]);
    const reply = await published(a.client, courseRoom, "yes, here", root);
    a.client.close();
    // The classmate's row for the reply.
    await vi.waitFor(() => expect(notifySpy).toHaveBeenCalled());
    notifySpy.mockClear();
    const thanks = await published(b.client, courseRoom, "thank you!", reply);
    await vi.waitFor(() => expect(pushes()).toHaveLength(1));
    expect(pushes()[0]).toMatchObject({
      userId: "tstudent",
      type: "chat-reply",
      push: { url: `/chat/${COURSE}/everyone?message=${thanks}` },
    });
    expect(
      notifySpy.mock.calls.map(([, userId, n]) => [
        userId,
        n.inbox?.[0]?.groupKey,
      ]),
    ).toEqual([["tstudent", `chat-reply:${reply}`]]);
  });

  it("records but doesn't push to someone looking at the room, even after it hibernates", async () => {
    const { student, classmate } = await twoPeople();
    const b = await classmate.join([courseRoom]);
    await b.client.looks(courseRoom);
    await evictDurableObject(stub());
    const a = await student.join([courseRoom]);
    await published(a.client, courseRoom, "@Test Classmate look");
    await vi.waitFor(async () => expect(await rows()).toHaveLength(1));
    expect(pushes()).toEqual([]);
  });

  it("pushes to someone whose chat is open on another room, or in a hidden tab", async () => {
    const { student, classmate } = await twoPeople();
    const b = await classmate.join([courseRoom, room0201]);
    const a = await student.join([courseRoom]);
    // Open somewhere, and the room isn't on screen.
    await published(a.client, courseRoom, "@Test Classmate one");
    await vi.waitFor(() => expect(pushes()).toHaveLength(1));
    await b.client.looks(room0201);
    await published(a.client, courseRoom, "@Test Classmate two");
    await vi.waitFor(() => expect(pushes()).toHaveLength(2));
    await b.client.looks(courseRoom);
    await published(a.client, courseRoom, "@Test Classmate three");
    await vi.waitFor(async () => expect(await rows()).toHaveLength(3));
    expect(pushes()).toHaveLength(2);
    await b.client.looks(null);
    await published(a.client, courseRoom, "@Test Classmate four");
    await vi.waitFor(() => expect(pushes()).toHaveLength(3));
  });

  it("keeps who's looking when they say so while a hello is being answered", async () => {
    const { student, classmate } = await twoPeople();
    const b = await classmate.join([courseRoom]);
    const a = await student.join([courseRoom]);
    const gates = await holdGates();
    b.client.send({
      type: "hello",
      protocol: CHAT_PROTOCOL_VERSION,
      rooms: [courseRoom, room0201],
    });
    await gates.waiting(1);
    await b.client.looks(courseRoom);
    await gates.releaseAll();
    await b.client.next("welcome");
    await published(a.client, courseRoom, "@Test Classmate look");
    await vi.waitFor(async () => expect(await rows()).toHaveLength(1));
    expect(pushes()).toEqual([]);
  });

  it("pushes to someone who was looking until their phone went quiet", async () => {
    const { student, classmate } = await twoPeople();
    const b = await classmate.join([courseRoom]);
    const a = await student.join([courseRoom]);
    await b.client.looks(courseRoom);
    await runInDurableObject(stub(), (_instance, state) => {
      for (const ws of state.getWebSockets("tclassmate")) {
        const att = ws.deserializeAttachment();
        ws.serializeAttachment({
          ...att,
          looking: { ...att.looking, at: Date.now() - LOOKING_FOR_MS - 1 },
        });
      }
    });
    await published(a.client, courseRoom, "@Test Classmate one");
    await vi.waitFor(() => expect(pushes()).toHaveLength(1));
    // Its keepalive again: it was only slow.
    b.client.send("ping");
    await vi.waitFor(() => expect(b.client.pongs).toBe(1));
    await published(a.client, courseRoom, "@Test Classmate two");
    await vi.waitFor(async () => expect(await rows()).toHaveLength(2));
    expect(pushes()).toHaveLength(1);
  });

  it("clears the notification of a message read before it was written", async () => {
    const { student, classmate } = await twoPeople();
    const b = await classmate.join([courseRoom]);
    const a = await student.join([courseRoom]);
    await b.client.looks(courseRoom);
    // Read as it lands, while the object is still working out who it's for.
    messageSpy.mockImplementationOnce(async (at, input) => {
      await vi.waitFor(async () =>
        expect(
          await at.DB.prepare("SELECT seq FROM chat_read_markers").first(),
        ).not.toBeNull(),
      );
      return notifyChatMessage(at, input);
    });
    const sent = published(a.client, courseRoom, "@Test Classmate seen");
    const { message } = await b.client.next("message");
    b.client.send({ type: "read", room: courseRoom, upTo: message.id });
    await sent;
    await vi.waitFor(async () =>
      expect(await rows()).toMatchObject([
        { user_id: "tclassmate", read_at: expect.any(String) },
      ]),
    );
    // One that hasn't been read stays unread.
    await published(a.client, courseRoom, "@Test Classmate not yet");
    await b.client.flush();
    expect((await rows()).filter((r) => r.read_at === null)).toHaveLength(1);
  });

  it("sends no reply push in a muted room, but mentions still push", async () => {
    const { student, classmate } = await twoPeople();
    await classmate.api("chat/mute", {
      termId: TERM,
      courseCode: COURSE,
      roomId: courseRoom,
      muted: true,
    });
    const b = await classmate.join([courseRoom]);
    const root = await published(b.client, courseRoom, "question");
    b.client.close();
    const a = await student.join([courseRoom]);
    await published(a.client, courseRoom, "answer", root);
    await vi.waitFor(async () => expect(await rows()).toHaveLength(1));
    expect(pushes()).toEqual([]);
    await published(a.client, courseRoom, "@Test Classmate see above");
    await vi.waitFor(() => expect(pushes()).toHaveLength(1));
    expect(pushes()[0]?.type).toBe("chat-mention");
  });

  it("notifies once per person per message, even after an edit", async () => {
    const { student } = await twoPeople();
    const a = await student.join([courseRoom]);
    const id = await published(a.client, courseRoom, "@Test Classmate hi");
    await vi.waitFor(() => expect(pushes()).toHaveLength(1));
    const req = a.client.req();
    a.client.send({
      type: "edit",
      req,
      room: courseRoom,
      id,
      text: "@Test Classmate hi again",
    });
    await a.client.next("ack", (f) => f.req === req);
    await a.client.next(
      "moderation",
      (f) => f.id === id && f.moderation.state === "visible",
    );
    await notified(id, 2);
    expect(pushes()).toHaveLength(1);
    expect(await rows()).toHaveLength(1);
  });

  it("names five people per message, over all its edits", async () => {
    const { student } = await twoPeople();
    // Six more classmates in the course, so there's someone to spare.
    const others = Array.from({ length: 6 }, (_, i) => `e2enotify${i}`);
    for (const id of others) {
      const p = await signIn(id);
      await env.DB.prepare("UPDATE users SET name = ?2 WHERE id = ?1")
        .bind(id, `Person ${"ABCDEF"[Number(id.slice(-1))]}`)
        .run();
      await p.push([
        aPlan({
          id: `plan_${id}`,
          courses: [aPlanCourse({ courseCode: COURSE, sectionCode: "0102" })],
        }),
      ]);
    }
    const a = await student.join([courseRoom]);
    const id = await published(
      a.client,
      courseRoom,
      "@Person A @Person B @Person C",
    );
    const req = a.client.req();
    a.client.send({
      type: "edit",
      req,
      room: courseRoom,
      id,
      text: "@Person D @Person E @Person F",
    });
    await a.client.next("ack", (f) => f.req === req);
    await notified(id, 2);
    expect(pushes().map((p) => p.userId)).toEqual([
      "e2enotify0",
      "e2enotify1",
      "e2enotify2",
      "e2enotify3",
      "e2enotify4",
    ]);
  });

  it("waits for moderation: a message that isn't posted notifies nobody, and an edit that passes does", async () => {
    const { student } = await twoPeople();
    const a = await student.join([courseRoom]);
    const ack = await a.client.sendText(courseRoom, "@Test Classmate [hold]");
    const id = ack.message?.id ?? "";
    await a.client.next("moderation", (f) => f.id === id);
    await a.client.flush();
    expect(pushes()).toEqual([]);
    await a.client.editText(
      courseRoom,
      id,
      "@Test Classmate sorry, see you there",
    );
    await vi.waitFor(() => expect(pushes()).toHaveLength(1));
  });

  // The owner (V2.md §6.7): "we should deliver all notifs if we say we
  // have notifs". The 30-an-hour cap is gone; grouping keeps it calm.
  it("pushes every mention, however many went this hour", async () => {
    const { student } = await twoPeople();
    const at = new Date().toISOString();
    await env.DB.batch(
      Array.from({ length: 30 }, (_, i) =>
        env.DB.prepare(
          `INSERT INTO notification_deliveries (user_id, type, channel, dedupe_key, status, sent_at)
           VALUES ('tclassmate', 'chat-reply', 'push', ?1, 'sent', ?2)`,
        ).bind(`earlier-${i}`, at),
      ),
    );
    const a = await student.join([courseRoom]);
    await published(a.client, courseRoom, "@Test Classmate one more");
    await vi.waitFor(() => expect(pushes()).toHaveLength(1));
  });

  it("groups a room's mentions and the replies to a message in the inbox, with the words from the object", async () => {
    const { student, classmate } = await twoPeople();
    const b = await classmate.join([courseRoom]);
    const root = await published(b.client, courseRoom, "anyone have notes?");
    b.client.close();
    const a = await student.join([courseRoom]);
    await published(a.client, courseRoom, "@Test Classmate are you coming?");
    const second = await published(
      a.client,
      courseRoom,
      "@Test Classmate  also bring   the notes",
    );
    const reply = await published(a.client, courseRoom, "yes, here", root);
    const inbox = async () =>
      NotificationsInboxResultSchema.parse(
        await (await classmate.api("notifications/inbox", {})).json(),
      );
    const { items, unread } = await inbox();
    expect(unread).toBe(2);
    expect(
      items.map(({ type, product, title, body, url, count, readAt }) => ({
        type,
        product,
        title,
        body,
        url,
        count,
        readAt,
      })),
    ).toEqual([
      {
        type: "chat-reply",
        product: "chat",
        title: "Test Student replied to your question",
        body: "yes, here",
        url: `/chat/${COURSE}/everyone?message=${reply}`,
        count: 1,
        readAt: null,
      },
      {
        type: "chat-mention",
        product: "chat",
        title: "2 mentions in CMSC351 · Everyone",
        body: "Test Student: @Test Classmate also bring the notes",
        url: `/chat/${COURSE}/everyone?message=${second}`,
        count: 2,
        readAt: null,
      },
    ]);
    // D1 holds no words of theirs.
    const stored = await env.DB.prepare(
      "SELECT title, body FROM notifications WHERE product = 'chat'",
    ).all();
    expect(
      stored.results.every((r) => r.title === null && r.body === null),
    ).toBe(true);

    // Reading the room up to the mentions reads them, as one item; a
    // deleted message drops out.
    const c = await classmate.join([courseRoom]);
    c.client.send({ type: "read", room: courseRoom, upTo: second });
    await c.client.flush();
    expect((await inbox()).unread).toBe(1);
    const req = a.client.req();
    a.client.send({ type: "delete", req, room: courseRoom, id: reply });
    await a.client.next("ack", (f) => f.req === req);
    const after = await inbox();
    expect(
      after.items.map((i) => [i.type, i.count, i.readAt !== null]),
    ).toEqual([["chat-mention", 2, true]]);
  });

  it("stops the bell counting a message its author deleted, and keeps the others", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const first = await published(a.client, courseRoom, "@Test Classmate hey");
    const second = await published(
      a.client,
      courseRoom,
      "@Test Classmate never mind",
    );
    await vi.waitFor(async () => expect(await rows()).toHaveLength(2));
    const inbox = async () => {
      const page = NotificationsInboxResultSchema.parse(
        await (await classmate.api("notifications/inbox", {})).json(),
      );
      return {
        unread: page.unread,
        items: page.items.map((i) => [i.body, i.count]),
      };
    };
    const remove = async (id: string) => {
      const req = a.client.req();
      a.client.send({ type: "delete", req, room: courseRoom, id });
      await a.client.next("ack", (f) => f.req === req);
      await a.client.flush();
    };
    // The newest of the two gives the item its words: the other takes over.
    await remove(second);
    expect(await inbox()).toEqual({
      unread: 1,
      items: [["@Test Classmate hey", 1]],
    });
    await remove(first);
    expect(await inbox()).toEqual({ unread: 0, items: [] });
  });

  it("stops the bell counting a message deleted while its mention was being written", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    let write = () => {};
    const deleted = new Promise<void>((done) => {
      write = done;
    });
    messageSpy.mockImplementation(async (...args) => {
      await deleted;
      return notifyChatMessage(...args);
    });
    // Not `published`: it waits for the mention to be written.
    const ack = await a.client.sendText(courseRoom, "@Test Classmate oops");
    const id = ack.message?.id ?? "";
    await a.client.next("moderation", (f) => f.id === id);
    const req = a.client.req();
    a.client.send({ type: "delete", req, room: courseRoom, id });
    await a.client.next("ack", (f) => f.req === req);
    await a.client.flush();
    write();
    await vi.waitFor(async () => {
      expect(await rows()).toHaveLength(1);
      expect((await rows())[0]?.read_at).not.toBeNull();
    });
    const page = await (await classmate.api("notifications/inbox", {})).json();
    expect(NotificationsInboxResultSchema.parse(page).unread).toBe(0);
  });

  it("stops the bell counting a message that's edited and then isn't posted, or is deleted", async () => {
    const { student } = await twoPeople();
    const a = await student.join([courseRoom]);
    const read = (id: string) =>
      env.DB.prepare("SELECT read_at FROM notifications WHERE message_id = ?1")
        .bind(id)
        .first("read_at");
    const held = await published(a.client, courseRoom, "@Test Classmate hey");
    await vi.waitFor(async () => expect(await rows()).toHaveLength(1));
    await a.client.editText(
      courseRoom,
      held,
      "@Test Classmate what's q3 [hold]",
    );
    await vi.waitFor(async () => expect(await read(held)).not.toBeNull());

    // Deleted while its edit was being checked.
    const deleted = await published(a.client, courseRoom, "@Test Classmate yo");
    await vi.waitFor(async () => expect(await rows()).toHaveLength(2));
    let answer = (_: ModerationResult) => {};
    moderateSpy.mockReturnValue(
      new Promise<ModerationResult>((done) => {
        answer = done;
      }),
    );
    await a.client.editText(courseRoom, deleted, "@Test Classmate yo yo");
    expect(await read(deleted)).toBeNull();
    const req = a.client.req();
    a.client.send({ type: "delete", req, room: courseRoom, id: deleted });
    await a.client.next("ack", (f) => f.req === req);
    await vi.waitFor(async () => expect(await read(deleted)).not.toBeNull());
    await runInDurableObject(stub(), () => answer(clean("publish")));
  });

  it("stops the bell counting the messages of someone whose account is deleted", async () => {
    const { student } = await twoPeople();
    const a = await student.join([courseRoom]);
    await published(a.client, courseRoom, "@Test Classmate hey");
    await vi.waitFor(async () => expect(await rows()).toHaveLength(1));
    await stub().purgeAuthor({
      termId: TERM,
      courseCode: COURSE,
      userId: "tstudent",
    });
    expect((await rows())[0]?.read_at).not.toBeNull();
  });

  it("reads mentions with the room", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const id = await published(a.client, courseRoom, "@Test Classmate hey");
    await vi.waitFor(async () => expect(await rows()).toHaveLength(1));
    const b = await classmate.join([courseRoom]);
    b.client.send({ type: "read", room: courseRoom, upTo: id });
    await b.client.flush();
    expect((await rows())[0]?.read_at).not.toBeNull();
  });
});

describe("the chat digest", () => {
  type Mail = {
    to: string;
    subject: string;
    text: string;
    headers: Record<string, string>;
  };
  let mail: Mail[];
  const digestEnv = () =>
    ({
      ...env,
      EMAIL: {
        send: async (m: Mail) => {
          mail.push(m);
          return { messageId: `m${mail.length}` };
        },
      },
    }) as unknown as Parameters<typeof sendChatDigests>[0];

  beforeEach(() => {
    mail = [];
    vi.spyOn(chatNotifier, "notify");
  });

  async function published(
    client: Client,
    text: string,
    replyTo: string | null = null,
  ) {
    const ack = await client.sendText(courseRoom, text, replyTo);
    const id = ack.message?.id ?? "";
    await client.next("moderation", (f) => f.id === id);
    await client.flush();
    return id;
  }

  const digestOn = (p: Person) =>
    p.api("notifications/settings/set", {
      settings: {
        v: 1,
        seatOpen: { push: true, email: true },
        chatMention: { push: true },
        chatReply: { push: true },
        chatDigest: { email: true },
        todoDue: { push: false },
      },
    });

  it("emails unread mentions and replies once, with the text as it is now", async () => {
    const { student, classmate } = await twoPeople();
    expect((await digestOn(classmate)).status).toBe(200);
    const b = await classmate.join([courseRoom]);
    const root = await published(b.client, "who's in the study group?");
    b.client.close();
    const a = await student.join([courseRoom]);
    const meToo = await published(a.client, "me!", root);
    await published(a.client, "@Test Classmate bring the slides");
    const gone = await published(a.client, "@Test Classmate [oops]");
    const del = a.client.req();
    a.client.send({ type: "delete", req: del, room: courseRoom, id: gone });
    await a.client.next("ack", (f) => f.req === del);
    await vi.waitFor(async () => {
      const { results } = await env.DB.prepare(
        "SELECT id FROM notifications",
      ).all();
      expect(results).toHaveLength(3);
    });
    // The deleted one is read already, so the digest never looks at it.
    await vi.waitFor(async () => {
      const { results } = await env.DB.prepare(
        "SELECT id FROM notifications WHERE read_at IS NULL",
      ).all();
      expect(results).toHaveLength(2);
    });

    const now = new Date();
    expect(await sendChatDigests(digestEnv(), { now })).toEqual({
      emailed: 1,
      notifications: 2,
    });
    expect(mail).toHaveLength(1);
    const [m] = mail;
    expect(m?.to).toBe("tclassmate@terpmail.umd.edu");
    expect(m?.subject).toBe("2 unread in your class chats");
    expect(m?.text).toContain(
      "Test Student mentioned you in CMSC351 · Everyone: @Test Classmate bring the slides",
    );
    expect(m?.text).toContain(
      "Test Student replied in CMSC351 · Everyone: me!",
    );
    expect(m?.text).not.toContain("[oops]");
    expect(m?.text).toContain(`/chat/CMSC351/everyone?message=${meToo}`);
    expect(m?.headers["List-Unsubscribe"]).toMatch(
      /^<https:\/\/terpsicle\.com\/api\/notifications\/email-off\?u=tclassmate&t=chat-digest&k=[0-9a-f]+>$/,
    );
    // Emailed once: a second run the same day, or the next, sends nothing.
    expect(await sendChatDigests(digestEnv(), { now })).toEqual({
      emailed: 0,
      notifications: 0,
    });
    expect(mail).toHaveLength(1);
  });

  it("tries a failed send again the next day", async () => {
    const { student, classmate } = await twoPeople();
    await digestOn(classmate);
    const a = await student.join([courseRoom]);
    await published(a.client, "@Test Classmate are you there?");
    await vi.waitFor(async () => {
      const { results } = await env.DB.prepare(
        "SELECT id FROM notifications",
      ).all();
      expect(results).toHaveLength(1);
    });
    const failing = {
      ...digestEnv(),
      EMAIL: {
        send: async () => {
          throw Object.assign(new Error("down"), { code: "E_DOWN" });
        },
      },
    } as unknown as Parameters<typeof sendChatDigests>[0];
    const today = new Date();
    expect(await sendChatDigests(failing, { now: today })).toEqual({
      emailed: 0,
      notifications: 0,
    });
    // The same day again: that day's key is taken, so nothing goes yet.
    expect(await sendChatDigests(digestEnv(), { now: today })).toEqual({
      emailed: 0,
      notifications: 0,
    });
    const tomorrow = new Date(today.getTime() + 24 * 3_600_000);
    expect(await sendChatDigests(digestEnv(), { now: tomorrow })).toEqual({
      emailed: 1,
      notifications: 1,
    });
    expect(mail[0]?.subject).toBe("1 unread in your class chats");
  });

  it("quotes no room the person can't read anymore", async () => {
    const { student } = await twoPeople();
    const admin = await signIn("tadmin");
    const plan = aPlan({
      id: "plan_admin_1",
      courses: [aPlanCourse({ courseCode: COURSE, sectionCode: "0101" })],
    });
    await admin.push([plan]);
    await digestOn(admin);
    const a = await student.join([room0101]);
    const ack = await a.client.sendText(room0101, "@Test Admin section news");
    await a.client.next("moderation", (f) => f.id === ack.message?.id);
    await vi.waitFor(async () => {
      const { results } = await env.DB.prepare(
        "SELECT id FROM notifications",
      ).all();
      expect(results).toHaveLength(1);
    });
    // They move to 0201 before the digest goes.
    await admin.push(
      [
        {
          ...plan,
          courses: [aPlanCourse({ courseCode: COURSE, sectionCode: "0201" })],
        },
      ],
      undefined,
      [1],
    );
    expect(await sendChatDigests(digestEnv(), { now: new Date() })).toEqual({
      emailed: 0,
      notifications: 1,
    });
    expect(mail).toEqual([]);
  });

  it("leaves out what's read, and people with the digest off", async () => {
    const { student, classmate } = await twoPeople();
    const a = await student.join([courseRoom]);
    const id = await published(a.client, "@Test Classmate one");
    await vi.waitFor(async () => {
      const { results } = await env.DB.prepare(
        "SELECT id FROM notifications",
      ).all();
      expect(results).toHaveLength(1);
    });
    // The digest is off by default.
    expect(await sendChatDigests(digestEnv(), { now: new Date() })).toEqual({
      emailed: 0,
      notifications: 0,
    });
    await digestOn(classmate);
    const b = await classmate.join([courseRoom]);
    b.client.send({ type: "read", room: courseRoom, upTo: id });
    await b.client.flush();
    expect(await sendChatDigests(digestEnv(), { now: new Date() })).toEqual({
      emailed: 0,
      notifications: 0,
    });
    expect(mail).toEqual([]);
  });

  it("looks back two days, so a missed run is caught up but old news isn't sent", async () => {
    const { student, classmate } = await twoPeople();
    await digestOn(classmate);
    const a = await student.join([courseRoom]);
    await published(a.client, "@Test Classmate old news");
    await vi.waitFor(async () => {
      const { results } = await env.DB.prepare(
        "SELECT id FROM notifications",
      ).all();
      expect(results).toHaveLength(1);
    });
    const later = new Date(Date.now() + 49 * 3_600_000);
    expect(await sendChatDigests(digestEnv(), { now: later })).toEqual({
      emailed: 0,
      notifications: 0,
    });
  });
});
