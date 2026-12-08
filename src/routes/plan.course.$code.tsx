import { createFileRoute, notFound } from "@tanstack/react-router";
import { PlanDrillSearchSchema } from "~/core/schema/plan-url";
// Not the barrels: the route tree carries these to every page.
import { CourseCodeSchema } from "~/core/schema/primitives";
import { PlanCourseDrill } from "~/features/four-year/course-drill";

// A course in Plan (docs/PRODUCT-MODEL.md §2.6): course details in the
// sidebar, drilled in over `?tab=` (GenEd when absent), with one Back to
// it: `/plan/course/CMSC351?tab=search`. The layout (plan.tsx) keeps the
// view under it and the params every view keeps.
export const Route = createFileRoute("/plan/course/$code")({
  validateSearch: PlanDrillSearchSchema,
  // `/plan/course/cmsc131` is the same course, spelled as Testudo spells it.
  beforeLoad: ({ params }) => {
    if (!CourseCodeSchema.safeParse(params.code.toUpperCase()).success)
      throw notFound();
  },
  component: PlanCourseRoute,
});

function PlanCourseRoute() {
  const { code } = Route.useParams();
  return <PlanCourseDrill code={CourseCodeSchema.parse(code.toUpperCase())} />;
}
