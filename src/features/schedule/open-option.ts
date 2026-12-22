import { useMemo } from "react";
import { optionCourses } from "~/core/generate/result-plan";
import type { Plan } from "~/core/schema";
import { optionLabel, useGenerateRun } from "~/state/generate-run-store";
import { useCurrentPlan, useTermCatalog } from "~/state/hooks";
import { useInView } from "./schedule-view";

// The generated option open in the drawer (`/schedule/result/$resultId`), as
// the week and the drawer's note show it: worked out from the address, where
// they're drawn, in the same render as the tap that opened it. The option's
// details are a drill-in whose chunk and first render can come seconds later
// on a slow phone, and the week waited for them to publish it: the plain
// schedule's scale, then the option's, a layout shift with no tap near it.

/** The open option, as a plan to preview; its label once its rank is known. */
export interface OpenOption {
  plan: Plan;
  /** "Option 3"; null until the run that ranks it is in (a reload). */
  label: string | null;
}

/** The generated option open in the drawer, or null (none, gone, not known yet). */
export function useOpenOption(): OpenOption | null {
  const resultId = useInView(({ drill }) =>
    drill?.kind === "generated-plan" ? drill.resultId : null,
  );
  const current = useCurrentPlan();
  const index = useTermCatalog(current?.termId ?? null)?.index;
  const status = useGenerateRun((s) => s.status);
  const plan = current?.plan ?? null;
  const termId = current?.termId ?? null;
  return useMemo(() => {
    if (!resultId || !plan || !index) return null;
    // A run for another term ranks none of this one's options.
    const run =
      status.kind === "done" && status.request.termId === termId
        ? { results: status.result.results, request: status.request }
        : null;
    const option = optionCourses(resultId, run, index);
    if (!option) return null;
    const label = option.rank === null ? null : optionLabel(option.rank);
    return {
      plan: { ...plan, courses: option.courses, name: label ?? plan.name },
      label,
    };
  }, [resultId, plan, index, status, termId]);
}
