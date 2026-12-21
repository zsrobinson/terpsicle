import { cn } from "cn";
import { Pencil, Trash2 } from "lucide-react";
import { type ComponentProps, type ReactNode, useState } from "react";
import { termLabel } from "~/core/catalog/terms";
import { reviewStanding } from "~/core/reviews";
import type { MyReview, PublicReview } from "~/core/schema";
import { formatMonthYear } from "~/core/time/format";
import { Button } from "~/ui/button";
import { ListRow, RowList } from "~/ui/list-row";
import { WithTooltip } from "~/ui/tooltip";
import { deleteWithUndo } from "./delete-review";
import type { ReviewsLevel } from "./level";
import { Stars } from "./rating";
import {
  ReportFields,
  ReportForm,
  ReportToggle,
  type SendReport,
} from "./report-button";
import { useReviews } from "./reviews-store";

// One review, as a row of a list (`ReviewRows`), whose hairlines the kit
// draws. Anonymous (V2 §7.5): what a reader gets has no author, so there's
// nothing to show; the author alone sees "Yours" on their own. The words
// are plain text, never HTML: React escapes them, and line breaks stay as
// typed. Three parts, each set once for every review, at a page of words'
// sizes (docs/RULES.md §4): a name line (who or what it's about, 16px
// medium), a meta line (the stars, what the reviewer said about the class,
// when, where from: 14px, muted), then the words, 16/24, the long-form
// step.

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

/**
 * A review's row: 20px from the next, words to words, the kit's 4px gap
 * and hairline in the middle.
 */
export const REVIEW_ROW = "mx-0 py-2";
/** The line over the words: the stars, the term, the grade, the month. */
export const REVIEW_META =
  "flex flex-wrap items-center gap-x-3 gap-y-1 text-muted text-sm";
/** The words themselves: the long-form step. */
export const REVIEW_BODY =
  "mt-1 whitespace-pre-line break-words text-pretty text-base text-fg";

/**
 * Who or what a review is about, where its list mixes them: the instructor
 * by name, the course by its code.
 */
export function ReviewNameLine({
  about,
  course,
  tag,
}: {
  about?: ReactNode;
  course: string | null;
  /** A word saying what kind of review it is ("Sample"). */
  tag?: ReactNode;
}) {
  if (!about && !course && !tag) return null;
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 font-medium text-base text-fg">
      {about}
      {course ? <span className="ident">{course}</span> : null}
      {tag}
    </p>
  );
}

