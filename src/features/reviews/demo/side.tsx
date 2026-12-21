import { cn } from "cn";
import { PenLine } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { CourseCode } from "~/components/course-code";
import { termLabel } from "~/core/catalog/terms";
import { addGradeCounts, formatGpa, gradeSummary } from "~/core/grades";
import { combineRatings, type ReviewsDemoInstructor } from "~/core/reviews";
import type { MyReview, PublicReview } from "~/core/schema";
import { crossLinkClicked } from "~/lib/cross-link";
import { SAMPLE_REVIEWS } from "~/state/reviews-demo";
import { Button } from "~/ui/button";
import { ListRow, ROW_COVER, RowList } from "~/ui/list-row";
import { BackButton } from "~/ui/page-header";
import { PageSection } from "~/ui/page-section";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/ui/select";
import { WithTooltip } from "~/ui/tooltip";
import { type ReviewFields, ReviewForm } from "../composer";
import { GradeChart, GradeWords } from "../grade-chart";
import { CombinedRatingBadge, RatingSummary } from "../rating";
import { ReviewCard, ReviewRows } from "../review-card";
import { COURSE, REPORT_NOWHERE, SAMPLE } from "./course";

// The demo's narrow column, or its sheet on a phone: the course's rating and
// who's taught it, then, in its place, one instructor or the review form.

const ratingOf = (r: { rating: number | null; reviewCount: number }) =>
  combineRatings([{ source: "planetterp", ...r }]);

const countsOf = (i: ReviewsDemoInstructor) =>
  addGradeCounts(i.courses.map((c) => c.counts));

/** How many instructors show before "Show … more". */
const FIRST = 6;

export function CourseSide({
  onOpen,
  onWrite,
}: {
  onOpen: (slug: string) => void;
  onWrite: () => void;
}) {
  const [all, setAll] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const shown = all ? COURSE.instructors : COURSE.instructors.slice(0, FIRST);
  const more = COURSE.instructors.length - FIRST;
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col items-start gap-4">
        <RatingSummary combined={ratingOf(COURSE)} />
        <WriteButton onClick={onWrite} />
      </div>
      <PageSection size="reading" title="Who's taught it">
        <div ref={list}>
          <RowList as="ul" aria-label="Who's taught it" edge="column" divided>
            {shown.map((i) => {
              const gpa = gradeSummary(countsOf(i)).averageGpa;
              return (
                <ListRow
                  key={i.slug}
                  as="li"
                  secondary={
                    <>
                      {termLabel(i.lastTaught)}
                      {gpa === null ? "" : ` · ${formatGpa(gpa)} GPA`}
                    </>
                  }
                  trail={<CombinedRatingBadge combined={ratingOf(i)} />}
                >
                  <button
                    type="button"
                    data-opens={i.slug}
                    onClick={() => onOpen(i.slug)}
                    className={cn(ROW_COVER, "block w-full truncate text-left")}
                  >
                    {i.name}
                  </button>
                </ListRow>
              );
            })}
          </RowList>
        </div>
        {all ? null : (
          <Button
            variant="ghost"
            className="-ml-3 w-fit text-muted"
            onClick={() => {
              setAll(true);
              // The first one it adds, where the button was.
              requestAnimationFrame(() =>
                list.current
                  ?.querySelectorAll<HTMLElement>("[data-opens]")
                  [FIRST]?.focus({ preventScroll: true }),
              );
            }}
          >
            Show {more} more
          </Button>
        )}
        <p className="text-muted text-sm">
          The term is the latest they've taught it or will. Each GPA is the
          average across all their CMSC courses.
        </p>
      </PageSection>
    </div>
  );
}

function WriteButton({ onClick }: { onClick: () => void }) {
  return (
    <Button size="lg" data-opens="write" onClick={onClick}>
      <PenLine aria-hidden="true" />
      Write a review
    </Button>
  );
}

/** What opens beside the course: its way back, then its name, which takes focus. */
function Opened({
  back,
  backLabel,
  title,
  onBack,
  children,
}: {
  back: ReactNode;
  backLabel: string;
  title: ReactNode;
  onBack: () => void;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Esc from anything in it, as from a popup
    <div
      className="flex flex-col gap-6"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.defaultPrevented) onBack();
      }}
    >
      <div className="flex flex-col gap-2">
        <WithTooltip label={`Back to ${backLabel}`} shortcut="Esc">
          <BackButton onClick={onBack} className="w-fit">
            {back}
          </BackButton>
        </WithTooltip>
        <h2
          ref={heading}
          tabIndex={-1}
          className="emph-title text-lg outline-hidden"
        >
          {title}
        </h2>
      </div>
      {children}
    </div>
  );
}

const COURSE_BACK = <span className="ident">{COURSE.code}</span>;

