import { PanelFooter } from "~/components/panel";
import { MOBILE_QUERY, useMediaQuery } from "~/hooks/use-media-query";
import { OutsideLink } from "~/ui/outside-link";
import { RowSkeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { GenEds } from "./gen-eds";
import { useModel } from "./model";
import { ProblemsSection } from "./problems-section";
import { PlanSummary } from "./summary";
import { PlanView } from "./views";

// Overview, the first tool on Plan's rail and the plan's one summary: its
// credits and GPA, the GenEds it still needs, then its problems. What's left
// comes before what's done, since that's what a plan is checked for. The
// problems are last because some arrive late (a course's history), and
// nothing's under them to move. What Terpsicle doesn't check is at the foot.

const UACHIEVE_URL = "https://uachieve.umd.edu/";

/** What Terpsicle doesn't do, and the way out to what does. */
function DegreeAuditNote() {
  return (
    <p className="emph-secondary text-xs">
      Terpsicle doesn't check your major's requirements.{" "}
      <WithTooltip label="UMD's degree audit, in a new tab">
        <OutsideLink
          href={UACHIEVE_URL}
          className="text-fg underline underline-offset-2"
        >
          Check them in UAchieve
        </OutsideLink>
      </WithTooltip>
    </p>
  );
}

/** Overview, on its route (`/plan`). */
export function OverviewView() {
  const { problemsState } = useModel();
  // A phone's half-open panel is too short to pin it: it ends the scroll.
  const phone = useMediaQuery(MOBILE_QUERY);
  return (
    <PlanView
      tab="overview"
      footer={
        phone ? undefined : (
          <PanelFooter>
            <DegreeAuditNote />
          </PanelFooter>
        )
      }
    >
      <PlanSummary className="px-4 pt-4 pb-2" />
      {/* Which GenEds are left, and what's a problem, turn on courses still on
          their way: rows until then, not a list that's about to change. */}
      {problemsState === "checking" ? (
        <RowSkeleton label="Checking your plan" className="pt-6" />
      ) : (
        <>
          <GenEds />
          <ProblemsSection />
        </>
      )}
      {phone ? (
        <div className="px-4 pt-6 pb-4">
          <DegreeAuditNote />
        </div>
      ) : null}
    </PlanView>
  );
}
