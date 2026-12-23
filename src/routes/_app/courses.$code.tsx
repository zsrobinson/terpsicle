import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
// Not the barrels: the route tree carries these to every page.
import { scheduleCourseLocation } from "~/core/routing/course-link";
import { CourseLinkSearchSchema } from "~/core/schema/course-link-url";
import { CourseCodeSchema } from "~/core/schema/primitives";
import { registeringTermId } from "~/lib/registering-term";

// An old course link (`/courses/CMSC351?view=grades`; docs/PRODUCT-MODEL.md
// §2.6): a course opens in the workbench that can act on it, so this is
// no page, only a redirect to Schedule's drill-in, in the term students are
// registering for, over Courses so Back stays in Schedule. Where the link
// pointed (`?view=`, or the old page's `?tab=`) becomes a hash, which the
// scheduler turns into its jump on arrival.
//
// A redirect from the loader, not from an effect: this route renders on
// the server, so a first visit gets a 307 before any HTML and nothing
// hydrates here. PR 405 waited for an effect because the server never
// sees a URL's hash; this redirect is decided by the path and query alone,
// which it does see. Not permanent: the registering term moves.
export const Route = createFileRoute("/_app/courses/$code")({
  validateSearch: CourseLinkSearchSchema,
  // `/courses/cmsc131` is the same course, spelled as Testudo spells it.
  beforeLoad: ({ params }) => {
    if (!CourseCodeSchema.safeParse(params.code.toUpperCase()).success)
      throw notFound();
  },
  loaderDeps: ({ search }) => ({ view: search.view ?? search.tab }),
  // The term list's read is the loader's own chunk: none of it loads with
  // other pages.
  codeSplitGroupings: [["loader"]],
  loader: async ({ params, deps, serverContext }) => {
    const code = CourseCodeSchema.parse(params.code.toUpperCase());
    const term = await registeringTermId(serverContext);
    throw redirect({
      ...scheduleCourseLocation(code, term, deps.view),
      replace: true,
    });
  },
  head: () => ({ meta: [{ name: "robots", content: "noindex" }] }),
});
