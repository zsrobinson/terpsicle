import { describe, expect, it } from "vitest";
import { aChatAuthor, aCourse } from "~/fixtures";
import { textFingerprint } from "../moderation";
import {
  classmatesWords,
  peopleInRoom,
  ROOM_STARTERS,
  roomForWords,
} from "./room-start";
import { roomsForCourse } from "./rooms";

const tree = roomsForCourse("202608", aCourse());

describe("roomForWords", () => {
  it("says whose room the course room is", () => {
    expect(roomForWords(tree.course)).toBe(
      `This room is for everyone in ${tree.courseCode}.`,
    );
  });

  it("names a professor room by its sections", () => {
    expect(
      roomForWords({
        ...tree.course,
        kind: "professor",
        name: "Sadeghian's Sections",
        courseCode: "CMSC131",
      }),
    ).toBe("This room is for Sadeghian's sections of CMSC131.");
  });

  it("says when and where a section meets, where that's known", () => {
    const section = {
      ...tree.course,
      kind: "section" as const,
      sectionCodes: ["0303"],
    };
    expect(roomForWords({ ...section, detail: "MWF 11am · IRB 0324" })).toBe(
      "This room is for section 0303 (MWF 11am · IRB 0324).",
    );
    expect(roomForWords({ ...section, detail: "" })).toBe(
      "This room is for section 0303.",
    );
  });
});

const [maya, sam, noor, leo] = ["Maya", "Sam", "Noor", "Leo"].map((name) =>
  aChatAuthor({ directoryId: name.toLowerCase(), name: `${name} Lee` }),
) as [
  ReturnType<typeof aChatAuthor>,
  ReturnType<typeof aChatAuthor>,
  ReturnType<typeof aChatAuthor>,
  ReturnType<typeof aChatAuthor>,
];

describe("classmatesWords", () => {
  it("names the first two, and leaves you out", () => {
    expect(classmatesWords([maya], null)).toBe("Maya is here");
    expect(classmatesWords([leo, maya, sam], "leo")).toBe(
      "Maya and Sam are here",
    );
    expect(classmatesWords([maya, sam, noor, leo], null)).toBe(
      "Maya, Sam and 2 others are here",
    );
  });

  it("is nothing when it's only you", () => {
    expect(classmatesWords([maya], "maya")).toBeNull();
    expect(classmatesWords([], "maya")).toBeNull();
  });
});

describe("peopleInRoom", () => {
  it("counts who's joined since the room opened", () => {
    expect(peopleInRoom(1, [maya, sam, noor])).toBe(3);
  });

  it("keeps the opening count, which has people from before joins were kept", () => {
    expect(peopleInRoom(40, [maya, maya, sam])).toBe(40);
  });
});

describe("ROOM_STARTERS", () => {
  it("can be sent in every class: the spam guard never counts them as repeats", () => {
    for (const text of ROOM_STARTERS) expect(textFingerprint(text)).toBeNull();
  });
});
