import { createFileRoute, redirect } from "@tanstack/react-router";

// Sample plans are gone (the owner, Dec 9: "sample plans only has CS, not
// that it needs more but kind of silly to have a feature for that when
// there's only one, i'd rather you scrap it"). An old link lands on Plan.
export const Route = createFileRoute("/_app/plan/samples")({
  beforeLoad: () => {
    throw redirect({ to: "/plan", replace: true });
  },
});
