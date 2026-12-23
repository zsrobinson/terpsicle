import type { ChatAuthor } from "../schema";
import { peopleNames } from "./joins";
import type { Room } from "./rooms";

// A room's start: what it's for, who's in it, and something to say. It's
// what most rooms show first, since most have nobody's words in them yet.

/**
 * What a room is for, in a sentence: "This room is for everyone in
 * CMSC131.", "This room is for section 0303 (MWF 11am · IRB 0324)."
 */
export function roomForWords(room: Room): string {
  switch (room.kind) {
    case "course":
      return `This room is for everyone in ${room.courseCode}.`;
    case "professor":
      // The room's name, inside a sentence: "Sadeghian's sections".
      return `This room is for ${room.name.replace(/Sections$/, "sections")} of ${room.courseCode}.`;
    case "section": {
      const facts = room.detail ? ` (${room.detail})` : "";
      return `This room is for section ${room.sectionCodes[0] ?? ""}${facts}.`;
    }
  }
}

/**
 * "Maya, Sam and 3 others are here": your classmates in it, you
 * aside. Null when it's only you, or nobody.
 */
export function classmatesWords(
  people: readonly ChatAuthor[],
  you: string | null,
): string | null {
  const others = people.filter((p) => p.directoryId !== you);
  if (others.length === 0) return null;
  return `${peopleNames(others)} ${others.length === 1 ? "is" : "are"} here`;
}

/**
 * How many people are in a room: the count its socket opened with, or the
 * people who've joined since, whichever is more. The socket says it once,
 * and joins are asked for again as you come back to the room.
 */
export function peopleInRoom(
  members: number,
  joined: readonly ChatAuthor[],
): number {
  return Math.max(members, new Set(joined.map((p) => p.directoryId)).size);
}

/**
 * First messages to pick from in a room nobody's written in. Each is too
 * short for the spam guard to call a repeat (`CROSS_ROOM.minRepeatChars`),
 * so saying hi in all four of your classes goes through.
 */
export const ROOM_STARTERS = ["Hi, everyone!", "Study group, anyone?"] as const;
