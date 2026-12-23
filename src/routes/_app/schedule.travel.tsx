import { createFileRoute, redirect } from "@tanstack/react-router";

// Travel was a tab until December 2026 (docs/decisions.md, "Schedule has five
// tools"): its walks are a group in Problems, so old links land there,
// replacing the entry.
export const Route = createFileRoute("/_app/schedule/travel")({
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/schedule/problems", search, replace: true });
  },
});
