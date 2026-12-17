import { cn } from "cn";
import { PanelFooter, SectionHeader } from "~/components/panel";
import { genEdTally, genEdTallyLine } from "~/core/four-year/gen-ed";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { ListRow } from "~/ui/list-row";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { GEN_ED_GLIDE_ITEMS, GenEdPanel } from "./gen-ed-panel";
import { useModel } from "./model";
import { PlanView } from "./views";

// Progress, the first tool on Plan's rail (docs/PRODUCT-MODEL.md §3): what's
// in the plan, broken down. Credits by kind (earned, in progress, planned)
// and every GenEd category as a row with its state. The totals ("104 of
// 120", "11 of 11 planned") are the summary line's over the semesters, their
// one home (§4.2 rule 5), so this says how they split, never the totals
// again; the GenEds' split is `genEdTally`'s, as the summary line's tooltip
// reads it ("0 done · 11 planned"). What Terpsicle doesn't check, and the
// degree audit that does, is pinned at the foot.

const cr = (n: number) => `${n} cr`;

/** "What Terpsicle doesn't do", always and quietly (V3 §2.1). */
export const UACHIEVE_URL = "https://uachieve.umd.edu/";

/** "What Terpsicle doesn't do", and the way out to what does. */
export function DegreeAuditNote() {
  return (
    <p className="text-muted text-xs">
      Terpsicle doesn't check your major's requirements.{" "}
      <WithTooltip label="UMD's degree audit, in a new tab">
        <a
          href={UACHIEVE_URL}
          target="_blank"
          rel="noreferrer"
          className="text-fg underline underline-offset-2"
        >
          Your degree audit does.
        </a>
      </WithTooltip>
    </p>
  );
}

/**
 * The plan's credits by kind, each a row: the summary line has their total.
 * Facts, not actions: no row here takes the hover fill or the pointer.
 */
function CreditRows() {
  // Until the plan's departments are in, their courses count 0: a bar.
  const { totals, deptsLoading } = useModel();
  const rows = [
    {
      figure: "Credits earned",
      label: "Earned",
      detail: "Done semesters and Before UMD",
      n: totals.earned,
    },
    {
      figure: "Credits in progress",
      label: "In progress",
      detail: "This semester",
      n: totals.inProgress,
    },
    {
      figure: "Credits planned",
      label: "Planned",
      detail: "Semesters still ahead",
      n: totals.planned,
    },
  ];
  return (
    <ul aria-label="Credits by kind">
      {rows.map((row) => (
        <ListRow
          key={row.figure}
          as="li"
          secondary={row.detail}
          trail={
            // A line's height (text-xs), as the figure's: at 12px the row's
            // credits grew 4px as they came (review round 17). And one width,
            // loading or not, as wide as "120 cr", the figure at its right
            // end: the bar's 28px went to "0 cr"'s 22 as it came (review
            // round 20).
            <span className="flex h-4 min-w-10 items-center justify-end">
              {deptsLoading ? (
                <Skeleton className={cn("h-3 w-7", RADIUS.mark)} />
              ) : (
                <span data-figure={row.figure}>{cr(row.n)}</span>
              )}
            </span>
          }
        >
          {row.label}
        </ListRow>
      ))}
    </ul>
  );
}

export function ProgressPanel() {
  const { genEds, deptsLoading } = useModel();
  return (
    // One list for hover: the fill glides from a GenEd row in one group to
    // the next across the labels between (~/ui/glide). Only rows that do
    // something are its items (`GEN_ED_GLIDE_ITEMS`).
    <div className={cn(GLIDE_GROUP, "pb-2")}>
      <GlideFill items={GEN_ED_GLIDE_ITEMS} />
      <section aria-label="Credits">
        <SectionHeader title="Credits" />
        <CreditRows />
      </section>
      {/* The section label draws the one rule between them (R-D). */}
      <section aria-label="GenEds">
        <SectionHeader
          title="GenEds"
          count={
            deptsLoading ? (
              <Skeleton className={cn("h-3 w-24", RADIUS.mark)} />
            ) : (
              <span data-figure="GenEds by state">
                {genEdTallyLine(genEdTally(genEds.progress))}
              </span>
            )
          }
        />
        <GenEdPanel nested glide={false} />
      </section>
    </div>
  );
}

/** Progress, on its route (`/plan`). Its header has no count: the summary line's are the totals. */
export function ProgressView() {
  return (
    <PlanView
      tab="progress"
      // What it holds, as Search's says, never the totals: a status line
      // under every panel's title, so a one-line header doesn't sit at the
      // band's top beside two-line ones (review round 22).
      status="Credits and GenEds, by kind"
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
