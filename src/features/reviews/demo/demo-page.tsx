import { cn } from "cn";
import { useEffect, useRef, useState } from "react";
import {
  IntegrationLabel,
  VIEW_LINK,
} from "~/components/brand/integration-label";
import { CourseCode } from "~/components/course-code";
import { termLabel } from "~/core/catalog/terms";
import {
  filterReviews,
  gradeTerms,
  pickGrades,
  taughtIn,
} from "~/core/reviews";
import {
  type MyReview,
  type ReviewsDemoRating,
  ReviewsDemoRatingSchema,
  type ReviewsDemoSearch,
} from "~/core/schema";
import { SiteHeader, StayingBar } from "~/features/site/site-page";
import { useMediaQuery } from "~/hooks/use-media-query";
import { initAnalytics } from "~/lib/analytics";
import { crossLinkClicked } from "~/lib/cross-link";
import { Button } from "~/ui/button";
import { EmptyState } from "~/ui/empty-state";
import { BackLink, PAGE_EYEBROW, PageHeader } from "~/ui/page-header";
import { PageSection } from "~/ui/page-section";
import { ProductPage } from "~/ui/product-page";
import { SegmentedControl } from "~/ui/segmented-control";
import { Sheet } from "~/ui/sheet";
import { SplitLayout } from "~/ui/split-layout";
import { undoToast } from "~/ui/toast";
import { GradeChart, GradeWords } from "../grade-chart";
import { OwnReviewCard, ReviewCard, ReviewRows } from "../review-card";
import { ReviewFilter, ReviewsTitle, SortControl } from "../reviews-section";
import { COURSE, REPORT_NOWHERE, SAMPLE } from "./course";
import { SAMPLE_REVIEWS, SAMPLE_YOURS } from "./data/samples";
import { CourseSide, InstructorSide, WriteSide } from "./side";

// /reviews/demo (docs/decisions.md, "A demo of Reviews at /reviews/demo"):
// what PlanetTerp does for a course, in Terpsicle's frame. The course is the
// page; an instructor, and the review form, open in the narrow column (a
// sheet where there's one column), so the course never leaves. Its numbers
// were recorded once (scripts/record-reviews-demo.ts), its reviews are
// samples, and nothing on it is sent or saved: what's open and filtered is
// the address, and the rest is this component's state.

/** Changes the address: a filter in place, or a step you can go Back from. */
export type SetDemoSearch = (
  change: Partial<ReviewsDemoSearch>,
  options?: { push?: boolean },
) => void;

const COURSE_REVIEWS = SAMPLE_REVIEWS.filter((r) => r.course === COURSE.code);

const RATING_WORDS: Record<ReviewsDemoRating, string> = {
  high: "4 stars and up",
  middle: "3 to 3.5 stars",
  low: "Under 3 stars",
};

/** Below two columns, what opens beside the course is a sheet over it. */
const ONE_COLUMN = "(max-width: 1023.98px)";

/** What's open beside the course. */
export type Side =
  | { kind: "course" }
  | { kind: "instructor"; slug: string }
  | { kind: "write"; about: string | null; editing: MyReview | null };

function sideOf(search: ReviewsDemoSearch): Side {
  const known = (slug: string | undefined) =>
    COURSE.instructors.some((i) => i.slug === slug) ? (slug ?? null) : null;
  if (search.write !== undefined) {
    const editing = SAMPLE_YOURS.find((r) => r.id === search.write) ?? null;
    return { kind: "write", about: known(search.write), editing };
  }
  const slug = known(search.open);
  return slug ? { kind: "instructor", slug } : { kind: "course" };
}

const sideKey = (side: Side) =>
  side.kind === "instructor"
    ? side.slug
    : side.kind === "write"
      ? `write ${side.editing?.id ?? side.about ?? ""}`
      : "course";

/** What the sheet is called, its heading's words. */
const sideName = (side: Side) =>
  side.kind === "instructor"
    ? COURSE.instructors.find((i) => i.slug === side.slug)?.name
    : side.kind === "write" && side.editing
      ? "Edit your review"
      : "Write a review";

