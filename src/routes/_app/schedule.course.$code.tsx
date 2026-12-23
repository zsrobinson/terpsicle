import { createFileRoute } from "@tanstack/react-router";
// Not the barrel: the route tree carries this schema to every page.
import { DrillSearchSchema } from "~/core/schema/schedule-url";
import { scheduleTitle } from "~/core/seo/tab-title";
import { ScheduleCourseDetails } from "~/features/course-details/schedule-course";

// Course details (SPEC §3.4), drilled in over `?tab=` (Courses when absent):
// `/schedule/course/CMSC351?tab=search`. The sidebar shows it over its tab.
// A `#grades`, `#about` or `#instructors` on arrival is where to land
// (`viewAt`, `schedule-view.ts`).
export const Route = createFileRoute("/_app/schedule/course/$code")({
  validateSearch: DrillSearchSchema,
  head: ({ params }) => ({
    meta: [{ title: scheduleTitle({ drill: params.code.toUpperCase() }) }],
  }),
  component: ScheduleCourseDetails,
});
