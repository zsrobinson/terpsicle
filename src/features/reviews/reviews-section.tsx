import { useNavigate, useRouter } from "@tanstack/react-router";
import { cn } from "cn";
import {
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { PanelNote } from "~/components/panel";
import { termLabel } from "~/core/catalog/terms";
import { BAND_WORDS, mergeReviews } from "~/core/reviews";
import type {
  CourseCode,
  InstructorId,
  MyReview,
  PageReviews,
  PlanetTerpCursor,
  PlanetTerpReview,
  TermId,
} from "~/core/schema";
import {
  REVIEW_BANDS,
  REVIEW_SORTS,
  type ReviewBand,
  type ReviewSort,
  ReviewSortSchema,
} from "~/core/schema";
import { Button } from "~/ui/button";
import { InlineError } from "~/ui/inline-error";
import { PageSection } from "~/ui/page-section";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/ui/select";
import { forgetPageReviews } from "./data";
import { PAGE_NOTE } from "./frame";
import { type ReviewsLevel, useReviewsLevel, useSignedIn } from "./level";
import { PlanetTerpReviewCard } from "./planetterp-review";
import { OwnReviewCard, ReviewCard, ReviewRows } from "./review-card";
import { reviewsClient, useReviews } from "./reviews-store";

// A page's reviews: ours and PlanetTerp's as one list, each of PlanetTerp's
// marked as theirs (V2 §7.6), in the order `?sort=` asks (owner, 2026-09-29:
// "sortable, both by rating highest/lowest and latest/oldest"). The route's
// loader read the first of them in that order, so each order is a page the
// server renders; "Show more" reads on through PlanetTerp's. Yours that
// aren't up yet come first, with where each stands. Its three filters sit on
// one line under the title: who or which course, the rating, the order.

/** Your reviews (reviews/mine), loaded once when you're signed in. */
export function useMine(): MyReview[] {
  const signedIn = useSignedIn();
  const level = useReviewsLevel();
  const mine = useReviews((s) => s.mine);
  const loadMine = useReviews((s) => s.loadMine);
  useEffect(() => {
    if (
      signedIn === true &&
      level !== "off" &&
      level !== "loading" &&
      mine.status === "idle"
    )
      void loadMine();
  }, [signedIn, level, mine.status, loadMine]);
  return signedIn === true && mine.status === "ready" ? mine.reviews : [];
}

/** Items not waiting out a delete's Undo. */
function useVisible<T extends { id: string }>(items: readonly T[]): T[] {
  const deleting = useReviews((s) => s.deleting);
  return useMemo(() => items.filter((r) => !deleting[r.id]), [items, deleting]);
}

/**
 * After you write, edit or delete a review here, the page reads its
 * reviews again (its loader, through `reviews/page`).
 */
function useReloadOnChange(): void {
  const router = useRouter();
  const changes = useReviews((s) => s.changes);
  const seen = useRef(changes);
  useEffect(() => {
    if (changes === seen.current) return;
    seen.current = changes;
    forgetPageReviews();
    void router.invalidate();
  }, [changes, router]);
}

/** More of PlanetTerp's, a page at a time, after the loader's first. */
function useMorePlanetTerp(
  reviews: PageReviews,
  query: {
    instructorId: InstructorId | null;
    course: CourseCode | null;
    sort: ReviewSort;
    rating?: ReviewBand;
  },
) {
  const [more, setMore] = useState<PlanetTerpReview[]>([]);
  const [next, setNext] = useState<PlanetTerpCursor | null>(reviews.next);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  // New loader data (another course or order, or after a write) starts over.
  const current = useRef(reviews);
  useEffect(() => {
    current.current = reviews;
    setMore([]);
    setNext(reviews.next);
    setState("idle");
  }, [reviews]);
  const loadMore = async () => {
    if (!next || state === "loading") return;
    setState("loading");
    try {
      const page = await reviewsClient().reviews.planetTerp({
        ...query,
        cursor: next,
      });
      // The list it was asked for is gone.
      if (current.current !== reviews) return;
      setMore((m) => [...m, ...page.reviews]);
      setNext(page.next);
      setState("idle");
    } catch {
      if (current.current === reviews) setState("error");
    }
  };
  return {
    planetTerp: useMemo(
      () => [...reviews.planetTerp, ...more],
      [reviews.planetTerp, more],
    ),
    next,
    state,
    loadMore,
  };
}

/** The list itself: ours and PlanetTerp's, then "Show more". */
function ReviewList({
  reviews,
  query,
  sort = "latest",
  rating,
  level,
  showCourse,
  about,
  onEdit,
  empty,
}: {
  reviews: PageReviews;
  query: { instructorId: InstructorId | null; course: CourseCode | null };
  /** The loader's order; "Show more" asks for the same. */
  sort?: ReviewSort;
  rating?: ReviewBand;
  level: ReviewsLevel;
  showCourse: boolean;
  /** Who each is about, where a list mixes instructors. */
  about?: (instructorId: InstructorId) => ReactNode;
  onEdit?: (review: MyReview) => void;
  /** What to say when there are none. */
  empty: ReactNode;
}) {
  const mine = useMine();
  const ownById = new Map(mine.map((r) => [r.id, r]));
  const ours = useVisible(reviews.terpsicle ?? []);
  const more = useMorePlanetTerp(reviews, {
    ...query,
    sort,
    ...(rating ? { rating } : {}),
  });
  const shown = mergeReviews(ours, more.planetTerp, more.next === null, sort);
  if (shown.length === 0)
    return <PanelNote className={PAGE_NOTE}>{empty}</PanelNote>;
  return (
    <div className="flex flex-col gap-3">
      <ReviewRows>
        {shown.map((r) =>
          r.source === "terpsicle" ? (
            <ReviewCard
              key={r.review.id}
              review={r.review}
              own={ownById.get(r.review.id) ?? null}
              level={level}
              showCourse={showCourse}
              onEdit={onEdit}
              about={about?.(r.review.instructorId)}
            />
          ) : (
            <PlanetTerpReviewCard
              key={r.review.id}
              review={r.review}
              showCourse={showCourse}
              about={about?.(r.review.instructorId)}
            />
          ),
        )}
      </ReviewRows>
      {more.state === "error" ? (
        <InlineError
          message="Couldn't load more reviews. Check your connection."
          onRetry={() => void more.loadMore()}
        />
      ) : more.next ? (
        <Button
          variant="outline"
          className="w-fit"
          disabled={more.state === "loading"}
          onClick={() => void more.loadMore()}
        >
          {more.state === "loading" ? "Loading…" : "Show more"}
        </Button>
      ) : null}
    </div>
  );
}

/** A page's reviews: the title, its filters, then the list. */
export function ReviewsSection({
  instructorId,
  course,
  reviews,
  count,
  sort,
  rating,
  filter,
  about,
  nobody,
  onEdit,
}: {
  /** Only this instructor's; null on a course's page. */
  instructorId: InstructorId | null;
  /** Only this course's; null for all of an instructor's. */
  course: CourseCode | null;
  reviews: PageReviews;
  /** How many there are in all, when known. */
  count: number | null;
  sort: ReviewSort;
  /** `?rating=`: only the ones in this band. */
  rating?: ReviewBand;
  /** The page's own filter: its instructors, or their courses. */
  filter?: ReactNode;
  /** Who each is about, where the list mixes instructors. */
  about?: (instructorId: InstructorId) => ReactNode;
  /** Said with no reviews at all. */
  nobody: ReactNode;
  onEdit: (review: MyReview) => void;
}) {
  const level = useReviewsLevel();
  const mine = useVisible(useMine());
  useReloadOnChange();
  const own = mine.filter(
    (r) =>
      // Someone we have no id for: yours of them has one, given on sending.
      (instructorId !== null || course !== null) &&
      (instructorId === null || r.instructorId === instructorId) &&
      (course === null || r.course === course),
  );
  // Filtered to a rating, the page is only what readers see at it.
  const waiting = rating ? [] : own.filter((r) => r.status !== "published");
  // With none to pick between, there's nothing to filter or put in order.
  const any =
    rating !== undefined ||
    (reviews.terpsicle?.length ?? 0) + reviews.planetTerp.length > 0;
  return (
    <PageSection
      size="reading"
      title={<ReviewsTitle count={rating ? null : count} course={course} />}
    >
      {any || filter ? (
        <div className={FILTER_ROW}>
          {filter}
          {any ? (
            <>
              <RatingFilter rating={rating} />
              <SortControl sort={sort} />
            </>
          ) : null}
        </div>
      ) : null}
      {waiting.length > 0 ? (
        <ReviewRows>
          {waiting.map((r) => (
            <OwnReviewCard
              key={r.id}
              review={r}
              level={level}
              showCourse={course === null}
              onEdit={onEdit}
              about={about?.(r.instructorId)}
            />
          ))}
        </ReviewRows>
      ) : null}
      <ReviewList
        reviews={reviews}
        query={{ instructorId, course }}
        sort={sort}
        rating={rating}
        level={level}
        showCourse={course === null}
        about={about}
        onEdit={onEdit}
        empty={
          rating
            ? `No reviews rated ${BAND_WORDS[rating].toLowerCase()}.`
            : // Yours may be right above, held: it isn't the first "yet".
              waiting.length > 0
              ? "No one else's yet."
              : nobody
        }
      />
    </PageSection>
  );
}

/**
 * "Reviews 142": the count beside the words (owner, 2026-09-29), and the
 * course when an instructor's page shows one, as the grades beside it say.
 */
function ReviewsTitle({
  count,
  course,
}: {
  count: number | null;
  course: CourseCode | null;
}) {
  return (
    <>
      Reviews
      {course ? (
        <span className="sr-only">
          {" "}
          in <span className="ident">{course}</span>
        </span>
      ) : null}
      {count ? (
        <span className="tnum ml-2 font-normal text-muted">
          {count.toLocaleString("en-US")}
        </span>
      ) : null}
    </>
  );
}

const SORT_WORDS: Record<ReviewSort, string> = {
  latest: "Latest first",
  oldest: "Oldest first",
  highest: "Highest rated",
  lowest: "Lowest rated",
};

/**
 * The filters' one line, the order at its right end. On a phone, two lines:
 * the page's own filter across, then the rating and the order side by side.
 */
const FILTER_ROW =
  "flex flex-wrap items-center gap-2 max-sm:grid max-sm:grid-cols-2 max-sm:*:min-w-0 max-sm:*:first:col-span-2 sm:*:last:ml-auto";

/** What each filter changes in the address: the same page, read another way. */
function useSearchParam(key: "sort" | "rating" | "term") {
  const navigate = useNavigate();
  return (value: string | undefined) =>
    void navigate({
      to: ".",
      search: (s: Record<string, unknown>) => ({ ...s, [key]: value }),
      replace: true,
      resetScroll: false,
    });
}

/**
 * The reviews' order. Each order is its own address (`?sort=`, absent for
 * latest), which the server renders, so a shared link keeps its order.
 */
function SortControl({ sort }: { sort: ReviewSort }) {
  const change = useSearchParam("sort");
  return (
    <FilterSelect
      label="Sort reviews"
      value={sort}
      options={REVIEW_SORTS.map((s) => ({ value: s, label: SORT_WORDS[s] }))}
      onPick={(value) => {
        const next = ReviewSortSchema.parse(value);
        change(next === "latest" ? undefined : next);
      }}
      className="w-36"
    />
  );
}

/** Only the good ones, only the bad ones: `?rating=`. */
function RatingFilter({ rating }: { rating: ReviewBand | undefined }) {
  const change = useSearchParam("rating");
  return (
    <FilterSelect
      label="Rating"
      value={rating ?? ALL}
      options={[
        { value: ALL, label: "Any rating" },
        ...REVIEW_BANDS.map((b) => ({ value: b, label: BAND_WORDS[b] })),
      ]}
      onPick={(value) => change(value === ALL ? undefined : value)}
      className="w-38"
    />
  );
}

/** One term's grades, or every term's: `?term=`. */
export function TermFilter({
  term,
  terms,
}: {
  term: TermId | null;
  terms: readonly TermId[];
}) {
  const change = useSearchParam("term");
  return (
    <FilterSelect
      label="Grades from"
      value={term ?? ALL}
      options={[
        { value: ALL, label: "All terms" },
        ...terms.map((t) => ({ value: t, label: termLabel(t) })),
      ]}
      onPick={(value) => change(value === ALL ? undefined : value)}
      className="w-34"
    />
  );
}

/**
 * The page's own filter, first in the line (owner, 2026-09-30): a course on
 * an instructor's page ("All courses" or one of theirs, filtering the
 * reviews and the grades beside them), or an instructor on a course's page,
 * which opens their page in this course. Each pick is an address.
 */
export function ReviewFilter({
  label,
  all,
  value,
  options,
  onPick,
}: {
  /** Read out: "Course", "Instructor". */
  label: string;
  /** The first choice: "All courses", "All instructors". */
  all: string;
  /** The picked option's value; null for `all`. */
  value: string | null;
  options: readonly FilterOption[];
  onPick: (value: string | null) => void;
}) {
  return (
    <FilterSelect
      label={label}
      value={value ?? ALL}
      options={[{ value: ALL, label: all }, ...options]}
      onPick={(picked) => onPick(picked === ALL ? null : picked)}
      className="w-44"
    />
  );
}

interface FilterOption {
  value: string;
  label: string;
  ident?: boolean;
}

/** One picker of the line: the kit's select, its label read out. */
function FilterSelect({
  label,
  value,
  options,
  onPick,
  className,
}: {
  label: string;
  value: string;
  options: readonly FilterOption[];
  onPick: (value: string) => void;
  className?: string;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Select
        value={value}
        onValueChange={(picked) => {
          if (picked !== null) onPick(String(picked));
        }}
      >
        <SelectTrigger id={id} className={cn(className, "max-sm:w-full")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="max-h-80">
          {options.map((o) => (
            <SelectItem
              key={o.value}
              value={o.value}
              className={o.ident ? "ident" : undefined}
            >
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** A filter's "All …" value: no course, term or instructor looks like it. */
const ALL = "all";
