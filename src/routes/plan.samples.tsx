import { createFileRoute, redirect } from "@tanstack/react-router";

// There's no sample plans page any more: an old link lands on Plan.
export const Route = createFileRoute("/plan/samples")({
  beforeLoad: () => {
    throw redirect({ to: "/plan", replace: true });
  },
});
