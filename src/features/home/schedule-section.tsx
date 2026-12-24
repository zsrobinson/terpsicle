import { Link } from "@tanstack/react-router";
import { BellRing } from "lucide-react";
import { useMemo } from "react";
import { ProblemsCount } from "~/components/workbench/status";
import { termLabel } from "~/core/catalog/terms";
import {
  asOfWords,
  type DayOfClasses,
  homeTitle,
  type OpenWatch,
  openWatches,
  planLine,
  seatsOpenWords,
} from "~/core/home";
import { creditsLabel, planCredits } from "~/core/plans/credits";
import { countBySeverity, planProblems, withWatches } from "~/core/problems";
import type {
  CourseCode,
  CourseColor,
  IsoDate,
  Plan,
  SeatWatch,
} from "~/core/schema";
import type { HomeSnapshot } from "~/core/schema/home-snapshot";
import type { ScheduleHistoryState } from "~/core/schema/schedule-url";
import { type CampusMap, EMPTY_CAMPUS } from "~/core/travel";
import { useAccount } from "~/features/auth/account-store";
import { useOnline } from "~/hooks/use-online";
import { lazyComponent } from "~/lib/lazy-component";
import { InlineError } from "~/ui/inline-error";
import { ListRow, ROW_COVER } from "~/ui/list-row";
import { TermTag } from "~/ui/term-tag";
import { WithTooltip } from "~/ui/tooltip";
import type { HomeLocal } from "./local";
import {
  HOME_ROW,
  HOME_ROW_TARGET,
  HomeList,
  HomeSection,
  HomeSkeleton,
  homeLinkClicked,
} from "./section";
import { reservedRows, useRememberRows } from "./snapshot";
import { ClassList } from "./today-section";
import { usePlanCatalog } from "./use-home";

// A term to come (docs/PRODUCT-MODEL.md §3, "/home"): its main plan in a row (courses, credits, and its
// problems as the scheduler counts them), then a row for each section you
// watch there that has a seat open now. The plan's row shows at once; its
// credits and count fill in where they stand, and the watches' rows are
// held at the last visit's number. Offline, the seats are the last ones
// fetched, and the plan's row says when Testudo counted them. In session it's a
// part beside today's classes; between terms it leads the page, with the
// first day's classes under it.

// Signed in, your watches: the app's one list, loaded on first use. The plan's
// rows stand without them while it comes, and if it can't.
const WatchedRows = lazyComponent<PlanRowsProps>(
  () =>
    import("./seat-watches").then(({ WithSeatWatches }) => (props) => (
      <WithSeatWatches termId={props.plan.termId}>
        {(watches, loading) => (
          // Not here and not on their way: as with none, so no row is held
          // for them for good.
          <PlanList
            {...props}
            watches={watches ?? (loading ? undefined : null)}
            watching={watches !== null || loading}
          />
        )}
      </WithSeatWatches>
    )),
  (props) => <PlanList {...props} watches={null} watching={false} />,
  {
    Loading: (props) => <PlanList {...props} watches={undefined} watching />,
  },
);

export function TermSection({
  local,
  plan,
  next,
  lead,
  campus,
  now,
  snapshot,
}: {
  local: HomeLocal;
  /** The term's main plan. */
  plan: Plan;
  /** It's the term you register for next: tagged so. */
  next: boolean;
  /** It leads the page: its first day with classes, once its dates are out. */
  lead?: {
    first: DayOfClasses | null;
    /** It has had classes already: `first` is the next day with some. */
    begun: boolean;
    /** The term's published first day, which the line under the date says. */
    starts: IsoDate | null;
    colors: Readonly<Record<CourseCode, CourseColor>>;
  };
  /** Undefined while it loads: the count waits for it, as the bar's has it. */
  campus: CampusMap | null | undefined;
  now: number;
  snapshot: HomeSnapshot;
}) {
  const { catalog, retry } = usePlanCatalog(plan);
  return (
    <HomeSection
      product="schedule"
      title={termLabel(plan.termId)}
      // The tag follows the term's name, as in Schedule's bar and Chat's.
      tag={
        next ? <TermTag tag="next" className="ml-2 align-[2px]" /> : undefined
      }
      to="/schedule"
      search={{ term: plan.termId, planId: plan.id }}
      tooltip={`Open ${plan.name} in Schedule`}
      // Beside today's classes, theirs is the one "View schedule".
      link={lead !== undefined}
    >
      <PlanRows
        plan={plan}
        local={local}
        campus={campus}
        now={now}
        catalog={catalog}
        retry={retry}
        snapshot={snapshot}
      />
      {lead?.first ? (
        <div className="mt-4 flex flex-col gap-1">
          <h3 className="emph-heading text-sm">
            {lead.first.date === lead.starts
              ? "First day"
              : `${lead.begun ? "Next" : "First"} classes, ${homeTitle(lead.first.date)}`}
          </h3>
          <ClassList
            label={lead.begun ? "Next classes" : "First day's classes"}
            classes={lead.first.classes}
            termId={plan.termId}
            colors={lead.colors}
            titles={(code) => catalog?.index.courses.get(code)?.title ?? null}
          />
        </div>
      ) : null}
    </HomeSection>
  );
}

interface PlanRowsProps {
  plan: Plan;
  local: HomeLocal;
  campus: CampusMap | null | undefined;
  now: number;
  catalog: ReturnType<typeof usePlanCatalog>["catalog"];
  retry: () => void;
  snapshot: HomeSnapshot;
}

/** To Problems for its list, not the calendar over it: a phone's drawer is up. */
const TO_ITS_LIST: ScheduleHistoryState = { panel: true };

/**
 * The plan's rows, with your seat watches there while you're signed in
 * with seat alerts on; without them otherwise.
 */
