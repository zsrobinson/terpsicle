import { cn } from "cn";
import { Ellipsis, Flag, Pencil, Trash2 } from "lucide-react";
import { type ComponentProps, type ReactNode, useState } from "react";
import { termLabel } from "~/core/catalog/terms";
import { reviewStanding } from "~/core/reviews";
import type { MyReview, PublicReview } from "~/core/schema";
import { formatMonthYear } from "~/core/time/format";
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuSeparator,
} from "~/ui/action-menu";
import { Badge } from "~/ui/badge";
import { Button } from "~/ui/button";
import { ListRow, RowList } from "~/ui/list-row";
import { PhraseLine, WrappingPhrase } from "~/ui/phrase-line";
import { useDeleteReview } from "./delete-review";
import type { ReviewsLevel } from "./level";
import { Stars } from "./rating";
import { ReportPopup } from "./report-popup";
import { useReviews } from "./reviews-store";
import { useDemo } from "./site";

// One review, as a row of a list (`ReviewRows`), whose hairlines the kit
// draws. Anonymous (V2 §7.5): what a reader gets has no author, so there's
// nothing to show; the author alone sees "Yours" on their own. The words
// are plain text, never HTML: React escapes them, and line breaks stay as
// typed. Three parts, each set once for every review, at a page of words'
// sizes (docs/RULES.md §4): who or what it's about, with when and its ⋯ at
// the right (16px medium); the stars and what the reviewer said about the
// class (14px, muted); then the words, 16/24, the long-form step. What you
// can do to a review is in its ⋯, so a page of them is only reading.

/**
 * Reviews, a row each: the kit's divided list, its hairline from the words'
 * edge, with no hover (a review isn't one thing to press). Its rows' words
 * sit on the page's column, the list pulled out by the rows' padding.
 */
export function ReviewRows({
  className,
  children,
  ...rest
}: ComponentProps<"ul"> & { children: ReactNode }) {
  return (
    <RowList
      as="ul"
      divided
      glide={false}
      className={cn("-mx-2", className)}
      {...(rest as ComponentProps<"div">)}
    >
      {children}
    </RowList>
  );
}

/** Any review's row, ours, PlanetTerp's or your own. */
export function ReviewRow({
  id,
  source,
  about,
  course,
  when,
  menu,
  rating,
  facts,
  body,
  detail,
}: {
  id: string;
  source?: "planetterp";
  /** Who it's about, where a list mixes instructors. */
  about?: ReactNode;
  /** What it's about, where a list mixes courses. */
  course?: string | null;
  when: ReactNode;
  /** Its ⋯. */
  menu?: ReactNode;
  rating: number;
  /** After the stars, each its own bit of text: the term, the grade. */
  facts: readonly ReactNode[];
  body: string;
  /** Under the words: what a held review is waiting for. */
  detail?: string | null;
}) {
  const named = Boolean(about || course);
  const meta = (
    // As wide as its line, so where the facts go depends on the room there
    // is and not on how long one review's facts are.
    <div className="flex w-full min-w-0 flex-wrap items-start gap-x-3 gap-y-1 text-muted text-sm">
      <Stars rating={rating} size={14} className="h-5 shrink-0" />
      {named ? null : <SampleBadge id={id} />}
      {/* Clipped at its left, where a wrapped line's "·" stands. Beside the
          stars while there's room for a fact; at large text, under them. */}
      <span className="min-w-0 flex-1 basis-40 overflow-x-clip">
        <PhraseLine phrases={facts.filter(Boolean)} />
      </span>
    </div>
  );
  return (
    // The date stays inside the article (not the row's trail): the article
    // is the whole review.
    <ListRow as="li" align="start" className="mx-0 py-3">
      <article
        className="flex min-w-0 flex-1 flex-col gap-1.5"
        data-review={id}
        data-source={source}
      >
        {/* The date goes under the name where large text would run them
            into each other. */}
        <div className="flex min-w-0 flex-wrap items-start gap-x-3">
          <div className="flex min-w-0 flex-1 basis-32 flex-col gap-1">
            {named ? (
              <p className="flex flex-wrap items-baseline gap-x-2 font-medium text-base text-fg">
                {about}
                {course ? <span className="ident">{course}</span> : null}
                <SampleBadge id={id} />
              </p>
            ) : (
              <div className="flex min-h-6 items-center">{meta}</div>
            )}
          </div>
          <div className="flex h-6 shrink-0 items-center gap-1 text-muted text-sm">
            <span className="tnum">{when}</span>
            {menu}
          </div>
        </div>
        {named ? meta : null}
        <p
          className="max-w-prose whitespace-pre-line break-words text-pretty text-base text-fg"
          data-private
        >
          {body}
        </p>
        {detail ? <p className="text-muted text-sm">{detail}</p> : null}
      </article>
    </ListRow>
  );
}

/** A review's ⋯, at the end of its first line. */
function ReviewMenu({ children }: { children: ReactNode }) {
  return (
    <ActionMenu
      title="This review"
      tooltip="More"
      align="end"
      trigger={
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="More for this review"
          className="-mr-1.5 text-muted"
        >
          <Ellipsis aria-hidden="true" />
        </Button>
      }
    >
      {children}
    </ActionMenu>
  );
}

