import { describe, expect, it } from "vitest";
import { aChatAuthor, aChatMessage, aReplyPreview } from "~/fixtures";
import {
  CHAT_PAGE_MAX,
  CHAT_REPLY_PREVIEW_MAX,
  CHAT_TEXT_MAX,
  ChatClientFrameSchema,
  ChatMessageSchema,
  ChatServerFrameSchema,
  courseChatName,
  courseRoomId,
  DirectoryIdSchema,
  parseRoomId,
  professorRoomId,
  professorSlug,
  RoomIdSchema,
  sectionRoomId,
} from "./index";

describe("room ids", () => {
  it("build, validate and parse back", () => {
    const course = courseRoomId("202608", "CMSC131");
    const professor = professorRoomId("202608", "CMSC131", [
      "Pedram Sadeghian",
    ]);
    const section = sectionRoomId("202608", "CMSC131", "0303");
    expect([course, professor, section]).toEqual([
      "202608:CMSC131",
      "202608:CMSC131:P:pedram-sadeghian",
      "202608:CMSC131:0303",
    ]);
    expect(parseRoomId(course)).toEqual({
      termId: "202608",
      courseCode: "CMSC131",
      kind: "course",
      sectionCode: null,
      professor: null,
    });
    expect(parseRoomId(professor)).toMatchObject({
      kind: "professor",
      sectionCode: null,
      professor: "pedram-sadeghian",
    });
    expect(parseRoomId(section)).toMatchObject({
      kind: "section",
      sectionCode: "0303",
      professor: null,
    });
    expect(parseRoomId("202608:CMSC131:FC01")?.sectionCode).toBe("FC01");
  });

  it("name professors plainly, co-instructors together", () => {
    expect(professorSlug(["José Núñez-O'Brien"])).toBe("jose-nunez-o-brien");
    expect(professorSlug(["Hannah (Toyin) Adeyemi"])).toBe(
      "hannah-toyin-adeyemi",
    );
    expect(professorSlug(["Ada Brandt", "Lee Moss"])).toBe(
      "ada-brandt_lee-moss",
    );
    const many = Array.from({ length: 9 }, (_, i) => `Person Number${i}`);
    const id = professorRoomId("202608", "CMSC131", many);
    expect(RoomIdSchema.safeParse(id).success, id).toBe(true);
    expect(professorSlug(many).length).toBeLessThanOrEqual(80);
  });

  it("reject anything else", () => {
    for (const bad of [
      "",
      "202609:CMSC131",
      "202608:cmsc131",
      "202608-CMSC131",
      "202608:CMSC131:",
      "202608:CMSC131:P:",
      "202608:CMSC131:L:0301",
      "202608:CMSC131:P:Pedram",
      "202608:CMSC131:P:ada-",
      "202608:CMSC131:X:0101",
      "202608:CMSC131:0101:0102",
      "202608:CMSC131:P:ada:x",
    ]) {
      expect(RoomIdSchema.safeParse(bad).success, bad).toBe(false);
      expect(parseRoomId(bad), bad).toBeNull();
    }
  });

  it("map every room to its course's object", () => {
    expect(courseChatName("202608:CMSC131:P:pedram-sadeghian")).toBe(
      "202608:CMSC131",
    );
    expect(courseChatName("202608:CMSC131:0303")).toBe("202608:CMSC131");
    expect(courseChatName("202608:CMSC131")).toBe("202608:CMSC131");
  });
});

describe("DirectoryIdSchema", () => {
  // V2.md §4.2: the local part matches ^[a-z0-9]{2,16}$.
  it("takes a lowercase email local part of 2–16 letters and digits", () => {
    for (const ok of ["zsrobins", "jdoe12", "ab", "a234567890123456"])
      expect(DirectoryIdSchema.safeParse(ok).success, ok).toBe(true);
    for (const bad of [
      "ZSROBINS",
      "z s",
      "a@b",
      ".dot",
      "dash-",
      "first.last",
      "a",
      "a2345678901234567",
      "",
    ])
      expect(DirectoryIdSchema.safeParse(bad).success, bad).toBe(false);
  });
});

