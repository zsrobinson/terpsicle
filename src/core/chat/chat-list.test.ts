import { describe, expect, it } from "vitest";
import {
  aCourse,
  aPlan,
  aPlanCourse,
  aSavedCourse,
  aSection,
  FIXTURE_NOW,
  fixtureTermId,
} from "~/fixtures";
import {
  type ChatUnreadRoom,
  type Course,
  courseRoomId,
  professorRoomId,
  sectionRoomId,
} from "../schema";
import {
  chatList,
  chatListCourseCodes,
  chatListUnread,
  latestRoom,
} from "./chat-list";

const cmsc351 = aCourse({
  code: "CMSC351",
  sections: [
    aSection({ code: "0101", instructors: ["Ada Brandt"] }),
    aSection({ code: "0201", instructors: ["Lee Moss"] }),
  ],
});
const musc130 = aCourse({ code: "MUSC130", sections: [aSection()] });
const engl101 = aCourse({ code: "ENGL101", sections: [aSection()] });
const courses = new Map<string, Course>([
  ["CMSC351", cmsc351],
  ["MUSC130", musc130],
  ["ENGL101", engl101],
]);

const plan = aPlan({
  courses: [
    aPlanCourse({ courseCode: "CMSC351", sectionCode: "0101" }),
    aSavedCourse("MUSC130"),
  ],
});

const unreadRow = (
  room: string,
  unread: number,
  muted = false,
): ChatUnreadRoom => ({
  room,
  courseCode: room.split(":")[1] ?? "",
  lastSeq: unread + 1,
  unread,
  lastMessageAt: FIXTURE_NOW,
  muted,
});