export function ReviewsDemoPage({
  search,
  onSearch,
}: {
  search: ReviewsDemoSearch;
  onSearch: SetDemoSearch;
}) {
  useEffect(() => {
    void initAnalytics();
  }, []);
  const oneColumn = useMediaQuery(ONE_COLUMN);
  const side = sideOf(search);
  const key = sideKey(side);
  const isOpen = side.kind !== "course";
  // The sheet keeps what it showed while it slides away.
  const [last, setLast] = useState<Side>(side);
  if (isOpen && sideKey(last) !== key) setLast(side);

  // What opened it takes focus back once it shuts: the very control where
  // it's still there (a review's name), else the narrow column's row for it,
  // drawn again by then. A sheet hands focus back itself.
  const narrow = useRef<HTMLDivElement>(null);
  const opener = useRef<{ control: Element | null; opens: string } | null>(
    null,
  );
  const wasOpen = useRef(isOpen);
  useEffect(() => {
    if (oneColumn) return;
    if (wasOpen.current && !isOpen && opener.current) {
      const { control, opens } = opener.current;
      const back = control?.isConnected
        ? control
        : narrow.current?.querySelector(`[data-opens="${opens}"]`);
      if (back instanceof HTMLElement) back.focus({ preventScroll: true });
      opener.current = null;
    }
    wasOpen.current = isOpen;
    // Another part starts from its top.
    if (key) narrow.current?.scrollTo?.({ top: 0 });
  }, [oneColumn, isOpen, key]);
  const opensFrom = (opens: string) => {
    if (!isOpen) opener.current = { control: document.activeElement, opens };
  };

  const openInstructor = (slug: string) => {
    opensFrom(slug);
    onSearch({ open: slug, write: undefined }, { push: true });
  };
  const write = (about: string) => {
    opensFrom("write");
    onSearch({ write: about }, { push: true });
  };
  const close = () => onSearch({ open: undefined, write: undefined });

  /** The open part, wherever it's drawn. */
  const opened = (shown: Side) =>
    shown.kind === "instructor" ? (
      <InstructorSide
        key={shown.slug}
        slug={shown.slug}
        onBack={close}
        onWrite={() => write(shown.slug)}
      />
    ) : shown.kind === "write" ? (
      <WriteSide
        key={sideKey(shown)}
        about={shown.about}
        editing={shown.editing}
        back={
          COURSE.instructors.find((i) => i.slug === search.open)?.name ?? null
        }
        onBack={() => onSearch({ write: undefined })}
      />
    ) : null;

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-fg md:bg-chrome">
      <StayingBar>
        <SiteHeader />
      </StayingBar>
      <ProductPage width="wide" footer>
        <div className="flex flex-col gap-1 lg:flex-row lg:items-center lg:gap-4">
          <BackLink label="Reviews" to="/reviews" className="shrink-0" />
          <p className="text-pretty text-muted text-sm">
            A demo of what Reviews could look like here. The numbers are
            PlanetTerp's, the reviews are samples, and nothing is saved.
          </p>
        </div>
        <SplitLayout
          size="reading"
          top={
            <>
              <CourseHeader />
              <Grades search={search} onSearch={onSearch} />
            </>
          }
          main={
            <Reviews
              search={search}
              onSearch={onSearch}
              onOpen={openInstructor}
              onEdit={(review) => write(review.id)}
            />
          }
          sideProps={{
            "aria-label": `More about ${COURSE.code}`,
            role: "region",
          }}
          side={
            <div
              ref={narrow}
              data-demo-side={side.kind}
              className={cn(
                !oneColumn &&
                  isOpen && [
                    // Its own scroll beside the page's, from the bar down,
                    // so opening someone from a review far down shows them.
                    "lg:sticky lg:top-14 lg:-mx-4 lg:max-h-[calc(100dvh-var(--spacing)*18)] lg:overflow-y-auto lg:overscroll-contain lg:px-4 lg:pb-4",
                  ],
              )}
            >
              {isOpen && !oneColumn ? (
                opened(side)
              ) : (
                <CourseSide
                  onOpen={openInstructor}
                  onWrite={() => write("1")}
                />
              )}
            </div>
          }
        />
      </ProductPage>
      <Sheet
        open={oneColumn && isOpen}
        aria-label={sideName(isOpen ? side : last)}
        onOpenChange={(next) => {
          if (!next) close();
        }}
      >
        <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pt-2 pb-6">
          {opened(isOpen ? side : last)}
        </div>
      </Sheet>
    </div>
  );
}

