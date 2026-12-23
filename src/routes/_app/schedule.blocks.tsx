import { createFileRoute, redirect } from "@tanstack/react-router";

// Blocks was a tab until December 2026 (docs/decisions.md, "Schedule has five
// tools"): they're the last group in Courses, so old links land there,
// replacing the entry.
export const Route = createFileRoute("/_app/schedule/blocks")({
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/schedule/courses", search, replace: true });
  },
});