/** One instructor: their rating, every course of theirs, and their reviews. */
export function InstructorSide({
  slug,
  onBack,
  onWrite,
}: {
  slug: string;
  onBack: () => void;
  onWrite: () => void;
}) {
  const who = COURSE.instructors.find((i) => i.slug === slug);
  if (!who) return null;
  const counts = countsOf(who);
  const reviews = SAMPLE_REVIEWS.filter((r) => r.instructorId === slug);
  return (
    <Opened
      back={COURSE_BACK}
      backLabel={COURSE.code}
      title={who.name}
      onBack={onBack}
    >
      <div className="flex flex-col items-start gap-4">
        <RatingSummary combined={ratingOf(who)} beside={false} />
        <WriteButton onClick={onWrite} />
      </div>
      <PageSection size="reading" headingLevel={3} title="Grades they've given">
        <GradeChart counts={counts} caption={`${who.name}'s grades`} />
        <GradeWords counts={counts}>
          in {who.courses.length} CMSC course
          {who.courses.length === 1 ? "" : "s"}.
        </GradeWords>
      </PageSection>
      <PageSection size="reading" headingLevel={3} title="Courses">
        <RowList as="ul" aria-label="Courses" edge="column">
          {who.courses.map((c) => {
            const { averageGpa, students } = gradeSummary(c.counts);
            return (
              <ListRow
                key={c.code}
                as="li"
                size="panel"
                density="compact"
                trail={
                  <>
                    {students.toLocaleString("en-US")} students
                    {averageGpa === null
                      ? ""
                      : ` · ${formatGpa(averageGpa)} GPA`}
                  </>
                }
              >
                <WithTooltip label="View in Schedule">
                  <CourseCode
                    code={c.code}
                    onClick={() => crossLinkClicked("reviews", "schedule")}
                    className={cn(ROW_COVER, "ident")}
                  >
                    <IntegrationLabel product="schedule">
                      {c.code}
                    </IntegrationLabel>
                  </CourseCode>
                </WithTooltip>
              </ListRow>
            );
          })}
        </RowList>
      </PageSection>
      <PageSection
        size="reading"
        headingLevel={3}
        title={
          <>
            Reviews
            {reviews.length > 0 ? (
              <span className="tnum ml-2 font-normal text-muted">
                {reviews.length}
              </span>
            ) : null}
          </>
        }
      >
        {reviews.length === 0 ? (
          <p className="text-muted text-sm">No sample reviews of them.</p>
        ) : (
          <ReviewRows aria-label={`Reviews of ${who.name}`}>
            {reviews.map((r) => (
              <ReviewCard
                key={r.id}
                review={r}
                own={null}
                level="on"
                showCourse
                tag={SAMPLE}
                onReport={REPORT_NOWHERE}
              />
            ))}
          </ReviewRows>
        )}
      </PageSection>
    </Opened>
  );
}

/** The review form, which saves nothing, then what it'd have posted. */
export function WriteSide({
  about,
  editing,
  back,
  onBack,
}: {
  /** Whose view it was opened from. */
  about: string | null;
  editing: MyReview | null;
  /** The instructor it goes back to; null for the course. */
  back: string | null;
  onBack: () => void;
}) {
  const [who, setWho] = useState<string | null>(editing?.instructorId ?? about);
  const [course, setCourse] = useState<string>(editing?.course ?? COURSE.code);
  const [sent, setSent] = useState<ReviewFields | null>(null);
  const [writing, setWriting] = useState(true);
  const ids = { who: useId(), course: useId() };
  const instructor = COURSE.instructors.find((i) => i.slug === who) ?? null;
  const frame = {
    back: back ?? COURSE_BACK,
    backLabel: back ?? COURSE.code,
    onBack,
  };

  if (!writing && sent && instructor) {
    const preview: PublicReview = {
      id: "demoYourReview00000000",
      course,
      ...sent,
      createdMonth: new Date().toISOString().slice(0, 7),
      edited: editing !== null,
    };
    return (
      <Opened key="sent" {...frame} title="Nothing was saved">
        <p className="-mt-4 text-muted text-sm">
          This is a demo, so your review went nowhere and is gone when you
          leave. Posted for real, it'd read like this, with no name on it.
        </p>
        <ReviewRows aria-label="Your review">
          <ReviewCard
            review={preview}
            own={null}
            level="off"
            showCourse
            about={instructor.name}
          />
        </ReviewRows>
        <div className="flex items-center gap-2">
          <Button onClick={onBack}>Done</Button>
          <Button variant="ghost" onClick={() => setWriting(true)}>
            Keep editing
          </Button>
        </div>
      </Opened>
    );
  }

  return (
    <Opened
      key="form"
      {...frame}
      title={editing ? "Edit your review" : "Write a review"}
    >
      <ReviewForm
        start={sent ?? editing}
        editing={editing !== null}
        policy={false}
        onClose={onBack}
        whoMissing={instructor ? null : "Pick who taught you first."}
        onSend={async (fields) => {
          setSent(fields);
          setWriting(false);
          return null;
        }}
        who={
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-3">
            <Pick
              id={ids.who}
              label="Instructor"
              placeholder="Who taught you?"
              value={who}
              options={COURSE.instructors.map((i) => ({
                value: i.slug,
                label: i.name,
              }))}
              onPick={(slug) => {
                setWho(slug);
                setCourse(COURSE.code);
              }}
              disabled={editing !== null}
            />
            <Pick
              id={ids.course}
              label="Course"
              value={course}
              ident
              options={(
                instructor?.courses.map((c) => c.code) ?? [COURSE.code]
              ).map((code) => ({ value: code, label: code }))}
              onPick={setCourse}
              disabled={editing !== null}
            />
          </div>
        }
      />
    </Opened>
  );
}

function Pick({
  id,
  label,
  placeholder,
  value,
  options,
  onPick,
  ident = false,
  disabled,
}: {
  id: string;
  label: string;
  placeholder?: string;
  value: string | null;
  options: readonly { value: string; label: string }[];
  onPick: (value: string) => void;
  ident?: boolean;
  disabled: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="emph-label text-sm">
        {label}
      </label>
      <Select value={value ?? ""} onValueChange={onPick} disabled={disabled}>
        <SelectTrigger id={id} className={cn("w-full", ident && "ident")}>
          {value === null ? (
            <span className="truncate text-muted">{placeholder}</span>
          ) : (
            <SelectValue />
          )}
        </SelectTrigger>
        <SelectContent className="max-h-72">
          {options.map((o) => (
            <SelectItem
              key={o.value}
              value={o.value}
              className={ident ? "ident" : undefined}
            >
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
