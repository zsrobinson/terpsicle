import { cn } from "cn";
import { type ReactNode, useEffect, useState } from "react";
import type { Join } from "~/core/chat";
import type { CourseCode } from "~/core/schema";
import { useAccount } from "~/features/auth/account-store";
import { Button } from "~/ui/button";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import { changeFollows, useChatHome, useMainPlan } from "./chat-home";
import { followCourse } from "./chat-mutations";
import { showNote } from "./undo";

// A course room is open to anyone signed in (V2.md §8.2), and only Join
// makes it one of yours: posting doesn't. So until you join you read, and
// this bar sits where you'd write. A course in your main plan is already
// yours. Leave is in the room's Options.

/**
 * Whether the course is yours: from your main plan, or joined. Joins are
 * kept per browser, so one made on another device is read from the room's
 * own joins and kept here too; null until those have come.
 */
export function useJoined(
  courseCode: CourseCode,
  joins: { data?: readonly Join[]; isPending: boolean },
): boolean | null {
  const you = useAccount((s) => s.user?.id ?? null);
  const termId = useChatHome((s) => s.termId);
  const followed = useChatHome((s) =>
    termId ? (s.follows[termId] ?? []).includes(courseCode) : false,
  );
  const plan = useMainPlan();
  const inPlan =
    plan?.courses.some((c) => c.courseCode === courseCode) ?? false;
  const { data } = joins;
  useEffect(() => {
    if (!termId || !data?.some((j) => j.author.directoryId === you)) return;
    changeFollows(termId, (codes) =>
      codes.includes(courseCode) ? [...codes] : [...codes, courseCode],
    );
    // Only as the joins come: leaving isn't undone by the ones already here.
  }, [termId, courseCode, data, you]);
  if (followed || inPlan) return true;
  return joins.isPending ? null : false;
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
    const result = await followCourse(courseCode);
    setBusy(false);
    if (result === "too-many")
      showNote(
        "You've joined 100 courses' chats this term. Leave one to join another.",
      );
    else if (result === "other-term")
      showNote(
        `We couldn't join ${courseCode} chat: a new term's started. Reload to see its classes.`,
      );
    else if (result === "failed")
      showNote(`We couldn't join ${courseCode} chat.`, join);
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
        <WithTooltip label={`Keep ${courseCode}'s course room in your list`}>
          <Button
            // As tall as Send, which takes its place.
            className="max-md:hit max-md:min-h-10"
            disabled={busy}
            onClick={() => void join()}
          >
            Join
          </Button>
        </WithTooltip>
      </section>
      <div className="mt-1.5 flex min-h-4 items-center gap-3 px-3 text-muted text-xs max-md:min-h-8">
        {children}
      </div>
    </div>
  );
}
