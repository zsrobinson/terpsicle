import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo } from "react";
import { type ResultStep, resultStep } from "~/core/generate/describe";
import { openDrill } from "~/features/schedule/schedule-nav";
import { useGenerateRun } from "~/state/generate-run-store";
import { Button } from "~/ui/button";
import { WithTooltip } from "~/ui/tooltip";

/** Where a schedule is in the results it was opened from (`resultStep`). */
export function useResultStep(resultId: string): ResultStep | null {
  const status = useGenerateRun((s) => s.status);
  const include = useGenerateRun((s) => s.include);
  return useMemo(
    () =>
      status.kind === "done"
        ? resultStep(
            resultId,
            status.result.results,
            status.request.items,
            include,
          )
        : null,
    [resultId, status, include],
  );
}

/**
 * Another result in the open one's place. It takes this one's history entry
 * (`openDrill`), so Back is the list however many were looked at.
 */
export function stepTo(resultId: string | null): void {
  if (resultId) openDrill({ kind: "generated-plan", resultId });
}

/** "‹ 3 of 176 ›": the next schedule without going back for it. */
export function ResultStepper({ resultId }: { resultId: string }) {
  const step = useResultStep(resultId);
  if (!step || step.of < 2) return null;
  return (
    <div
      // Its buttons' 44px hit areas meet over the count, never each other.
      className="-mr-2 ml-auto flex shrink-0 items-center"
    >
      <Step
        label="Previous schedule"
        to={step.previous}
        icon={<ChevronLeft aria-hidden="true" />}
      />
      <span
        role="status"
        className="tnum min-w-16 whitespace-nowrap text-center text-muted text-xs"
      >
        {step.at} of {step.of}
      </span>
      <Step
        label="Next schedule"
        to={step.next}
        icon={<ChevronRight aria-hidden="true" />}
      />
    </div>
  );
}

function Step({
  label,
  to,
  icon,
}: {
  label: string;
  to: string | null;
  icon: React.ReactNode;
}) {
  return (
    <WithTooltip label={label}>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="text-muted aria-disabled:opacity-40"
        aria-label={label}
        // Not `disabled`: at the last one, focus stays where it's pressed.
        aria-disabled={to === null}
        onClick={() => stepTo(to)}
      >
        {icon}
      </Button>
    </WithTooltip>
  );
}
