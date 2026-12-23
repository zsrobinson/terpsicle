import { createFileRoute } from "@tanstack/react-router";
import { scheduleTitle } from "~/core/seo/tab-title";
import { CoursesPanel } from "~/features/courses/courses-panel";

// The Courses tab (SPEC §3.1). Its panel shows in the sidebar
// (src/features/schedule/sidebar.tsx), in its own chunk, loaded on first use or on intent
// (hovering its rail tab).
export const Route = createFileRoute("/_app/schedule/courses")({
  head: () => ({ meta: [{ title: scheduleTitle({}) }] }),
  component: CoursesPanel,
});
