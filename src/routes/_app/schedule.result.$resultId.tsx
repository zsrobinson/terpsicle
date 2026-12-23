import { createFileRoute } from "@tanstack/react-router";
// Not the barrel: the route tree carries this schema to every page.
import { DrillSearchSchema } from "~/core/schema/schedule-url";
import { scheduleTitle } from "~/core/seo/tab-title";
import { ResultDetails } from "~/features/generate/result-details";

// Generate reruns the saved inputs on reload, matching the option by section keys.
export const Route = createFileRoute("/_app/schedule/result/$resultId")({
  validateSearch: DrillSearchSchema,
  head: () => ({ meta: [{ title: scheduleTitle({}) }] }),
  component: ResultDetails,
});