function CourseHeader() {
  return (
    <PageHeader
      size="reading"
      title={
        <span className="block">
          <span className={cn(PAGE_EYEBROW, "ident mb-1")}>{COURSE.code}</span>{" "}
          {COURSE.title}
        </span>
      }
      status={
        <>
          {COURSE.credits} credits ·{" "}
          <CourseCode
            code={COURSE.code}
            onClick={() => crossLinkClicked("reviews", "schedule")}
            className={cn(VIEW_LINK, "hit max-md:min-h-0")}
          >
            <IntegrationLabel product="schedule" />
          </CourseCode>
        </>
      }
    />
  );
}

/** A menu's note beside who didn't teach it when, or when they didn't. */
const DIDNT_TEACH = "didn't teach";

/** Whose grades, and when: the same two filters narrow the reviews below. */
function Grades({
  search,
  onSearch,
}: {
  search: ReviewsDemoSearch;
  onSearch: SetDemoSearch;
}) {
  const all = pickGrades(COURSE, null, null);
  const pick = pickGrades(
    COURSE,
    search.instructor ?? null,
    search.term ?? null,
  );
  const narrowed = pick.instructor !== null || pick.term !== null;
  const who = COURSE.instructors.find((i) => i.slug === pick.instructor);
  const what = [who?.name, pick.term ? termLabel(pick.term) : null]
    .filter(Boolean)
    .join(", ");
  return (
    <PageSection size="reading" title="Grades">
      <div className="flex items-center gap-2 max-sm:*:min-w-0 max-sm:*:flex-1">
        <ReviewFilter
          label="Instructor"
          all="All instructors"
          value={pick.instructor}
          options={COURSE.instructors.map((i) => ({
            value: i.slug,
            label: i.name,
            note:
              pick.term && !taughtIn(COURSE, i.slug, pick.term)
                ? DIDNT_TEACH
                : undefined,
          }))}
          // The term stays: one they didn't teach in says so below.
          onPick={(slug) =>
            onSearch({
              instructor: slug ?? undefined,
              term: pick.term ?? undefined,
            })
          }
        />
        <ReviewFilter
          label="Term"
          all="All terms"
          value={pick.term}
          options={gradeTerms(COURSE).map((id) => ({
            value: id,
            label: termLabel(id),
            note:
              pick.instructor && !taughtIn(COURSE, pick.instructor, id)
                ? DIDNT_TEACH
                : undefined,
          }))}
          // As above, the other way: the instructor stays.
          onPick={(term) =>
            onSearch({
              term: term ?? undefined,
              instructor: pick.instructor ?? undefined,
            })
          }
        />
      </div>
      <GradeChart
        counts={pick.counts}
        everyone={narrowed ? all.counts : null}
        caption={`Grades in ${COURSE.code}${what ? `, ${what}` : ""}`}
        empty={
          !pick.taught && who && pick.term ? (
            <>
              <p className="text-pretty text-sm">
                {who.name} didn't teach this in {termLabel(pick.term)}.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onSearch({ term: undefined })}
              >
                All terms
              </Button>
            </>
          ) : null
        }
      />
      <GradeWords
        counts={pick.counts}
        ticks={narrowed ? `Everyone in ${COURSE.code}, all terms` : null}
      >
        {/* What a filter changes is one short line at any width, so the
            rest never moves. */}
        {pick.term
          ? `in ${termLabel(pick.term)}`
          : `over ${pick.terms} semester${pick.terms === 1 ? "" : "s"}`}
        <span className="block">
          PlanetTerp's grades
          {COURSE.gradesThrough
            ? ` through ${termLabel(COURSE.gradesThrough)}`
            : ""}
          . Percentages are of everyone, and the average leaves out W{"\u00a0"}
          and{"\u00a0"}Other.
        </span>
      </GradeWords>
    </PageSection>
  );
}

