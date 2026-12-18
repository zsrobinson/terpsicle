import { useQuery } from "@tanstack/react-query";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { peopleWords } from "~/core/chat";
import { chatPath } from "~/core/chat/room-paths";
import { type CourseCode, courseRoomId, type TermId } from "~/core/schema";
import { useAccount } from "~/features/auth/account-store";
import { buttonVariants } from "~/ui/button";
import { WithTooltip } from "~/ui/tooltip";
import { roomMembersQuery } from "./queries";

// The way into a course's chat from the scheduler's course details
// (V2.md §8.2), one of its ghost icon buttons: "Join CMSC351 chat", or, for
// a course in the plan you're looking at, whose rooms are yours already,
// "View CMSC351 chat". Loaded on demand, and only while Chat is on, so the scheduler's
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

  const way = `${inPlan ? "View" : "Join"} ${courseCode} chat`;
  const label = signedIn && people ? `${way} · ${peopleWords(people)}` : way;
  return (
    <WithTooltip label={label}>
      <a
        aria-label={label}
        href={chatPath(
          inPlan ? { course: courseCode } : { course: courseCode, join: 1 },
        )}
        className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
      >
        <IntegrationLabel product="chat" iconOnly />
      </a>
    </WithTooltip>
  );
}
