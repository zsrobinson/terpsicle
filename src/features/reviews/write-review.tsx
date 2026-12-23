import { useNavigate } from "@tanstack/react-router";
import { PenLine } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { lazySurface } from "~/components/lazy-surface";
import { termLabel } from "~/core/catalog/terms";
import {
  type ClassTaken,
  reviewedHere,
  reviewedKey,
  reviewStanding,
  type TookHere,
  tookHere,
} from "~/core/reviews";
import {
  type CourseCode,
  type InstructorId,
  instructorNameKey,
  type MyReview,
} from "~/core/schema";
import { formatMonthYear } from "~/core/time/format";
import { Button } from "~/ui/button";
import type { ReviewSubject } from "./composer";
import { useAccountView, useReviewsLevel } from "./level";
import { useMine } from "./reviews-section";
import { useDemo } from "./site";
import { useUnsentReview } from "./unsent";
import { useClassesTaken, useMineSettled } from "./your-classes";

// "Write a review" on a course's or an instructor's page (V2 §7.4): one
// button under the rating, and a line saying what we know from your plans:
// that you took this class, and with whom; that you've reviewed it, when
// the button edits yours; or, knowing neither, who sees what you write. The
// button is there from the first paint and its line keeps two lines' room,
// empty until it's known which it says (owner, 2026-09-30: never a
// stranger's words first).

const Composer = lazySurface(
  () => import("./composer").then((m) => m.Composer),
  "The review form",
);

/** What the form is open on: a new review, or one of yours. */
export type Writing = MyReview | "new";

/** What the page knows about you and this class. */
export function useYourTake({
  course,
  instructor = null,
  taught,
}: {
  course: CourseCode | null;
  instructor?: { id: InstructorId | null; name: string } | null;
  /** An instructor's page: every course they've taught. */
  taught?: ReadonlySet<CourseCode>;
}): {
  took: TookHere | null;
  reviewed: MyReview | null;
  /** This device's plans have been read. */
  ready: boolean;
} {
  // A sample "yours" isn't something you did, so no line here says you did.
  const demo = useDemo();
  const mine = useMine().filter((r) => !demo?.isSample(r.id));
  const taken: ClassTaken[] | null = useClassesTaken();
  const done = new Set(
    mine
      .filter((r) => r.status !== "rejected")
      .map((r) => reviewedKey(r.course, r.reviewedName)),
  );
  return {
    took: taken
      ? tookHere(
          taken,
          { course, instructorName: instructor?.name ?? null, taught },
          done,
        )
      : null,
    reviewed:
      instructor && instructor.id === null
        ? null
        : reviewedHere(mine, { instructorId: instructor?.id ?? null, course }),
    ready: taken !== null,
  };
}

/** The course and the instructor a page has settled, never its plans' guess. */
const settledBy = ({ courses, instructors }: ReviewSubject) => [
  courses.length === 1 ? courses[0] : "",
  instructors.length === 1 ? instructorNameKey(instructors[0]?.name ?? "") : "",
];

/**
 * The page's review form: `open` it on a new review or one of yours, and
 * draw `popup` anywhere. What's typed is kept if it closes or you leave
 * the page (./unsent).
 */
export function useWriting(
  subject: ReviewSubject,
  /** `?write`: the address asks for the form. */
  asked: boolean,
  /** What your plans say is in `subject`: the form starts from it. */
  ready: boolean,
): { open: (writing: Writing) => void; popup: ReactNode } {
  const [writing, setWriting] = useState<Writing | null>(asked ? "new" : null);
  const demo = useDemo() !== null;
  const [draft, setDraft] = useUnsentReview(
    [demo ? "demo" : "", ...settledBy(subject)].join("\n"),
  );
  const navigate = useNavigate();
  const level = useReviewsLevel();
  // After the page is up, not with it: a press then has nothing to wait for.
  useEffect(() => {
    void Composer.preload();
  }, []);
  const close = () => {
    setWriting(null);
    // The address stops asking, so a reload is only the page.
    if (asked)
      void navigate({
        to: ".",
        search: (s: Record<string, unknown>) => ({ ...s, write: undefined }),
        replace: true,
        resetScroll: false,
      });
  };
  return {
    open: setWriting,
    popup:
      writing === null || level !== "on" || !ready ? null : (
        <Composer
          subject={subject}
          editing={writing === "new" ? null : writing}
          draft={draft}
          onDraft={setDraft}
          onClose={close}
          open
          onOpenChange={close}
        />
      ),
  };
}

export function WriteReview({
  took,
  reviewed,
  ready,
  who,
  onWrite,
}: {
  took: TookHere | null;
  reviewed: MyReview | null;
  /** This device's plans have been read. */
  ready: boolean;
  /** An instructor's page: their name, to ask whether a class was theirs. */
  who?: string;
  onWrite: (writing: Writing) => void;
}) {
  const level = useReviewsLevel();
  const view = useAccountView();
  const settled = useMineSettled();
  if (level === "off" || level === "read") return null;
  const known =
    ready && (view === "signed-out" || (view === "signed-in" && settled));
  const standing = !took && reviewed ? reviewStanding(reviewed) : null;
  const edits = reviewed !== null && standing?.editable === true;
  return (
    <section
      aria-label="Your review"
      data-your-review={
        !known ? "waiting" : took ? "took" : reviewed ? "reviewed" : "ask"
      }
      // On a phone its button sits on the rating's line, its words under both
      // (./rating's `RatingAndWrite`).
      className="flex flex-col items-start gap-2 max-lg:contents"
    >
      <Button
        size="lg"
        variant={edits ? "outline" : "default"}
        onClick={() => onWrite(edits ? reviewed : "new")}
      >
        <PenLine aria-hidden="true" />
        {edits ? "Edit your review" : "Write a review"}
      </Button>
      <p className="min-h-10 w-full text-pretty text-muted text-sm">
        {!known ? null : took ? (
          tookWords(took, who)
        ) : reviewed && standing ? (
          <>
            You reviewed {who ? null : `${reviewed.instructorName} in `}
            {who ? <span className="ident">{reviewed.course}</span> : null}
            {who ? " in " : null}
            {formatMonthYear(reviewed.createdAt.slice(0, 7))}. {standing.label}.
          </>
        ) : (
          "It helps the next student decide. Readers won't see who wrote it."
        )}
      </p>
    </section>
  );
}

/**
 * What your plans say about a class of yours. They may know the course but
 * not who taught it (a transcript's term): then it asks, never claims.
 */
function tookWords(took: TookHere, who: string | undefined): ReactNode {
  const course = <span className="ident">{took.course}</span>;
  const term = termLabel(took.termId);
  if (took.instructor !== null)
    return who ? (
      <>
        You took {course} with them in {term}. How did it go?
      </>
    ) : (
      <>
        You took it with {took.instructor} in {term}. How did it go?
      </>
    );
  return who ? (
    <>
      You took {course} in {term}. Was it with them?
    </>
  ) : (
    <>You took it in {term}. How did it go?</>
  );
}
