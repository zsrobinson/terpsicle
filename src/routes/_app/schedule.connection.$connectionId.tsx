import { createFileRoute } from "@tanstack/react-router";
// Not the barrel: the route tree carries this schema to every page.
import { DrillSearchSchema } from "~/core/schema/schedule-url";
import { scheduleTitle } from "~/core/seo/tab-title";
import { ConnectionDetails } from "~/features/travel/connection-details";

// Connection details (SPEC §3.7): the walk between two back-to-back classes,
// drilled in over `?tab=` (Problems when absent). Opened from Problems and
// the calendar's pills.
export const Route = createFileRoute("/_app/schedule/connection/$connectionId")(
  {
    validateSearch: DrillSearchSchema,
    head: () => ({ meta: [{ title: scheduleTitle({ drill: "Connection" }) }] }),
    component: ConnectionDetails,
  },
);
