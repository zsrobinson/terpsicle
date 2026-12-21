import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowRight, PenLine } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { courseDept } from "~/core/catalog/plan-diff";
import { termLabel } from "~/core/catalog/terms";
import {
  classesToReview,
  courseSlug,
  instructorSlug,
  reviewedKey,
  reviewStanding,
  reviewsByRecency,
  type TookHere,
} from "~/core/reviews";
import {
  type CourseCode,
  type InstructorId,
  instructorNameKey,
} from "~/core/schema";
import { formatMonthYear } from "~/core/time/format";
import { useAccount } from "~/features/auth/account-store";
import { fourYearCoursesQuery } from "~/features/home/queries";
import { ListRow, ROW_COVER, RowList } from "~/ui/list-row";
import { PageSection } from "~/ui/page-section";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { browserReader, loadPlanetTerp } from "./data";
import { useAccountView, useReviewsLevel, useSignedIn } from "./level";
import { TookSource, useClassesTaken, useMineSettled } from "./review-box";
import { useMine } from "./reviews-section";

// The narrow column of /reviews (owner, 2026-09-29: "a list of recent
// professors you haven't reviewed, and below that a list of ones you
// have"). Your classes, as the review box knows them (src/core/reviews/
// took.ts): the four-year plan's past terms, and Schedule's for terms the
// Schedule of Classes still lists, newest first, each a step from the
// form. A class whose instructor your plans don't name goes to its
// course's page, which asks who. Then your reviews, newest first. Signed
// out, the classes are there to read about; signing in is asked on the page
// you'd review from (owner, 2026-09-30). Quiet bands and notes, never a
// banner.

/** Rows each list shows: the newest first. */
const SHOWN = 6;

interface Row extends TookHere {
  /** Their id, when PlanetTerp's join knows the name. */
  id: InstructorId | null;
}

/**
 * Your classes, with their instructors' ids; `reviewed` leaves out those
 * you've reviewed. Null until it's worked out (or while waiting).
 */
export function useYourClasses(
  reviewed: ReadonlySet<string> | null,
): Row[] | null {
  const taken = useClassesTaken();
  const [rows, setRows] = useState<Row[] | null>(null);
  const keys = reviewed ? [...reviewed].sort().join("|") : null;
  useEffect(() => {
    if (keys === null || taken === null) return;
    let live = true;
    void (async () => {
      const done = new Set(keys ? keys.split("|") : []);
      const found = classesToReview(taken, done).slice(0, SHOWN);
      const reader = await browserReader();
      const withIds = await Promise.all(
        found.map(async (r) => {
          const name = r.instructor;
          if (name === null) return { ...r, id: null };
          const pt = await loadPlanetTerp(reader, r.course.slice(0, 4)).catch(
            () => null,
          );
          return { ...r, id: pt?.dept?.names[instructorNameKey(name)] ?? null };
        }),
      );
      if (live) setRows(withIds);
    })();
    return () => {
      live = false;
    };
  }, [keys, taken]);
  return rows;
}

/**
 * Your classes' titles, from the course index, which has every term's
 * courses, not only this one's. One that hasn't loaded, or that the index
 * doesn't have, isn't there, and its row says the rest.
 */
export function useClassTitles(
  rows: readonly Row[] | null,
): (course: CourseCode) => string | null {
  const depts = useMemo(
    () => [...new Set((rows ?? []).map((r) => courseDept(r.course)))].sort(),
    [rows],
  );
  const { data } = useQuery({
    ...fourYearCoursesQuery(depts),
    enabled: depts.length > 0,
    // A class you've just reviewed leaves the list: the others keep theirs.
    placeholderData: keepPreviousData,
  });
  return (course) => data?.courses.get(course)?.title ?? null;
}

/**
 * A class's main line, one line: who taught you and the course, as Home's
 * "To review" has it; or the course and its title, where your plans don't
 * say who.
 */
