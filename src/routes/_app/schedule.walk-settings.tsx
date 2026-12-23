import { createFileRoute } from "@tanstack/react-router";
// Not the barrel: the route tree carries this schema to every page.
import { DrillSearchSchema } from "~/core/schema/schedule-url";
import { scheduleTitle } from "~/core/seo/tab-title";
import { WalkSettings } from "~/features/travel/walk-settings";

// Walk settings (SPEC §3.7): pace, accessible routes and extra time, drilled
// in over `?tab=` (Problems when absent). Opened from Problems' Walks group
// and a connection's details. Settings › Travel times is the same form.
export const Route = createFileRoute("/_app/schedule/walk-settings")({
  validateSearch: DrillSearchSchema,
  head: () => ({
    meta: [{ title: scheduleTitle({ drill: "Walk settings" }) }],
  }),
  component: WalkSettings,
});