/** "Fall 2025", "Got an A-": what the author chose to say. */
function contextFacts(review: {
  termId: string | null;
  grade: string | null;
}): string[] {
  return [
    ...(review.termId ? [termLabel(review.termId)] : []),
    ...(review.grade ? [gradeWords(review.grade)] : []),
  ];
}

/** "Expected an A-", PlanetTerp's question, for its reviews. */
export function expectedWords(grade: string): string {
  if (grade === "W") return "Expected to withdraw";
  if (grade === "P") return "Expected to pass";
  return `Expected ${/^[AF]/.test(grade) ? "an" : "a"} ${grade}`;
}

function gradeWords(grade: string): string {
  if (grade === "W") return "Withdrew";
  if (grade === "P") return "Passed";
  return `Got ${/^[AF]/.test(grade) ? "an" : "a"} ${grade}`;
}

/**
 * The demo's mark on a review nobody wrote, beside what's read first: the
 * name it's under, or its stars. The instructors are real, so a picture of
 * one row has to say it's a sample too.
 */
export function SampleBadge({ id }: { id: string }) {
  return useDemo()?.isSample(id) ? (
    <Badge className="text-fg">Sample</Badge>
  ) : null;
}

export function ReviewCard({
  review,
  own,
  level,
  showCourse,
  onEdit,
  about,
}: {
  review: PublicReview;
  /** Yours, from reviews/mine, when you wrote it. */
  own: MyReview | null;
  level: ReviewsLevel;
  showCourse: boolean;
  /** Left out where the page can't hold the form: Edit is on the instructor's page. */
  onEdit?: (review: MyReview) => void;
  /** Who it's about, where a list mixes instructors ("Ada Brandt"). */
  about?: ReactNode;
}) {
  const reported = useReviews((s) => s.reported[review.id] === true);
  const [reporting, setReporting] = useState(false);
  if (reported)
    return (
      <ListRow as="li" className="mx-0 py-3">
        <article className="text-base text-muted">
          You reported this review. Thanks: a moderator will look at it.
        </article>
      </ListRow>
    );
  return (
    <>
      <ReviewRow
        id={review.id}
        about={about}
        course={showCourse ? review.course : null}
        rating={review.rating}
        facts={[
          ...(own ? [<OwnMark key="own">Yours</OwnMark>] : []),
          ...contextFacts(review),
          ...(review.edited ? ["Edited"] : []),
        ]}
        when={
          // A month, never the day (§7.5): the day would help tell who wrote it.
          <time dateTime={review.createdMonth}>
            {formatMonthYear(review.createdMonth)}
          </time>
        }
        menu={
          own ? (
            <OwnMenu own={own} level={level} onEdit={onEdit} />
          ) : level !== "off" ? (
            <ReviewMenu>
              <ActionMenuItem
                icon={<Flag aria-hidden="true" />}
                onSelect={() => setReporting(true)}
              >
                Report
              </ActionMenuItem>
            </ReviewMenu>
          ) : undefined
        }
        body={review.body}
        detail={own ? reviewStanding(own).detail : null}
      />
      {reporting ? (
        <ReportPopup reviewId={review.id} onClose={() => setReporting(false)} />
      ) : null}
    </>
  );
}

function OwnMark({ children }: { children: ReactNode }) {
  return <span className="font-medium text-fg">{children}</span>;
}

/**
 * Your review, with where it stands. One readers can't see (waiting, not
 * posted, or hidden after reports) says so: only you get this row.
 */
export function OwnReviewCard({
  review,
  level,
  showCourse,
  onEdit,
  about,
}: {
  review: MyReview;
  level: ReviewsLevel;
  showCourse: boolean;
  onEdit: (review: MyReview) => void;
  /** Who and what it's about, on the list of all of yours. */
  about?: ReactNode;
}) {
  const standing = reviewStanding(review);
  return (
    <ReviewRow
      id={review.id}
      about={about}
      course={showCourse ? review.course : null}
      rating={review.rating}
      facts={[
        <OwnMark key="standing">{standing.label}</OwnMark>,
        ...(review.status !== "published"
          ? [
              <WrappingPhrase key="private">
                Only you can see this
              </WrappingPhrase>,
            ]
          : []),
        ...contextFacts(review),
      ]}
      when={
        <time dateTime={review.createdAt.slice(0, 7)}>
          {formatMonthYear(review.createdAt.slice(0, 7))}
        </time>
      }
      menu={<OwnMenu own={review} level={level} onEdit={onEdit} />}
      body={review.body}
      detail={standing.detail}
    />
  );
}

/** Edit and Delete, while each can be done. */
function OwnMenu({
  own,
  level,
  onEdit,
}: {
  own: MyReview;
  level: ReviewsLevel;
  onEdit?: (review: MyReview) => void;
}) {
  const remove = useDeleteReview();
  const edits = level === "on" && reviewStanding(own).editable && onEdit;
  if (level !== "on" && level !== "read") return null;
  return (
    <ReviewMenu>
      {edits ? (
        <>
          <ActionMenuItem
            icon={<Pencil aria-hidden="true" />}
            onSelect={() => edits(own)}
          >
            Edit
          </ActionMenuItem>
          <ActionMenuSeparator />
        </>
      ) : null}
      <ActionMenuItem
        variant="destructive"
        icon={<Trash2 aria-hidden="true" />}
        onSelect={() => remove(own.id)}
      >
        Delete
      </ActionMenuItem>
    </ReviewMenu>
  );
}