describe("ChatMessageSchema", () => {
  it("accepts held replies with reactions and an edit", () => {
    const reply = aChatMessage({
      id: "msg_fixture_02",
      replyTo: "msg_fixture_01",
      editedAt: "2026-09-25T12:05:00.000Z",
      reactions: { "👍": ["zsrobins", "noorh"], "🙌🏽": ["jdoe12"] },
      moderation: { state: "held", reason: "graded-work" },
    });
    expect(ChatMessageSchema.parse(reply)).toEqual(reply);
  });

  it("trims text, and refuses empty, too long, or unknown moderation", () => {
    expect(ChatMessageSchema.parse(aChatMessage({ text: "  hi  " })).text).toBe(
      "hi",
    );
    for (const bad of [
      aChatMessage({ text: "   " }),
      aChatMessage({ text: "x".repeat(CHAT_TEXT_MAX + 1) }),
      { ...aChatMessage(), moderation: { state: "held" } },
      { ...aChatMessage(), moderation: { state: "pending" } },
      { ...aChatMessage(), reactions: { heart: ["noorh"] } },
      { ...aChatMessage(), reactions: { "👍": [] } },
      aChatMessage({ author: aChatAuthor({ name: " " }) }),
    ])
      expect(ChatMessageSchema.safeParse(bad).success).toBe(false);
  });

  it("reads a reaction saved as one of the five words as its emoji", () => {
    expect(
      ChatMessageSchema.parse({
        ...aChatMessage(),
        reactions: { thumbs: ["noorh"], "🎉": ["jdoe12"] },
      }).reactions,
    ).toEqual({ "👍": ["noorh"], "🎉": ["jdoe12"] });
  });

  it("carries a quote with a reply, and only with a reply", () => {
    const reply = aChatMessage({
      id: "msg_fixture_02",
      replyTo: "msg_fixture_01",
    });
    expect(ChatMessageSchema.parse(reply).replyPreview).toEqual(
      aReplyPreview({ id: "msg_fixture_01" }),
    );
    for (const bad of [
      { ...reply, replyPreview: null },
      { ...aChatMessage(), replyPreview: aReplyPreview() },
      {
        ...reply,
        replyPreview: aReplyPreview({
          text: "x".repeat(CHAT_REPLY_PREVIEW_MAX + 1),
        }),
      },
      { ...reply, replyPreview: { ...aReplyPreview(), deleted: true } },
    ])
      expect(ChatMessageSchema.safeParse(bad).success).toBe(false);
    expect(
      ChatMessageSchema.safeParse({
        ...reply,
        replyPreview: {
          id: "msg_fixture_01",
          authorName: "",
          text: "",
          deleted: true,
        },
      }).success,
    ).toBe(true);
  });

  it("takes a tombstone: deleted, with no text", () => {
    expect(
      ChatMessageSchema.safeParse(aChatMessage({ text: "", deleted: true }))
        .success,
    ).toBe(true);
    expect(
      ChatMessageSchema.safeParse(aChatMessage({ text: "", deleted: false }))
        .success,
    ).toBe(false);
  });
});

describe("the WebSocket protocol", () => {
  const room = "202608:CMSC131:0303";

  it("parses every client frame", () => {
    const frames = [
      { type: "hello", protocol: 1, rooms: [room, "202608:CMSC131"] },
      {
        type: "history",
        req: "r1",
        room,
        before: null,
        limit: 50,
      },
      {
        type: "send",
        req: "r2",
        room,
        text: "anyone at office hours?",
        replyTo: null,
      },
      { type: "edit", req: "r3", room, id: "msg_fixture_01", text: "fixed" },
      { type: "delete", req: "r4", room, id: "msg_fixture_01" },
      {
        type: "react",
        req: "r5",
        room,
        id: "msg_fixture_01",
        reaction: "✅",
        on: true,
      },
      { type: "typing", room },
      { type: "read", room, upTo: "msg_fixture_01" },
    ];
    for (const frame of frames)
      expect(ChatClientFrameSchema.parse(frame)).toEqual(frame);
  });

  it("is strict about what clients send", () => {
    for (const bad of [
      { type: "typing", room, extra: true },
      { type: "send", req: "r2", room, text: "", replyTo: null },
      {
        type: "history",
        req: "r1",
        room,
        before: null,
        limit: CHAT_PAGE_MAX + 1,
      },
      { type: "hello", protocol: 1, rooms: [] },
      {
        type: "react",
        req: "r5",
        room,
        id: "msg_fixture_01",
        reaction: "heart",
        on: true,
      },
      { type: "send", req: "has space", room, text: "hi", replyTo: null },
      // Threads are gone (protocol 5): a history frame names no thread.
      {
        type: "history",
        req: "r1",
        room,
        thread: null,
        before: null,
        limit: 50,
      },
      { type: "moderation", room, id: "msg_fixture_01" },
    ])
      expect(ChatClientFrameSchema.safeParse(bad).success).toBe(false);
  });

  it("parses every server frame, and tolerates fields a newer server adds", () => {
    const message = aChatMessage();
    const frames = [
      {
        type: "welcome",
        protocol: 1,
        you: aChatAuthor(),
        rooms: [{ room, members: 14, unread: 4, writable: true }],
      },
      {
        type: "page",
        req: "r1",
        room,
        messages: [message],
        more: false,
      },
      {
        type: "ack",
        req: "r2",
        message: aChatMessage({
          moderation: { state: "held", reason: "checking" },
        }),
      },
      { type: "ack", req: "r4", message: null },
      { type: "error", req: "r2", code: "slow-down", retryAfter: 30 },
      { type: "error", req: null, code: "bad-frame", retryAfter: null },
      { type: "message", message },
      { type: "deleted", room, id: message.id },
      {
        type: "reactions",
        room,
        id: message.id,
        reactions: { "✅": ["noorh"] },
      },
      {
        type: "moderation",
        room,
        id: message.id,
        moderation: { state: "removed" },
      },
      // The help line's cue, to its author only.
      {
        type: "moderation",
        room,
        id: message.id,
        moderation: { state: "visible" },
        help: true,
      },
      {
        type: "typing",
        room,
        who: { directoryId: "noorh", name: "Noor Haddad" },
      },
    ];
    for (const frame of frames)
      expect(ChatServerFrameSchema.parse(frame)).toEqual(frame);
    expect(
      ChatServerFrameSchema.parse({
        type: "deleted",
        room,
        id: message.id,
        by: "x",
      }),
    ).toEqual({ type: "deleted", room, id: message.id });
    // The cue is only ever `true`: anything else isn't a cue.
    expect(
      ChatServerFrameSchema.safeParse({
        type: "moderation",
        room,
        id: message.id,
        moderation: { state: "visible" },
        help: false,
      }).success,
    ).toBe(false);
  });
});
