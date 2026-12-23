import { createFileRoute } from "@tanstack/react-router";
// Not the barrel: the route tree carries this schema to every page.
import { DrillSearchSchema } from "~/core/schema/schedule-url";
import { scheduleTitle } from "~/core/seo/tab-title";
import { BlockDetails } from "~/features/blocks/block-details";

// A block's form (SPEC §3.8), drilled in over `?tab=` (Courses when absent):
// `/schedule/block/new` adds one, `/schedule/block/<id>` edits it. Opened from
// Courses' Blocks group, the calendar and Problems.
export const Route = createFileRoute("/_app/schedule/block/$blockId")({
  validateSearch: DrillSearchSchema,
  head: ({ params }) => ({
    meta: [
      {
        title: scheduleTitle({
          drill: params.blockId === "new" ? "New block" : "Block",
        }),
      },
    ],
  }),
  component: BlockDetails,
});
