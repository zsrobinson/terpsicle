import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { peopleWords } from "~/core/chat";
import { EVERYONE_SLUG } from "~/core/chat/room-paths";
import { type CourseCode, courseRoomId, type TermId } from "~/core/schema";
import { useAccount } from "~/features/auth/account-store";
import { buttonVariants } from "~/ui/button";
import { WithTooltip } from "~/ui/tooltip";
import { roomMembersQuery } from "./queries";

// The way into a course's chat from the scheduler's course details
// (V2.md §8.2): "Join CMSC351 chat · 42 people", or, for a course in the
// plan you're looking at, whose rooms are yours already, "View CMSC351
// chat". Loaded on demand, and only while Chat is on, so the scheduler's
// first load doesn't carry it. Signed out, the link leads to Chat's sign-in
// moment and back.

export function CourseChatEntry({
  termId,
  courseCode,
  inPlan = false,
}: {
  termId: TermId;
  courseCode: CourseCode;
  /** In the plan on screen: its rooms come with it, so it's View, not Join. */
  inPlan?: boolean;
}) {
  const signedIn = useAccount((s) => s.status === "signed-in");
  // The course room's head count, shared with its room's "@" list.
  const people = useQuery({
    ...roomMembersQuery({
      id: courseRoomId(termId, courseCode),
      termId,
      courseCode,
    }),
    enabled: signedIn,
    select: (m) => m.total,
  }).data;

  const label = `${inPlan ? "View" : "Join"} ${courseCode} chat`;
  return (
    <WithTooltip label={`Talk with the people in ${courseCode}`}>
      <Link
        to="/chat/$course/$room"
        params={{ course: courseCode, room: EVERYONE_SLUG }}
        search={inPlan ? {} : { join: 1 }}
        // Merged, or the base's clear border wins over the outline's.
        className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
      >
        <IntegrationLabel product="chat">{label}</IntegrationLabel>
        {signedIn && people ? (
          <span className="tnum font-normal text-muted">
            · {peopleWords(people)}
          </span>
        ) : null}
      </Link>
    </WithTooltip>
  );
}
