import { type ChatLocation, roomLocation } from "~/core/chat/room-paths";
import type { ChatMessageId, CourseCode, RoomId, TermId } from "~/core/schema";

// Moving around Chat: the list is `/chat` and a room `/chat/<COURSE>/<room>`
// (~/core/chat/room-paths). The page reads where it is as a `ChatView` and
// moves by room id, which the route turns into a path.

/** Where the page is, as its link says it. */
export type ChatView = ChatLocation;

/** Where to go: a room by its id, and a message to show in it. Nothing is the list. */
export type ChatTarget = {
  readonly course?: CourseCode;
  readonly room?: RoomId;
  readonly message?: ChatMessageId;
  readonly join?: 1;
  /** The past term being read, which every link in it keeps naming. */
  readonly term?: TermId;
};

export type ChatGo = (
  next: ChatTarget,
  options?: { replace?: boolean },
) => void;

/** A target as a link's location. */
export function targetLocation(target: ChatTarget): ChatLocation {
  const term = target.term ? { term: target.term } : {};
  if (target.room)
    return {
      ...roomLocation(target.room, target.message ?? null),
      ...(target.join ? { join: target.join } : {}),
      ...term,
    };
  return target.course
    ? {
        course: target.course,
        ...(target.join ? { join: target.join } : {}),
        ...term,
      }
    : term;
}
