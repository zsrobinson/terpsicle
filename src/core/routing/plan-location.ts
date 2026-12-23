import type { PlanTab } from "~/core/schema/plan-url";

// Plan's routes (src/routes/_app/plan.*.tsx): one per place, Progress at
// `/plan` itself, with the search params of ~/core/schema/plan-url on all
// of them. Each view's route names its view in `staticData.planView`, which
// is how the page knows which one is open.

/** Each view's route. */
export const PLAN_VIEW_PATHS = {
  progress: "/plan",
  problems: "/plan/problems",
  search: "/plan/search",
  import: "/plan/import",
} as const satisfies Record<PlanTab, string>;
