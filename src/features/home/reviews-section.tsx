import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { PenLine, X } from "lucide-react";
import { useMemo } from "react";
import { ClassFacts, ClassName } from "~/components/class-row";
import { courseDept } from "~/core/catalog/plan-diff";
import {
  courseSlug,
  dismissedToReview,
  type InstructorToReview,
  instructorsToReview,
  reviewedKey,
  withToReviewDismissed,
} from "~/core/reviews";
import {
  type InstructorSlug,
  type IsoDate,
  instructorNameKey,
  planetTerpCourseUrl,
  planetTerpUrl,
} from "~/core/schema";
import type { HomeSnapshot } from "~/core/schema/home-snapshot";
import {
  saveSyncedPrefs,
  useAccountPrefsSettled,
  useSyncedPrefs,
} from "~/features/prefs/synced-prefs";
import { Button } from "~/ui/button";
import { ListRow, ROW_COVER } from "~/ui/list-row";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { undoToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";
import { useClassTitles } from "./class-titles";
import type { HomeLocal } from "./local";
import { planetTerpSlugsQuery, reviewedKeysQuery } from "./queries";
import {
  HOME_ROW,
  HOME_ROW_TARGET,
  HomeError,
  HomeList,
  HomeNote,
  HomeSection,
  HomeSkeleton,
  homeLinkClicked,
} from "./section";
import { reservedRows, useRememberRows } from "./snapshot";

// "To review" (docs/PRODUCT-MODEL.md §3, "/home"; owner, 2026-09-28:
// "encourage reviews of professors based on the information we know about
// the user like the courses they're signed up for"), the same list /reviews
// shows (`instructorsToReview`), from each term's main plan: the classes
// you finished. It's always there, since a phone's tab bar has no Reviews
// tab and this is the way in: with nobody left, its title, its link and
// one quiet line. It holds the last visit's rows while it works out who's
// left.
//
// While reviews live on PlanetTerp (docs/decisions.md, "Reviews link out
// to PlanetTerp"), it's the nudge that sends reviews there: each row opens
// that professor's PlanetTerp page (their course's, when PlanetTerp doesn't
// know them), and since we can't tell what you reviewed there, each row has
// its own Dismiss, with Undo. The section's own link still opens `/reviews`,
// as the bar's does ("Reviews is a thin page in the frame"). Otherwise the
// reviews you've written here drop out, and a row opens our review form.

/** Rows shown: the newest terms' first. */
const SHOWN = 3;

/** Who's left to review: null until it's known. Home reads it to lay out. */
export interface ToReview {
  rows: readonly InstructorToReview[] | null;
  reviewed: UseQueryResult<ReadonlySet<string>>;
}

export function useToReview({
  local,
  today,
  outside,
  signedIn,
}: {
  /** Null until the device's plans are read. */
  local: HomeLocal | null;
  today: IsoDate;
  /** Reviews live on PlanetTerp: our pages are off. */
  outside: boolean;
  signedIn: boolean;
}): ToReview {
  const reviewed = useQuery({
    ...reviewedKeysQuery(),
    enabled: !outside && signedIn,
  });
  const dismissed = useDismissedRows(outside);
  // Who to leave out: null until it's known. Signed out, nobody: you
  // haven't written any here.
  const skip = outside
    ? dismissed
    : signedIn
      ? (reviewed.data ?? null)
      : NOBODY;
  const rows = useMemo(() => {
    if (local === null || skip === null) return null;
    // Each term's main plan, the one you took (V2 §5.5), not the drafts:
    // picked inside, the same way /reviews asks for it.
    return instructorsToReview(local.plans, today, skip, local.mainPlans).slice(
      0,
      SHOWN,
    );
  }, [local, today, skip]);
  // The next visit holds as many rows from its first paint.
  useRememberRows("review", rows ? rows.length : null);
  return { rows, reviewed };
}

/** Home's "To review": who's left to review (see `useToReview`), or a line saying nobody is. */
export function ReviewsSection({
  toReview: { rows, reviewed },
  outside,
  snapshot,
}: {
  toReview: ToReview;
  /** Reviews live on PlanetTerp: our pages are off. */
  outside: boolean;
  snapshot: HomeSnapshot;
}) {
  // Where each row goes on PlanetTerp: read once there are rows.
  const people = useMemo(
    () =>
      outside && rows
        ? rows.map((r) => ({ dept: courseDept(r.course), name: r.name }))
        : [],
    [rows, outside],
  );
  const slugs =
    useQuery({ ...planetTerpSlugsQuery(people), enabled: people.length > 0 })
      .data ?? {};

  const titleOf = useClassTitles(rows);

  return (
    <HomeSection
      product="reviews"
      title="To review"
      to="/reviews"
      tooltip={
        outside ? "Search instructors and courses" : "Read and write reviews"
      }
    >
      {rows?.length === 0 ? (
        // A row's height and its gap: the one row held for it while it
        // worked that out.
        <HomeNote className="mb-1">
          Nobody to review. Your instructors show here once a class is over.
        </HomeNote>
      ) : rows !== null ? (
        <HomeList label="Instructors to review">
          {rows.map((r) =>
            outside ? (
              <OutsideRow
                key={reviewedKey(r.course, r.name)}
                r={r}
                title={titleOf(r.course)}
                slug={
                  slugs[`${courseDept(r.course)}:${instructorNameKey(r.name)}`]
                }
              />
            ) : (
              <ReviewRow
                key={reviewedKey(r.course, r.name)}
                r={r}
                title={titleOf(r.course)}
              />
            ),
          )}
        </HomeList>
      ) : !outside && reviewed.isError ? (
        <HomeError
          rows={reservedRows(snapshot, "review")}
          message="Couldn't check which instructors you've reviewed."
          onRetry={() => void reviewed.refetch()}
        />
      ) : !outside && reviewed.fetchStatus === "paused" ? (
        // Asking for ones already written would be worse than waiting.
        <HomeNote>Who's left to review shows when you're back online.</HomeNote>
      ) : (
        <HomeSkeleton
          // Nobody, last time: the note's one row.
          rows={Math.max(1, reservedRows(snapshot, "review"))}
          label="Loading instructors to review"
        />
      )}
    </HomeSection>
  );
}

const NOBODY: ReadonlySet<string> = new Set();

/**
 * A row that opens our review form. Its tooltip is the course's title,
 * whole, where the row cuts it short.
 */
function ReviewRow({
  r,
  title,
}: {
  r: InstructorToReview;
  title: string | null;
}) {
  return (
    <WithTooltip label={title ?? ""} wordless disabled={!title}>
      <ListRow
        as="li"
        className={`${HOME_ROW} relative`}
        {...HOME_ROW_TARGET}
        secondary={
          <ClassFacts termId={r.termId} instructor={r.name} title={title} />
        }
        trail={
          <span className="flex items-center gap-1 font-medium text-fg">
            <PenLine size={14} aria-hidden="true" />
            Review
          </span>
        }
      >
        <Link
          to="/reviews/$slug"
          params={{ slug: courseSlug(r.course) }}
          search={{ write: r.name }}
          onClick={() => homeLinkClicked("reviews")}
          className={ROW_COVER}
        >
          <ClassName course={r.course} instructor={r.name} title={title} />
        </Link>
      </ListRow>
    </WithTooltip>
  );
}

/** One toast for these rows: closing another replaces the last one's Undo. */
const DISMISS_TOAST_ID = "home-to-review";

/** A row that opens their PlanetTerp page, with its own Dismiss. */
function OutsideRow({
  r,
  title,
  slug,
}: {
  r: InstructorToReview;
  title: string | null;
  /** Their PlanetTerp slug; their course's page until it's known, or if never. */
  slug: InstructorSlug | undefined;
}) {
  const key = reviewedKey(r.course, r.name);
  const dismiss = () => {
    void saveSyncedPrefs((p) => withToReviewDismissed(p, key, true));
    undoToast({
      id: DISMISS_TOAST_ID,
      message: `${r.name} is off your list`,
      tooltip: "Put them back",
      onUndo: () =>
        void saveSyncedPrefs((p) => withToReviewDismissed(p, key, false)),
    });
  };
  return (
    <ListRow
      as="li"
      className={`${HOME_ROW} relative`}
      {...HOME_ROW_TARGET}
      secondary={
        <ClassFacts termId={r.termId} instructor={r.name} title={title} />
      }
      trail={
        <span className="flex items-center gap-1 font-medium text-fg">
          <PenLine size={14} aria-hidden="true" />
          Review
          <OutsideArrow />
        </span>
      }
      action={
        <WithTooltip label={`Dismiss ${r.name} in ${r.course}`}>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Dismiss ${r.name} in ${r.course}`}
            onClick={dismiss}
            // Above the row's link, which covers the row.
            className="relative z-10"
          >
            <X aria-hidden="true" />
          </Button>
        </WithTooltip>
      }
    >
      <WithTooltip
        // The title whole, which this row's three things often cut short.
        label={`${title ? `${title}. ` : ""}Review ${r.name} on PlanetTerp, in a new tab`}
      >
        <a
          href={slug ? planetTerpUrl(slug) : planetTerpCourseUrl(r.course)}
          {...OUTSIDE_TAB}
          className={ROW_COVER}
        >
          <ClassName course={r.course} instructor={r.name} title={title} />
          <span className="sr-only"> on PlanetTerp</span>
        </a>
      </WithTooltip>
    </ListRow>
  );
}

/** The rows you've closed; null until the account's prefs are read. */
function useDismissedRows(outside: boolean): ReadonlySet<string> | null {
  const prefs = useSyncedPrefs();
  const settled = useAccountPrefsSettled();
  if (!outside || prefs === null || !settled) return null;
  return dismissedToReview(prefs);
}