export function ClassName({
  row: { course, instructor },
  title,
}: {
  row: Row;
  title: string | null;
}) {
  return (
    <span className="block truncate">
      {instructor ? (
        <>
          <span className="font-medium">{instructor}</span>{" "}
          <span className="text-muted">in</span>{" "}
          <span className="ident">{course}</span>
        </>
      ) : (
        <>
          <span className="ident font-medium">{course}</span>
          {title ? <span className="text-muted"> {title}</span> : null}
        </>
      )}
    </span>
  );
}

/**
 * The line under it: when, then the course's title where the main line has
 * a name instead. The title comes last on its line, so when it arrives it
 * moves nothing, and when it's long it's what's cut.
 */
export function ClassFacts({
  row: { termId, instructor },
  title,
  ask = false,
}: {
  row: Row;
  title: string | null;
  /** Asks who taught you, where your plans don't say. */
  ask?: boolean;
}) {
  const last = instructor ? title : ask ? "Who taught you?" : null;
  return (
    <span className="block truncate">
      {termLabel(termId)}
      {last ? (
        <>
          {" · "}
          <span>{last}</span>
        </>
      ) : null}
    </span>
  );
}

/**
 * Where your classes came from, with each product's mark: one source says
 * so ("From your schedule"); both put the two marks before "From your
 * plans", which fits beside the section's title.
 */
function ClassesFrom({ rows }: { rows: readonly Row[] }) {
  const schedule = rows.some((r) => r.from === "schedule");
  const plan = rows.some((r) => r.from === "plan");
  if (schedule && plan)
    return (
      <span className="whitespace-nowrap">
        <IntegrationLabel product="schedule" iconOnly className="mr-0.5" />
        <IntegrationLabel product="plan">From your plans</IntegrationLabel>
      </span>
    );
  return <TookSource from={schedule ? "schedule" : "plan"} />;
}

export function YourReviewsColumn() {
  const signedIn = useSignedIn();
  const view = useAccountView();
  const level = useReviewsLevel();
  const mine = useMine();
  const settled = useMineSettled();
  const writing = level === "on";
  // Signed in, it waits for your reviews; signed out (as this browser last
  // was, while /api/me confirms), there are none to wait for.
  const known =
    level !== "loading" &&
    (view === "signed-out" ||
      (view === "signed-in" && signedIn === true && settled));
  const mineHere = view === "signed-in" && writing;
  const reviewed = known
    ? new Set(
        mineHere
          ? mine
              .filter((r) => r.status !== "rejected")
              .map((r) => reviewedKey(r.course, r.reviewedName))
          : [],
      )
    : null;
  const rows = useYourClasses(reviewed);
  const titleOf = useClassTitles(rows);
  const planListed = useAccount((s) => s.flags.plan);
  const yours = view === "signed-in" ? reviewsByRecency(mine) : [];
  // Until it knows what to say, the section's shape: never the signed-out
  // words first (owner, 2026-09-30).
  if (!known || rows === null) return <ColumnPlaceholder />;
  return (
    <>
      <PageSection
        size="reading"
        title={mineHere ? "Review your classes" : "Classes you took"}
        aside={rows.length > 0 ? <ClassesFrom rows={rows} /> : undefined}
      >
        {rows.length > 0 ? (
          <RowList as="ul" aria-label="Classes to review" className={BANDS}>
            {rows.map((r) => (
              <ClassRow
                key={reviewedKey(r.course, r.instructor ?? "")}
                row={r}
                title={titleOf(r.course)}
                write={writing && signedIn === true}
              />
            ))}
          </RowList>
        ) : mineHere && yours.length > 0 ? (
          <p className="text-muted">
            You've reviewed every class from your plans. Thanks.
          </p>
        ) : planListed ? (
          // Where your classes come from: a transcript knows them all.
          <p className="text-muted">
            Import your transcript in{" "}
            <WithTooltip label="Your four-year plan, where a transcript imports">
              <Link
                to="/plan"
                className="text-fg underline decoration-hairline-strong underline-offset-2 hover:decoration-fg"
              >
                <IntegrationLabel product="plan">Plan</IntegrationLabel>
              </Link>
            </WithTooltip>
            , and the classes you took show up here.
          </p>
        ) : (
          <p className="text-muted">The classes you took show up here.</p>
        )}
      </PageSection>

      {yours.length > 0 ? (
        <PageSection
          size="reading"
          title="Your reviews"
          aside={
            <WithTooltip label="Everything you've written, and where each stands">
              <Link
                to="/reviews/mine"
                className="inline-flex items-center gap-1 font-medium text-muted text-xs hover:text-fg"
              >
                All
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </WithTooltip>
          }
        >
          <RowList as="ul" aria-label="Your reviews" className={BANDS}>
            {yours.slice(0, SHOWN).map((r) => (
              <ListRow
                key={r.id}
                as="li"
                className={BAND}
                secondary={`${formatMonthYear(r.createdAt.slice(0, 7))} · ${reviewStanding(r).label}`}
              >
                <WithTooltip
                  label={`Reviews of ${r.instructorName} in ${r.course}`}
                >
                  <Link
                    to="/reviews/$slug"
                    params={{ slug: instructorSlug(r.instructorId) }}
                    search={{ course: r.course }}
                    className={cn(ROW_COVER, "block truncate text-sm")}
                  >
                    <span className="font-medium">{r.instructorName}</span>{" "}
                    <span className="text-muted">in</span>{" "}
                    <span className="ident">{r.course}</span>
                  </Link>
                </WithTooltip>
              </ListRow>
            ))}
          </RowList>
        </PageSection>
      ) : null}
    </>
  );
}

