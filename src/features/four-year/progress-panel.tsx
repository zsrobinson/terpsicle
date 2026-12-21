import { cn } from "cn";
import type { ReactNode } from "react";
import { PanelFooter, SectionHeader } from "~/components/panel";
import { PROGRESS_LABELS } from "~/core/four-year/credits";
import { formatPlanGpa } from "~/core/four-year/gpa";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { ListRow } from "~/ui/list-row";
import { OutsideLink } from "~/ui/outside-link";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { FACT_ROW, GEN_ED_GLIDE_ITEMS, GenEdPanel } from "./gen-ed-panel";
import { useModel } from "./model";
import { StatusDot } from "./status-mark";
import { PlanView } from "./views";

// Progress, the first tool on Plan's rail: how the plan's totals split.
// Credits by kind, whose dots are the key to the header's meter, and every
// GenEd category with its state, one line each, in the same three colors.
// The totals are the canvas header's, their one home, so they aren't said
// again here. What Terpsicle doesn't check is at the foot.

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

/** A fact of the plan: its name, and its figure against the right edge. */
function FactRow({
  label,
  lead,
  children,
}: {
  label: string;
  lead?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ListRow
      as="li"
      className={FACT_ROW}
      lead={lead}
      trail={<span className="text-sm">{children}</span>}
    >
      {label}
    </ListRow>
  );
}

function CreditRows() {
  const { totals, deptsLoading, coursesMissing } = useModel();
  const rows = [
    { figure: "Credits earned", status: "done", n: totals.earned },
    {
      figure: "Credits in progress",
      status: "in-progress",
      n: totals.inProgress,
    },
    { figure: "Credits planned", status: "planned", n: totals.planned },
  ] as const;
  return (
    <ul aria-label="Credits by kind">
      {rows.map((row) => (
        <FactRow
          key={row.figure}
          label={PROGRESS_LABELS[row.status]}
          lead={<StatusDot status={row.status} />}
        >
          {/* Until the plan's departments are in, their courses count 0; a
              total short of some isn't one, and the summary says why. */}
          {deptsLoading ? (
            <Skeleton className="inline-block h-3 w-4 align-middle" />
          ) : (
            <span data-figure={row.figure}>{coursesMissing ? "–" : row.n}</span>
          )}
        </FactRow>
      ))}
    </ul>
  );
}

export function ProgressPanel() {
  const { projectedGpa, coursesMissing } = useModel();
  return (
    // One list for hover: the fill glides from a GenEd row in one group to
    // the next across the labels between.
    <div className={cn(GLIDE_GROUP, "pb-2")}>
      <GlideFill items={GEN_ED_GLIDE_ITEMS} />
      <section aria-label="Credits">
        <SectionHeader title="Credits" />
        <CreditRows />
      </section>
      {projectedGpa && !coursesMissing ? (
        // Only once a semester still to come has a grade typed in.
        <section aria-label="GPA">
          <SectionHeader title="GPA" />
          <ul>
            <FactRow label="Projected">
              <span data-private="" data-testid="projected-gpa">
                {formatPlanGpa(projectedGpa.gpa)}
              </span>
            </FactRow>
          </ul>
        </section>
      ) : null}
      <section aria-label="GenEds">
        <GenEdPanel glide={false} />
      </section>
    </div>
  );
}

/** Progress, on its route (`/plan`). */
export function ProgressView() {
  return (
    <PlanView
      tab="progress"
      footer={
        <PanelFooter>
          <DegreeAuditNote />
        </PanelFooter>
      }
    >
      <ProgressPanel />
    </PlanView>
  );
}
