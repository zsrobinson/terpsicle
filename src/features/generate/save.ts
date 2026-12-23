import { courseColors, planCourseMeetings } from "~/core/color";
import { resultCourses } from "~/core/generate/result-plan";
import { nextPlanName } from "~/core/plans/naming";
import type {
  GeneratedPlan,
  GenerateRequest,
  LocalId,
  Plan,
  PlanCourse,
  TermId,
} from "~/core/schema";
import { createPlanFrom } from "~/features/schedule/actions";
import { track } from "~/lib/analytics";
import { useCatalog } from "~/state/catalog-store";
import type { CurrentPlan } from "~/state/hooks";
import { nowIso } from "~/state/ids";
import { useWorkspace } from "~/state/workspace-store";

// "Add as Plan C" (SPEC §3.9): generating creates plans, never edits one with
// anything on it. An empty open plan is filled instead ("Add to Plan A").
// The plan opens, with Undo in the toast.

/** A result as plan courses, from the term's loaded catalog. */
export function coursesOf(
  result: GeneratedPlan,
  request: GenerateRequest,
): PlanCourse[] {
  const index = useCatalog.getState().byTerm[request.termId]?.index;
  return index ? resultCourses(result, request, index) : [];
}

/** The name a new plan in the term gets: "Plan C". */
export function nextPlanNameIn(termId: TermId): string {
  return nextPlanName(
    useWorkspace
      .getState()
      .plans.filter((p) => p.termId === termId)
      .map((p) => p.name),
  );
}

/**
 * Whether adding a result fills this plan: it has no course on it, placed or
 * bookmarked. A second plan beside an empty one left the empty one main, so
 * Home, Chat and Plan said there were no classes. The term's blocks don't
 * count: they're on every plan in it, and stay.
 */
export function isEmptyPlan(plan: Pick<Plan, "courses">): boolean {
  return plan.courses.length === 0;
}

/**
 * Adds a result, in the colors the week previewed it in: into the open plan
 * when it's empty, else as a new plan, which opens. Returns the plan's id, or
 * null when the catalog's gone.
 */
export function addResult(
  result: GeneratedPlan,
  request: GenerateRequest,
  { plan, colors: stored }: Pick<CurrentPlan, "plan" | "colors">,
): LocalId | null {
  const courses = coursesOf(result, request);
  if (courses.length === 0) return null;
  const colors = courseColors(courses.map(planCourseMeetings), stored);
  let id = plan.id;
  if (isEmptyPlan(plan))
    useWorkspace
      .getState()
      .dispatch(
        { type: "plan/fill", planId: id, courses, colors, now: nowIso() },
        `Added to ${plan.name}`,
      );
  else
    id = createPlanFrom(request.termId, courses, {
      source: "generate",
      name: nextPlanNameIn(request.termId),
      colors,
    });
  track("generate_plans_saved", { count: 1 });
  return id;
}
