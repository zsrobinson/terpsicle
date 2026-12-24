import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useMemo } from "react";
import type { FourYearCourses } from "~/core/four-year/course-lookup";
import {
  CREDITS_GOAL,
  creditsHeadline,
  creditTotals,
} from "~/core/four-year/credits";
import {
  allocateGenEds,
  genEdTally,
  genEdTallyLine,
} from "~/core/four-year/gen-ed";
import { statusResolver } from "~/core/four-year/status";
import { fourYearDepts } from "~/core/home";
import type { AcademicCalendar, IsoDate } from "~/core/schema";
import type { FourYearDoc } from "~/core/schema/four-year";
import { ListRow, ROW_COVER } from "~/ui/list-row";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { MeterBar } from "./meter";
import { fourYearCoursesQuery } from "./queries";
import {
  HOME_ROW,
  HOME_ROW_TARGET,
  HomeList,
  HomeSection,
  homeLinkClicked,
} from "./section";

// "Four-year plan" (docs/PRODUCT-MODEL.md §3, "/home"): the four-year
// plan's credits and GenEds in one row, counted as Plan counts them and in
// Plan's own words (`genEdTallyLine`), the credits with a bar toward 120.
// Without one on this device, Home leaves this part out, and "Set up" at
// the end of the page offers to start one (./callouts).

export function PlanSection({
  doc,
  today,
  calendars,
}: {
  /** The four-year plan: with none, Home has no part for it. */
  doc: FourYearDoc;
  today: IsoDate;
  calendars: readonly AcademicCalendar[];
}) {
  return (
    <HomeSection
      product="plan"
      title="Four-year plan"
      to="/plan"
      tooltip={`Open ${doc.name} in Plan`}
      // The plan's row opens it.
      link={false}
    >
      <FourYearRow doc={doc} today={today} calendars={calendars} />
    </HomeSection>
  );
}

function FourYearRow({
  doc,
  today,
  calendars,
}: {
  doc: FourYearDoc;
  today: IsoDate;
  calendars: readonly AcademicCalendar[];
}) {
  const lookup = useFourYearCourses(doc);
  const line = useMemo(() => {
    if (!lookup) return null;
    const statusOf = statusResolver(today, calendars);
    const totals = creditTotals(doc, lookup, statusOf);
    const genEds = genEdTally(allocateGenEds(doc, lookup, statusOf).progress);
    return {
      total: totals.total,
      credits: creditsHeadline(totals),
      // Four-year's words for the count (genEdTally), not a second phrasing.
      genEds: `GenEds: ${genEdTallyLine(genEds)}`,
    };
  }, [doc, lookup, today, calendars]);

  return (
    <HomeList label={doc.name}>
      <ListRow
        as="li"
        align="start"
        className={`${HOME_ROW} relative`}
        {...HOME_ROW_TARGET}
        secondary={
          line ? (
            <span className="tnum" data-figure="GenEds">
              {line.genEds}
            </span>
          ) : (
            // A line of text-sm's height, as the tally it turns into.
            <span className="flex h-5 items-center">
              <Skeleton className="h-3 w-40" />
            </span>
          )
        }
        trail={
          // On the credits' own line: 6px of bar in its 24.
          <span className="flex h-6 items-center">
            <MeterBar value={line?.total ?? 0} max={CREDITS_GOAL} />
          </span>
        }
      >
        <WithTooltip label={`Open ${doc.name} in Plan`}>
          <Link
            to="/plan"
            onClick={() => homeLinkClicked("plan")}
            className={ROW_COVER}
          >
            {line ? (
              <span className="tnum font-medium" data-figure="Credits">
                {line.credits}
              </span>
            ) : (
              <span className="flex h-6 items-center">
                <span className="sr-only">{doc.name}</span>
                <Skeleton className="h-3 w-32" />
              </span>
            )}
          </Link>
        </WithTooltip>
      </ListRow>
    </HomeList>
  );
}

/**
 * The course index's departments the plan uses; null while they load. A
 * plan that needs another department keeps what's shown until it loads.
 */
function useFourYearCourses(doc: FourYearDoc): FourYearCourses | null {
  const query = useQuery({
    ...fourYearCoursesQuery(fourYearDepts(doc)),
    placeholderData: keepPreviousData,
  });
  if (query.isPending) return null;
  // Unreadable: count what's known, as Plan does before files load.
  return query.data ?? NOTHING_LOADED;
}

const NOTHING_LOADED: FourYearCourses = {
  courses: new Map(),
  listedBy: new Map(),
  loadedDepts: new Set(),
};