/**
 * The column's lists: each item its own soft band, no rules between
 * (owner, 2026-09-30: "no more separator lines between items but keep
 * visually distinct"). Their hover is the list's one gliding fill: a band
 * under the pointer drops its own for it. Pressed, it's the soft gray at
 * once (`hover:bg-hover`, styles.css).
 */
const BANDS = "flex flex-col gap-2";
const BAND = cn(
  "relative border-b-0 bg-band px-3 hover:bg-hover",
  RADIUS.rowMulti,
);

/** The column's shape while it finds out whose it is. */
function ColumnPlaceholder() {
  return (
    <div
      aria-hidden="true"
      data-testid="yours-waiting"
      className="flex flex-col gap-4"
    >
      <Skeleton className="h-7 w-1/2" />
      <div className={BANDS}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className={cn("h-14 w-full", RADIUS.rowMulti)} />
        ))}
      </div>
    </div>
  );
}

/**
 * One class of yours: to review (signed in), or to read about. Without its
 * instructor, it's the course's page, which asks who taught you. The row's
 * tooltip is its title, whole, where the narrow column cuts it short.
 */
function ClassRow({
  row,
  title,
  write,
}: {
  row: Row;
  title: string | null;
  write: boolean;
}) {
  const name = row.instructor;
  const words = <ClassName row={row} title={title} />;
  const className = cn(ROW_COVER, "block text-sm");
  return (
    <WithTooltip label={title ?? ""} wordless disabled={!title}>
      <ListRow
        as="li"
        className={BAND}
        secondary={<ClassFacts row={row} title={title} ask />}
        trail={
          write ? (
            <span className="flex items-center gap-1 font-medium text-fg text-xs">
              <PenLine size={13} aria-hidden="true" />
              Review
            </span>
          ) : undefined
        }
      >
        {name && row.id ? (
          <Link
            to="/reviews/$slug"
            params={{ slug: instructorSlug(row.id) }}
            search={
              write
                ? { course: row.course, write: "1" }
                : { course: row.course }
            }
            className={className}
          >
            {words}
          </Link>
        ) : (
          <Link
            to="/reviews/$slug"
            params={{ slug: courseSlug(row.course) }}
            search={write && name ? { write: name } : {}}
            className={className}
          >
            {words}
          </Link>
        )}
      </ListRow>
    </WithTooltip>
  );
}