function Reviews({
  search,
  onSearch,
  onOpen,
  onEdit,
}: {
  search: ReviewsDemoSearch;
  onSearch: SetDemoSearch;
  onOpen: (slug: string) => void;
  onEdit: (review: MyReview) => void;
}) {
  const yours = search.yours !== undefined;
  const [deleted, setDeleted] = useState<ReadonlySet<string>>(new Set());
  const mine = SAMPLE_YOURS.filter((r) => !deleted.has(r.id));
  const pick = pickGrades(
    COURSE,
    search.instructor ?? null,
    search.term ?? null,
  );
  const shown = filterReviews(COURSE_REVIEWS, {
    ...pick,
    rating: search.rating ?? null,
    sort: search.sort ?? "latest",
  });
  const remove = (review: MyReview) => {
    setDeleted((ids) => new Set(ids).add(review.id));
    undoToast({
      id: `demo-delete-${review.id}`,
      message: "Review deleted",
      tooltip: "Put it back",
      onUndo: () =>
        setDeleted((ids) => new Set([...ids].filter((id) => id !== review.id))),
    });
  };
  return (
    <PageSection
      size="reading"
      title={<ReviewsTitle count={yours ? mine.length : shown.length} />}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          label="Whose reviews"
          options={[
            { value: "everyone", label: "Everyone's" },
            { value: "yours", label: "Yours" },
          ]}
          value={yours ? "yours" : "everyone"}
          onValueChange={(value) =>
            onSearch({ yours: value === "yours" ? "1" : undefined })
          }
        />
        {yours ? null : (
          <div className="flex items-center gap-2 max-sm:w-full max-sm:*:min-w-0 max-sm:*:flex-1">
            <ReviewFilter
              label="Rating"
              all="Any rating"
              value={search.rating ?? null}
              options={ReviewsDemoRatingSchema.options.map((r) => ({
                value: r,
                label: RATING_WORDS[r],
              }))}
              onPick={(rating) =>
                onSearch({
                  rating: ReviewsDemoRatingSchema.optional()
                    .catch(undefined)
                    .parse(rating ?? undefined),
                })
              }
            />
            <SortControl sort={search.sort ?? "latest"} />
          </div>
        )}
      </div>
      {yours ? (
        mine.length > 0 ? (
          <ReviewRows aria-label="Your reviews">
            {mine.map((r) => (
              <OwnReviewCard
                key={r.id}
                review={r}
                level="on"
                showCourse
                about={r.instructorName}
                tag={SAMPLE}
                onEdit={onEdit}
                onDelete={remove}
              />
            ))}
          </ReviewRows>
        ) : (
          <EmptyState
            headingLevel={3}
            title="No reviews of yours"
            line="What you write shows here, with where it stands."
            className="py-8"
          />
        )
      ) : shown.length > 0 ? (
        <ReviewRows aria-label="Reviews">
          {shown.map((r) => (
            <ReviewCard
              key={r.id}
              review={r}
              own={null}
              level="on"
              showCourse={false}
              tag={SAMPLE}
              onReport={REPORT_NOWHERE}
              about={
                <button
                  type="button"
                  data-opens={r.instructorId}
                  onClick={() => onOpen(r.instructorId)}
                  className="hit hover:underline"
                >
                  {COURSE.instructors.find((i) => i.slug === r.instructorId)
                    ?.name ?? "An instructor"}
                </button>
              }
            />
          ))}
        </ReviewRows>
      ) : (
        <EmptyState
          headingLevel={3}
          title="No sample reviews match"
          line="Try another instructor, term or rating."
          secondary={{
            label: "Clear filters",
            onClick: () =>
              onSearch({
                instructor: undefined,
                term: undefined,
                rating: undefined,
              }),
          }}
          className="py-8"
        />
      )}
    </PageSection>
  );
}