describe("chatList", () => {
  it("lists your plan's rooms widest first, then courses you follow", () => {
    const list = chatList({
      termId: fixtureTermId,
      mainPlan: plan,
      follows: ["ENGL101"],
      unread: [],
      courses,
    });
    expect(list.map((c) => [c.courseCode, c.reason])).toEqual([
      ["CMSC351", "plan"],
      ["MUSC130", "saved"],
      ["ENGL101", "following"],
    ]);
    expect(list[0]?.rooms.map((r) => r.room.id)).toEqual([
      courseRoomId(fixtureTermId, "CMSC351"),
      professorRoomId(fixtureTermId, "CMSC351", ["Ada Brandt"]),
      sectionRoomId(fixtureTermId, "CMSC351", "0101"),
    ]);
    expect(list[1]?.rooms.map((r) => r.room.id)).toEqual([
      courseRoomId(fixtureTermId, "MUSC130"),
    ]);
  });

  it("lists only rooms that are yours: never another section's or professor's", () => {
    const [cmsc] = chatList({
      termId: fixtureTermId,
      mainPlan: plan,
      follows: [],
      unread: [],
      courses,
    });
    const ids = cmsc?.rooms.map((r) => r.room.id) ?? [];
    expect(ids).not.toContain(sectionRoomId(fixtureTermId, "CMSC351", "0201"));
    expect(ids).not.toContain(
      professorRoomId(fixtureTermId, "CMSC351", ["Lee Moss"]),
    );
  });

  it("keeps the course you're looking at in the list, last, until you join or leave", () => {
    const list = chatList({
      termId: fixtureTermId,
      mainPlan: plan,
      follows: [],
      unread: [],
      courses,
      viewing: "ENGL101",
    });
    expect(list.map((c) => [c.courseCode, c.reason])).toEqual([
      ["CMSC351", "plan"],
      ["MUSC130", "saved"],
      ["ENGL101", "viewing"],
    ]);
    expect(list[2]?.rooms.map((r) => r.room.id)).toEqual([
      courseRoomId(fixtureTermId, "ENGL101"),
    ]);
    // Already yours: it stays where it was, for the reason it was.
    const again = chatList({
      termId: fixtureTermId,
      mainPlan: plan,
      follows: [],
      unread: [],
      courses,
      viewing: "CMSC351",
    });
    expect(again.map((c) => c.reason)).toEqual(["plan", "saved"]);
  });

  it("counts unread messages, leaving muted rooms out of the total", () => {
    const list = chatList({
      termId: fixtureTermId,
      mainPlan: plan,
      follows: [],
      unread: [
        unreadRow(courseRoomId(fixtureTermId, "CMSC351"), 4, true),
        unreadRow(sectionRoomId(fixtureTermId, "CMSC351", "0101"), 2),
        // Followed on another device: it has messages, so it's listed.
        unreadRow(courseRoomId(fixtureTermId, "ENGL101"), 1),
      ],
      courses,
    });
    expect(list[0]?.rooms.map((r) => [r.unread, r.muted])).toEqual([
      [4, true],
      [0, false],
      [2, false],
    ]);
    expect(list[0]?.unread).toBe(2);
    expect(list.map((c) => c.courseCode)).toEqual([
      "CMSC351",
      "MUSC130",
      "ENGL101",
    ]);
    expect(chatListUnread(list)).toBe(3);
  });

  it("marks a room muted here at once, messages or not, over the last unread answer", () => {
    const list = chatList({
      termId: fixtureTermId,
      mainPlan: plan,
      follows: [],
      unread: [unreadRow(courseRoomId(fixtureTermId, "CMSC351"), 4, true)],
      courses,
      mutes: {
        [courseRoomId(fixtureTermId, "CMSC351")]: false,
        [sectionRoomId(fixtureTermId, "CMSC351", "0101")]: true,
      },
    });
    expect(list[0]?.rooms.map((r) => r.muted)).toEqual([false, false, true]);
  });

  it("keeps a course whose department hasn't loaded, with no rooms yet", () => {
    const [only] = chatList({
      termId: fixtureTermId,
      mainPlan: null,
      follows: ["HIST200"],
      unread: [],
      courses,
    });
    expect(only).toMatchObject({
      courseCode: "HIST200",
      course: null,
      rooms: [],
    });
  });

  it("ignores a main schedule from another term", () => {
    expect(
      chatList({
        termId: "202608",
        mainPlan: plan,
        follows: [],
        unread: [],
        courses,
      }),
    ).toEqual([]);
  });

  it("names every course the list needs", () => {
    expect(
      chatListCourseCodes({
        termId: fixtureTermId,
        mainPlan: plan,
        follows: ["ENGL101", "CMSC351"],
        unread: [unreadRow(courseRoomId(fixtureTermId, "HIST200"), 1)],
      }),
    ).toEqual(["CMSC351", "MUSC130", "ENGL101", "HIST200"]);
  });
});

describe("latestRoom", () => {
  const at = (room: string, lastMessageAt: string, muted = false) => ({
    ...unreadRow(room, 0, muted),
    lastMessageAt,
  });
  const cmscCourse = courseRoomId(fixtureTermId, "CMSC351");
  const cmscSection = sectionRoomId(fixtureTermId, "CMSC351", "0101");
  const musc = courseRoomId(fixtureTermId, "MUSC130");
  const list = (unread: ChatUnreadRoom[]) =>
    chatList({
      termId: fixtureTermId,
      mainPlan: plan,
      follows: [],
      unread,
      courses,
    });

  it("opens the room you were last in while it's still yours", () => {
    const rooms = list([at(musc, "2026-09-02T12:00:00.000Z")]);
    expect(latestRoom(rooms, cmscSection)).toBe(cmscSection);
  });

  it("otherwise opens the room with the newest message you haven't muted", () => {
    const rooms = list([
      at(cmscCourse, "2026-09-01T12:00:00.000Z"),
      at(cmscSection, "2026-09-03T12:00:00.000Z", true),
      at(musc, "2026-09-02T12:00:00.000Z"),
    ]);
    expect(latestRoom(rooms, courseRoomId(fixtureTermId, "HIST200"))).toBe(
      musc,
    );
  });

  it("otherwise opens your first room, and nothing with no rooms", () => {
    expect(latestRoom(list([]), null)).toBe(cmscCourse);
    expect(latestRoom([], null)).toBeNull();
  });
});
