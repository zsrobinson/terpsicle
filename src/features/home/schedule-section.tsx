import { Link } from "@tanstack/react-router";
import { BellRing } from "lucide-react";
import { lazy, Suspense, useMemo } from "react";
import { ProblemsCount } from "~/components/workbench/status";
import { termLabel } from "~/core/catalog/terms";
import {
  type OpenWatch,
  openWatches,
  planLine,
  seatsOpenWords,
} from "~/core/home";
import { creditsLabel, planCredits } from "~/core/plans/credits";
import { mainPlanFor } from "~/core/plans/main-plan";
import { countBySeverity, planProblems, withWatches } from "~/core/problems";
import type { Plan, SeatWatch, TermId } from "~/core/schema";
import type { HomeSnapshot } from "~/core/schema/home-snapshot";
import { type CampusMap, EMPTY_CAMPUS } from "~/core/travel";
import { campusTimeWords } from "~/core/words/relative";
import { useAccount } from "~/features/auth/account-store";
import { useOnline } from "~/hooks/use-online";
import { InlineError } from "~/ui/inline-error";
import { ListRow } from "~/ui/list-row";
import { TermTag } from "~/ui/term-tag";
import { WithTooltip } from "~/ui/tooltip";
import type { HomeLocal } from "./local";
import {
  HOME_ROW,
  HOME_ROW_TARGET,
  HomeList,
  HomeNote,
  HomeSection,
  HomeSkeleton,
  homeLinkClicked,
  ROW_LINK,
} from "./section";
import { reservedRows, useRememberRows } from "./snapshot";
import { usePlanCatalog } from "./use-home";

// Next term's plan (docs/PRODUCT-MODEL.md §3, "/home"): the term you're
// registering for, its main plan in a row (courses, credits, and its
// problems as the scheduler counts them), then a row for each section you
// watch there that has a seat open now. The plan's row shows at once; its
// credits and count fill in where they stand, and the watches' rows are
// held at the last visit's number. Offline, the seats are the last ones
// fetched, and the header says when Testudo counted them.

// Signed in, your watches: the app's one list, loaded on first use.
const WithSeatWatches = lazy(() =>
  import("./seat-watches").then((m) => ({ default: m.WithSeatWatches })),
);

export function NextPlanSection({
  local,
  next,
  campus,
  now,
  snapshot,
}: {
  local: HomeLocal;
  next: TermId | null;
  /** Undefined while it loads: the count waits for it, as the bar's has it. */
  campus: CampusMap | null | undefined;
  now: number;
  snapshot: HomeSnapshot;
}) {
  const plan = next ? mainPlanFor(next, local.plans, local.mainPlans) : null;
  const { catalog, retry } = usePlanCatalog(plan);
  const online = useOnline();
  const asOf = catalog?.seats?.asOf ?? null;
  return (
    <HomeSection
      product="schedule"
      title={next ? termLabel(next) : "Next semester"}
      // The tag follows the term's name, as in Schedule's bar and Chat's.
      tag={
        next ? <TermTag tag="next" className="ml-2 align-[2px]" /> : undefined
      }
      meta={
        !online && plan && asOf
          ? `seats as of ${campusTimeWords(asOf, now)}`
          : undefined
      }
      to="/schedule"
      search={plan ? { term: plan.termId, planId: plan.id } : undefined}
      tooltip={plan ? `Open ${plan.name} in Schedule` : "Plan your classes"}
      // The plan's row opens it: Today's part has the one "View schedule".
      link={plan === null}
    >
      {next === null ? (
        <HomeNote>Next semester's classes aren't listed yet.</HomeNote>
      ) : plan === null ? (
        <HomeNote>
          No schedule for {termLabel(next)} yet. Start one in Schedule when
          you're ready to register.
        </HomeNote>
      ) : (
        <PlanRows
          plan={plan}
          local={local}
          campus={campus}
          catalog={catalog}
          retry={retry}
          snapshot={snapshot}
        />
      )}
    </HomeSection>
  );
}

interface PlanRowsProps {
  plan: Plan;
  local: HomeLocal;
  campus: CampusMap | null | undefined;
  catalog: ReturnType<typeof usePlanCatalog>["catalog"];
  retry: () => void;
  snapshot: HomeSnapshot;
}

/**
 * The plan's rows, with your seat watches there while you're signed in
 * with seat alerts on; without them otherwise.
 */
function PlanRows(props: PlanRowsProps) {
  const on = useAccount((s) => s.status === "signed-in" && s.flags.seatAlerts);
  if (!on) return <PlanList {...props} watches={null} watching={false} />;
  const loading = <PlanList {...props} watches={undefined} watching />;
  return (
    <Suspense fallback={loading}>
      <WithSeatWatches termId={props.plan.termId}>
        {(watches) => (
          <PlanList {...props} watches={watches ?? undefined} watching />
        )}
      </WithSeatWatches>
    </Suspense>
  );
}

function PlanList({
  plan,
  local,
  campus,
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

  return (
    <>
      <HomeList label={`${plan.name}, ${termLabel(plan.termId)}`}>
        <ListRow
          size="reading"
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
            counts && !empty ? <ProblemsCount counts={counts} /> : null
          }
        >
          <WithTooltip
            label={empty ? `Open ${plan.name}` : `See ${plan.name}'s problems`}
          >
            <Link
              to={empty ? "/schedule" : "/schedule/problems"}
              search={{ term: plan.termId, planId: plan.id }}
              onClick={() => homeLinkClicked("schedule")}
              className={ROW_LINK}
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
      size="reading"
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
          className={ROW_LINK}
        >
          <span className="ident font-semibold">{w.courseCode}</span>{" "}
          <span className="ident">{w.sectionCode}</span>
          <span className="sr-only">: a section you're watching</span>
        </Link>
      </WithTooltip>
    </ListRow>
  );
}
