import { termLabel } from "~/core/catalog/terms";
import { makeMainPlan, openPlan } from "~/features/schedule/actions";
import { planLabel } from "~/features/schedule/plan-label";
import { type CurrentPlan, useHasDrafts, useMainPlan } from "~/state/hooks";
import { Badge } from "~/ui/badge";
import { Button } from "~/ui/button";
import { MainPlanMark } from "~/ui/term-tag";
import { WithTooltip } from "~/ui/tooltip";

// Which plan counts, said in the panel (V2 §5.5). With two or more plans in
// a term, the panel's title says "Main" or "Draft", and a draft gets one
// quiet line naming the main plan, with a way to make this one main. No
// banner, and nothing at all with one plan.

/** Whether the plan on screen is one of your drafts, and the term's main plan. */
function useStanding(current: Pick<CurrentPlan, "source" | "plan"> | null) {
  const termId = current?.plan.termId ?? null;
  const main = useMainPlan(termId);
  const drafts = useHasDrafts(termId);
  if (current?.source !== "own" || !drafts || !main) return null;
  return { main, isMain: main.id === current.plan.id };
}

/** The panel's title: the plan's name, with "Main schedule" or "Draft" beside it. */
export function PlanHeading({
  current,
}: {
  current: Pick<CurrentPlan, "source" | "plan">;
}) {
  const standing = useStanding(current);
  // Neutral, never the product's hue, which reads as an error beside the
  // name, and in its own ink wherever the heading is (a title, a status);
  // 16px tall, so the title sits where every panel's does.
  return (
    <span className="flex min-w-0 items-center gap-2">
      {/* Cut short, its tooltip says the whole name. */}
      <WithTooltip label={planLabel(current)} wordless>
        <span className="truncate">{planLabel(current)}</span>
      </WithTooltip>
      {standing?.isMain ? (
        <Badge className="h-4 px-1.5 font-normal text-fg">
          <MainPlanMark className="size-1.5" />
          Main<span className="sr-only"> schedule</span>
        </Badge>
      ) : standing ? (
        <Badge className="h-4 px-1.5 font-normal text-muted">Draft</Badge>
      ) : null}
    </span>
  );
}

/** On a draft: which schedule is the main one, and a way to make it this one. */
export function DraftLine({
  current,
}: {
  current: Pick<CurrentPlan, "source" | "plan" | "readOnly">;
}) {
  const standing = useStanding(current);
  if (!standing || standing.isMain || current.readOnly) return null;
  const { main } = standing;
  const { plan } = current;
  const term = termLabel(plan.termId);
  return (
    <div
      data-testid="draft-line"
      className="flex flex-wrap items-center gap-x-2 px-4 pb-1 text-muted text-xs"
    >
      <p>
        Your main schedule for {term} is{" "}
        <WithTooltip label={`Open ${main.name}`}>
          <button
            type="button"
            onClick={() => openPlan(plan.termId, main.id)}
            className="underline decoration-hairline-strong underline-offset-2 transition-colors hover:text-fg hover:decoration-fg"
          >
            {main.name}
          </button>
        </WithTooltip>
        .{" "}
      </p>
      <WithTooltip
        label={`Chat, Plan, Todo and your calendar will use ${plan.name} for ${term}. You can undo this`}
      >
        <Button
          variant="link"
          size="xs"
          className="whitespace-nowrap px-0"
          onClick={() => makeMainPlan(plan.id, "panel")}
        >
          Make main schedule
        </Button>
      </WithTooltip>
    </div>
  );
}
