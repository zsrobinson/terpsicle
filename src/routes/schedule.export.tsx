import { createFileRoute, redirect } from "@tanstack/react-router";

// The Register tab's old address: links and bookmarks land on the tab,
// replacing the entry.
export const Route = createFileRoute("/schedule/export")({
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/schedule/register", search, replace: true });
  },
});