/** "Took it Fall 2025 · Got an A-": what the author chose to say. */
function contextWords(review: {
  termId: string | null;
  grade: string | null;
}): string | null {
  const parts = [
    review.termId ? `Took it ${termLabel(review.termId)}` : null,
    review.grade ? gradeWords(review.grade) : null,
  ].filter((p) => p !== null);
  return parts.length > 0 ? parts.join(" · ") : null;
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

export function ReviewCard({
  review,
  own,
  level,
  showCourse,
  onEdit,
  about,
  tag,
  onReport,
}: {
  review: PublicReview;
  /** Yours, from reviews/mine, when you wrote it. */
  own: MyReview | null;
  level: ReviewsLevel;
  showCourse: boolean;
  /** Left out where the page can't hold the form: Edit is on the instructor's page. */
  onEdit?: (review: MyReview) => void;
  /** Who it's about, where a list mixes instructors ("About Ada Brandt"). */
  about?: ReactNode;
  /** A word by the name saying what kind of review it is ("Sample"). */
  tag?: ReactNode;
  /** Sends a report somewhere of its own, with no sign-in (the demo). */
  onReport?: SendReport;
}) {
  const reported = useReviews((s) => s.reported[review.id] === true);
  const [reporting, setReporting] = useState(false);
  if (reported)
    return (
      <ListRow as="li" className={REVIEW_ROW}>
        <article className="text-base text-muted">
          You reported this review. Thanks: a moderator will look at it.
        </article>
      </ListRow>
    );
  const context = contextWords(review);
  const standing = own ? reviewStanding(own) : null;
  return (
    // The date stays inside the article (not the row's trail): the article
    // is the whole review.
    <ListRow as="li" align="start" className={REVIEW_ROW}>
      <article
        className="flex min-w-0 flex-1 flex-col gap-1"
        data-review={review.id}
      >
        <ReviewNameLine
          about={about}
          course={showCourse ? review.course : null}
          tag={tag}
        />
        <div className={REVIEW_META}>
          <Stars rating={review.rating} size={14} />
          {context ? <span>{context}</span> : null}
          <span className="tnum">
            {/* A month, never the day (§7.5): the day would help tell who wrote it. */}
            <time dateTime={review.createdMonth}>
              {formatMonthYear(review.createdMonth)}
            </time>
            {review.edited ? " · Edited" : ""}
          </span>
        </div>
        <p className={REVIEW_BODY} data-private>
          {review.body}
        </p>
        <div className="-ml-2 flex flex-wrap items-center gap-1">
          {own ? (
            <OwnActions own={own} level={level} onEdit={onEdit} label="Yours" />
          ) : level !== "off" ? (
            <ReportToggle
              open={reporting}
              onToggle={() => setReporting((open) => !open)}
            />
          ) : null}
        </div>
        {reporting && !own && onReport ? (
          <ReportFields onSend={onReport} onDone={() => setReporting(false)} />
        ) : reporting && !own ? (
          <ReportForm reviewId={review.id} onDone={() => setReporting(false)} />
        ) : null}
        {standing?.detail ? (
          <p className="text-muted text-sm">{standing.detail}</p>
        ) : null}
      </article>
    </ListRow>
  );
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
  onDelete,
  about,
  tag,
}: {
  review: MyReview;
  level: ReviewsLevel;
  showCourse: boolean;
  onEdit: (review: MyReview) => void;
  /** Takes it away somewhere of its own (the demo). */
  onDelete?: (review: MyReview) => void;
  /** Who and what it's about, on the list of all of yours. */
  about?: ReactNode;
  /** A word saying what kind of review it is ("Sample"). */
  tag?: ReactNode;
}) {
  const standing = reviewStanding(review);
  const context = contextWords(review);
  const onlyYou = review.status !== "published";
  return (
    <ListRow as="li" align="start" className={REVIEW_ROW}>
      <article
        className="flex min-w-0 flex-1 flex-col gap-1"
        data-review={review.id}
      >
        <ReviewNameLine
          about={about}
          course={showCourse ? review.course : null}
          tag={tag}
        />
        <div className={REVIEW_META}>
          <span className="font-medium text-fg">{standing.label}</span>
          <Stars rating={review.rating} size={14} />
          {context ? <span>{context}</span> : null}
          {onlyYou ? <span>Only you can see this</span> : null}
        </div>
        {review.body ? (
          <p className={REVIEW_BODY} data-private>
            {review.body}
          </p>
        ) : null}
        {standing.detail ? (
          <p className="text-muted text-sm">{standing.detail}</p>
        ) : null}
        <div className="-ml-2 flex flex-wrap items-center gap-1">
          <OwnActions
            own={review}
            level={level}
            onEdit={onEdit}
            onDelete={onDelete}
            label={null}
          />
        </div>
      </article>
    </ListRow>
  );
}

function OwnActions({
  own,
  level,
  onEdit,
  onDelete = (review) => deleteWithUndo(review.id),
  label,
}: {
  own: MyReview;
  level: ReviewsLevel;
  onEdit?: (review: MyReview) => void;
  onDelete?: (review: MyReview) => void;
  label: string | null;
}) {
  const { editable } = reviewStanding(own);
  return (
    <>
      {label ? <span className="mr-1 text-muted text-sm">{label}</span> : null}
      {level === "on" && editable && onEdit ? (
        <WithTooltip label="Change your rating or words">
          <Button variant="ghost" size="row" onClick={() => onEdit(own)}>
            <Pencil size={12} aria-hidden="true" />
            Edit
          </Button>
        </WithTooltip>
      ) : null}
      {level === "on" || level === "read" ? (
        <WithTooltip label="Take it down (you can undo for a few seconds)">
          <Button variant="ghost" size="row" onClick={() => onDelete(own)}>
            <Trash2 size={12} aria-hidden="true" />
            Delete
          </Button>
        </WithTooltip>
      ) : null}
    </>
  );
}
