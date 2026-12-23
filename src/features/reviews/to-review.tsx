import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { PenLine } from "lucide-react";
import { useEffect, useState } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { ClassFacts, ClassName } from "~/components/class-row";
import {
  type ClassTaken,
  classesToReview,
  courseSlug,
  instructorSlug,
  reviewedKey,
  reviewStanding,
  reviewsByRecency,
  type TookHere,
} from "~/core/reviews";
import { type InstructorId, instructorNameKey } from "~/core/schema";
import { formatMonthYear } from "~/core/time/format";
import { useAccount } from "~/features/auth/account-store";
import { useClassTitles } from "~/features/home/class-titles";
import { ListRow, ROW_COVER, RowList } from "~/ui/list-row";
import { PageSection, SECTION_LINK } from "~/ui/page-section";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { browserReader, loadPlanetTerp } from "./data";
import { useAccountView, useReviewsLevel, useSignedIn } from "./level";
import { SampleBadge } from "./review-card";
import { useMine } from "./reviews-section";
import { useDemo, useReviewsRoutes } from "./site";
import { TookSource, useClassesTaken, useMineSettled } from "./your-classes";

// The narrow column of /reviews (owner, 2026-09-29: "a list of recent
// professors you haven't reviewed, and below that a list of ones you
// have"). Your classes, as an instructor's page knows them (src/core/reviews/
// took.ts): the four-year plan's past terms, and Schedule's for terms the
// Schedule of Classes still lists, newest first, each a step from the
// form. A class whose instructor your plans don't name goes to its
// course's page, which asks who. Then your reviews, newest first. Signed
// out, the classes are there to read about; signing in is asked on the page
// you'd review from (owner, 2026-09-30). Plain rows and notes,
// never a banner.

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
  taken: readonly ClassTaken[] | null,
  reviewed: ReadonlySet<string> | null,
): Row[] | null {
  const [rows, setRows] = useState<Row[] | null>(null);
  const demo = useDemo();
  const keys = reviewed ? [...reviewed].sort().join("|") : null;
  useEffect(() => {
    if (keys === null || taken === null) return;
    let live = true;
    void (async () => {
      const done = new Set(keys ? keys.split("|") : []);
      const found = classesToReview(taken, done).slice(0, SHOWN);
      const reader = demo?.reader ?? (await browserReader());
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
  }, [keys, taken, demo]);
  return rows;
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
  const demo = useDemo();
  const taken = useClassesTaken();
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
              .filter((r) => r.status !== "rejected" && !demo?.isSample(r.id))
              .map((r) => reviewedKey(r.course, r.reviewedName))
          : [],
      )
    : null;
  const rows = useYourClasses(taken, reviewed);
  const titleOf = useClassTitles(rows);
  const planListed = useAccount((s) => s.flags.plan);
  const routes = useReviewsRoutes();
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
          <RowList as="ul" aria-label="Classes to review" edge="column">
            {rows.map((r) => (
              <ClassRow
                key={reviewedKey(r.course, r.instructor ?? "")}
                row={r}
                title={titleOf(r.course)}
                write={writing && signedIn === true}
              />
            ))}
          </RowList>
        ) : mineHere && taken !== null && taken.length > 0 ? (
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
            <Link to={routes.mine} className={SECTION_LINK}>
              See all
            </Link>
          }
        >
          <RowList as="ul" aria-label="Your reviews" edge="column">
            {yours.slice(0, SHOWN).map((r) => (
              <ListRow
                key={r.id}
                as="li"
                className="hover:bg-hover"
                secondary={`${formatMonthYear(r.createdAt.slice(0, 7))} · ${reviewStanding(r).label}`}
                trail={
                  demo?.isSample(r.id) ? <SampleBadge id={r.id} /> : undefined
                }
              >
                <Link
                  to={routes.page}
                  params={{ slug: instructorSlug(r.instructorId) }}
                  search={{ course: r.course }}
                  className={cn(ROW_COVER, "block")}
                >
                  <ClassName
                    course={r.course}
                    instructor={r.instructorName}
                    title={null}
                  />
                </Link>
              </ListRow>
            ))}
          </RowList>
        </PageSection>
      ) : null}
    </>
  );
}

/** The column's shape while it finds out whose it is. */
function ColumnPlaceholder() {
  return (
    <div
      aria-hidden="true"
      data-testid="yours-waiting"
      className="flex flex-col gap-4"
    >
      <Skeleton className="h-7 w-1/2" />
      <div className="flex flex-col gap-2">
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
  const routes = useReviewsRoutes();
  const name = row.instructor;
  const words = <ClassName {...row} title={title} />;
  const className = cn(ROW_COVER, "block");
  return (
    <WithTooltip label={title ?? ""} wordless disabled={!title}>
      <ListRow
        as="li"
        className="hover:bg-hover"
        secondary={<ClassFacts {...row} title={title} ask />}
        trail={
          write ? (
            <span className="flex items-center gap-1 text-fg">
              <PenLine size={13} aria-hidden="true" />
              Review
            </span>
          ) : undefined
        }
      >
        {name && row.id ? (
          <Link
            to={routes.page}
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
            to={routes.page}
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
