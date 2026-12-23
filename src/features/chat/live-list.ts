import { useEffect, useRef, useState } from "react";
import type { CourseCode, RoomId, TermId } from "~/core/schema";
import { listLive } from "./chat-home";
import { CourseChatSession } from "./session";
import type { SocketLike } from "./socket";

// Chat's sockets, one per course (the owner, 2026-09-29: previews "in
// realtime for chats besides the one that's currently selected"). Each
// course in the list keeps its own open: the `CourseChat` object already
// sends every room's messages to the sockets that read it, and hibernates
// between them, so a course's rooms cost one connection and nothing new on
// the server. The open room reads from its course's, so going from class to
// class connects to nothing, and a room you've been in is as you left it,
// with what came since. While a socket is down, the unread poll asks
// `chat/latest` for that course instead.

/** The open sessions by course, while the page using them is mounted. */
export type CourseSessions = ReadonlyMap<CourseCode, CourseChatSession>;

/**
 * One session per course in `wanted`, following its rooms, opened in
 * `wanted`'s order: a browser connects to one socket at a time.
 */
export function useCourseSessions(
  termId: TermId | null,
  wanted: ReadonlyMap<CourseCode, readonly RoomId[]>,
  open?: (url: string) => SocketLike,
): CourseSessions {
  const live = useRef(new Map<CourseCode, CourseChatSession>());
  const [sessions, setSessions] = useState<CourseSessions>(new Map());
  // A stable key, so the same rooms again change nothing.
  const key = [...wanted]
    .map(([code, rooms]) => `${code}=${rooms.join(",")}`)
    .sort()
    .join(";");

  // biome-ignore lint/correctness/useExhaustiveDependencies: the key says what's wanted
  useEffect(() => {
    let changed = false;
    for (const [code, session] of live.current)
      if (!wanted.has(code) || session.termId !== termId) {
        session.close();
        live.current.delete(code);
        changed = true;
      }
    if (termId)
      for (const [code, rooms] of wanted) {
        const session = live.current.get(code);
        if (session) session.setRooms(rooms);
        else {
          live.current.set(
            code,
            new CourseChatSession({
              termId,
              courseCode: code,
              rooms,
              live: listLive,
              ...(open ? { open } : {}),
            }),
          );
          changed = true;
        }
      }
    if (changed) setSessions(new Map(live.current));
  }, [termId, key, open]);

  useEffect(() => {
    const all = live.current;
    return () => {
      for (const session of all.values()) session.close();
      all.clear();
    };
  }, []);
  return sessions;
}