function PlanRows(props: PlanRowsProps) {
  const on = useAccount((s) => s.status === "signed-in" && s.flags.seatAlerts);
  if (!on) return <PlanList {...props} watches={null} watching={false} />;
  return <WatchedRows {...props} />;
}

function PlanList({
  plan,
  local,
  campus,
  now,
  catalog,
  retry,
  snapshot,
  watches,
  watching,
}: PlanRowsProps & {
  /** undefined while they load. */
  watches: readonly SeatWatch[] | null | undefined;
  /** Seat alerts are on: watches have rows. */
  watching: boolean;
}) {
  // The scheduler's own count: the same problems from the same inputs, the
  // walks between buildings included, so it waits for the campus map
  // rather than say a smaller number first (review round 12: 14 here, 18
  // in the bar).
  const counts = useMemo(() => {
    if (!catalog || campus === undefined) return null;
    const problems = planProblems({
      plan,
      index: catalog.index,
      blocks: local.blocks.filter((b) => b.termId === plan.termId),
      travel: local.travel,
      campus: campus ?? EMPTY_CAMPUS,
      seats: catalog.seats?.seats ?? null,
      changes: catalog.changes?.changes ?? [],
      pendingDepts: catalog.pendingDepts,
    });
    const watched = new Set((watches ?? []).map((w) => w.sectionKey));
    return countBySeverity(withWatches(problems, watched));
  }, [catalog, plan, local, campus, watches]);
  // Known once the watches and the seats are both in.
  const opened = useMemo(
    () =>
      catalog !== undefined && watches !== undefined
        ? openWatches(watches ?? [], plan.termId, catalog?.seats?.seats ?? null)
        : null,
    [catalog, watches, plan.termId],
  );
  useRememberRows("watches", watching && opened ? opened.length : null);
  // An empty plan has nothing to check, as in the scheduler's bar: "No
  // problems" would be noise, and its row opens the plan instead.
  const empty = plan.courses.length === 0;
  const online = useOnline();
  const asOf = online ? null : (catalog?.seats?.asOf ?? null);
  // Under the count, in the row's second line and no wider than the count:
  // it comes when the connection goes, and beside the part's title it wrapped
  // a phone's to two lines.
  const seatsAt =
    asOf && (!empty || opened?.length) ? (
      <span className="block text-muted leading-5">{asOfWords(asOf, now)}</span>
    ) : null;

  const toList =
    !empty &&
    counts !== null &&
    counts.error + counts.warning + counts.info > 0;
  return (
    <>
      <HomeList label={`${plan.name}, ${termLabel(plan.termId)}`}>
        <ListRow
          as="li"
          // The count sits on the plan's name, not between its two lines.
          align="start"
          className={`${HOME_ROW} relative`}
          {...HOME_ROW_TARGET}
          secondary={planLine(
            plan,
            catalog ? creditsLabel(planCredits(plan, catalog.index)) : null,
          )}
          trail={
            // Drawn once it's known, never held by a placeholder: nothing
            // known before the catalog says how wide its words will be, and
            // a placeholder as wide as "No problems" grew to "7 problems ·
            // 1 note", the count moving 36px left (review round 19; 96 →
            // 106 in round 18). Appearing moves nothing: the row's height
            // is its two lines', and its name is cut, not wrapped. The bar's
            // look for the same count: amber for warnings, quiet when
            // there's nothing to fix.
            // An empty plan's row has no count: nothing to fix in it, and
            // it opens the plan (the redesign report).
            <>
              {counts && !empty ? <ProblemsCount counts={counts} /> : null}
              {seatsAt}
            </>
          }
        >
          <WithTooltip
            label={empty ? `Open ${plan.name}` : `See ${plan.name}'s problems`}
          >
            <Link
              to={empty ? "/schedule" : "/schedule/problems"}
              search={{ term: plan.termId, planId: plan.id }}
              // A phone's drawer rests at its name otherwise, over a
              // calendar that doesn't say what the problems are.
              state={
                toList ? (prev) => ({ ...prev, ...TO_ITS_LIST }) : undefined
              }
              onClick={() => homeLinkClicked("schedule")}
              className={ROW_COVER}
            >
              <span className="font-medium">{plan.name}</span>
            </Link>
          </WithTooltip>
        </ListRow>
        {opened?.map((w) => (
          <OpenWatchRow key={`${w.courseCode}-${w.sectionCode}`} w={w} />
        ))}
      </HomeList>
      {catalog === null ? (
        <InlineError
          message={`Couldn't load ${termLabel(plan.termId)}'s classes, so its credits and problems aren't counted.`}
          onRetry={retry}
        />
      ) : watching && opened === null ? (
        <HomeSkeleton
          rows={reservedRows(snapshot, "watches", 0)}
          label="Loading your seat watches"
        />
      ) : null}
    </>
  );
}

function OpenWatchRow({ w }: { w: OpenWatch }) {
  return (
    <ListRow
      as="li"
      className={`${HOME_ROW} relative`}
      {...HOME_ROW_TARGET}
      lead={<BellRing size={14} aria-hidden="true" className="text-muted" />}
      trail={<span className="tnum text-fg">{seatsOpenWords(w.open)}</span>}
    >
      <WithTooltip label={`Open ${w.courseCode} in Schedule`}>
        <Link
          to="/schedule/course/$code"
          params={{ code: w.courseCode }}
          search={{ term: w.termId }}
          onClick={() => homeLinkClicked("schedule")}
          className={ROW_COVER}
        >
          <span className="ident font-semibold">{w.courseCode}</span>{" "}
          <span className="ident">{w.sectionCode}</span>
          <span className="sr-only">: a section you're watching</span>
        </Link>
      </WithTooltip>
    </ListRow>
  );
}
