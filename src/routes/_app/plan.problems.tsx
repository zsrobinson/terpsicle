import { createFileRoute, redirect } from "@tanstack/react-router";

// The problems were a view of their own until Overview took them in: an old
// link lands there, with its semester.
export const Route = createFileRoute("/_app/plan/problems")({
  beforeLoad: () => {
    throw redirect({ to: "/plan", search: (prev) => prev, replace: true });
  },
});
