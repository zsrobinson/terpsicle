import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { useEffect } from "react";
// Not the barrels: the route tree carries these schemas to every page.
import { CoursePageSearchSchema } from "~/core/schema/course-page-url";
import { CourseCodeSchema } from "~/core/schema/primitives";
import { CoursePage } from "~/features/course-page/course-page";
import { initAnalytics } from "~/lib/analytics";

// A course's page (docs/decisions.md, "One page per course"): Courses ›
// CMSC131, opened from Home, Plan, Chat and search. Its plans and catalog
// live in this browser, as the scheduler's do, so it renders there only.
// `/courses/cmsc131` is the same page, spelled as Testudo spells it.
export const Route = createFileRoute("/courses/$code")({
  ssr: false,
  validateSearch: CoursePageSearchSchema,
  beforeLoad: ({ params, search }) => {
    const upper = params.code.toUpperCase();
    if (!CourseCodeSchema.safeParse(upper).success) throw notFound();
    if (upper !== params.code)
      throw redirect({
        to: "/courses/$code",
        params: { code: upper },
        search,
        replace: true,
      });
  },
  head: ({ params }) => ({
    meta: [
      { title: `${params.code.toUpperCase()} · Terpsicle` },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CourseRoute,
});

function CourseRoute() {
  const { code } = Route.useParams();
  const { tab } = Route.useSearch();
  useEffect(() => {
    void initAnalytics();
  }, []);
  return <CoursePage code={code} tab={tab ?? "sections"} />;
}
