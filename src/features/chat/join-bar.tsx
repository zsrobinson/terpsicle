import { useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { type ReactNode, useEffect, useState } from "react";
import type { Room } from "~/core/chat";
import type { CourseCode } from "~/core/schema";
import { Button } from "~/ui/button";
import { RADIUS } from "~/ui/radius";
import { changeFollows, useChatHome, useMainPlan } from "./chat-home";
import { followCourse, isFollowChanging } from "./chat-mutations";
import type { RoomJoins } from "./queries";
import { showNote } from "./undo";

// A course room is open to anyone signed in (V2.md §8.2), and only Join
// makes it one of yours: posting doesn't. So until you join you read, and
// this bar sits where you'd write. A course in your main plan is already
// yours. Leave is in the room's Options.

/**
 * Whether you write here or only read. Your schedules' sections give you
 * the other rooms, so only a course's own room waits for Join, unless
 * your main plan has the course. A join is kept per browser: one made, or
 * left, on another device is the server's `following`, followed here too
 * (being in the room's joins isn't enough, since your main plan puts you
 * there). Null until that has come.
 */
export function useJoined(
  room: Room,
  { data, isPending }: { data?: RoomJoins; isPending: boolean },
): boolean | null {
  const { termId, courseCode } = room;
  const followed = useChatHome((s) =>
    (s.follows[termId] ?? []).includes(courseCode),
  );
  const plan = useMainPlan();
  const inPlan =
    plan?.courses.some((c) => c.courseCode === courseCode) ?? false;
  const course = room.kind === "course";
  const client = useQueryClient();
  const following = data?.following ?? null;
  useEffect(() => {
    if (!course || following === null) return;
    if (isFollowChanging(client, { termId, courseCode })) return;
    const here = useChatHome.getState().follows[termId] ?? [];
    if (here.includes(courseCode) === following) return;
    changeFollows(termId, (codes) =>
      following
        ? [...codes, courseCode]
        : codes.filter((c) => c !== courseCode),
    );
    // Only as the answer comes: leaving isn't undone by the one already here.
  }, [client, course, termId, courseCode, following]);
  if (!course || followed || inPlan) return true;
  return isPending ? null : false;
}

/** Joins a course's chat. If it can't, a note says why, with Try again where that can help. */
export async function joinChat(courseCode: CourseCode): Promise<void> {
  const result = await followCourse(courseCode);
  if (result === "too-many")
    showNote(
      "You've joined 100 courses' chats this term. Leave one to join another.",
    );
  else if (result === "other-term")
    showNote(
      `We couldn't join ${courseCode} chat: a new term's started. Reload to see its classes.`,
    );
  else if (result === "failed")
    showNote(`We couldn't join ${courseCode} chat.`, () => {
      void joinChat(courseCode);
    });
}

/** The composer's place in a room you haven't joined, at its height. */
export function JoinBar({
  courseCode,
  label,
  onJoin,
  children,
}: {
  courseCode: CourseCode;
  /** The room, as its list row and composer name it. */
  label: string;
  /** Runs as you press Join, before the composer takes the bar's place. */
  onJoin: () => void;
  /** The line under the composer, which stays (What's allowed). */
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const join = async () => {
    setBusy(true);
    onJoin();
    await joinChat(courseCode);
    setBusy(false);
  };
  return (
    <div className="shrink-0 px-4 pb-[max(--spacing(3),var(--safe-bottom))]">
      <section
        aria-label="Join this room"
        className={cn(
          "flex h-10.5 items-center gap-2 border border-hairline p-1 pl-3 max-md:h-12.5",
          RADIUS.container,
        )}
      >
        <p className="min-w-0 flex-1 truncate text-muted text-sm">
          You're reading <span className="text-fg">{label}</span>
        </p>
        <Button
          // As tall as Send, which takes its place.
          className="max-md:hit max-md:min-h-10"
          busy={busy}
          onClick={() => void join()}
        >
          Join
        </Button>
      </section>
      <div className="mt-1.5 flex min-h-4 items-center gap-3 px-3 text-muted text-xs max-md:min-h-8">
        {children}
      </div>
    </div>
  );
}
