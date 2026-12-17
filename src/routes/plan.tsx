import {
  createFileRoute,
  Outlet,
  useChildMatches,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import { useEffect, useMemo } from "react";
import { planCourseLocation } from "~/core/routing/course-link";
import { PLAN_VIEW_PATHS } from "~/core/routing/plan-location";
// Not the barrels: the route tree carries these schemas to every page.
import {
  PlanDrillSearchSchema,
  PlanSamplesSearchSchema,
  type PlanSearch,
  PlanSearchSchema,
  type PlanTab,
} from "~/core/schema/plan-url";
import { CourseCodeSchema } from "~/core/schema/primitives";
import { planHead } from "~/core/seo/products";
import { PlanPage } from "~/features/four-year";
import type {
  PlanNav,
  PlanNavOptions,
  PlanPlace,
  SamplePreview,
} from "~/features/four-year/model";
import { initAnalytics } from "~/lib/analytics";
import { routeHead } from "~/lib/route-head";

// Terpsicle Plan (docs/V3.md §1.1, docs/PRODUCT-MODEL.md §3): the four-year
// plan, on the scheduler's workbench. Each tool on its rail is a child
// route (plan.index.tsx is Progress, plan.<view>.tsx the rest) whose panel
// shows in the sidebar, where this layout puts its <Outlet />, and so are
// Samples (a panel view off the rail) and a course opened over a view
// (plan.course.$code.tsx); Import is a reading page of its own, drawn by
// the page in the workbench's place. The search params every view keeps
// are here. It lives in this browser's IndexedDB, so it
// renders in the browser only.
export const Route = createFileRoute("/plan")({
  ssr: false,
  validateSearch: PlanSearchSchema,
  // Rendered on the server though the page isn't; every view is /plan.
  head: () => routeHead(planHead()),
  component: PlanRoute,
});

/** Marks a history entry the in-app Back may leave with the browser's Back. */
const DRILL_KEY = "planDrill";

/** The course drill-in's route (plan.course.$code.tsx). */
const COURSE_ROUTE = "/plan/course/$code";

/** Samples' route (plan.samples.tsx), whose `?sample=` the semesters preview. */
const SAMPLES_ROUTE = "/plan/samples";

type Patch = Partial<PlanSearch> & { readonly tab?: PlanTab | undefined };

/**
 * Where a move lands: a course open over a view is its drill-in's route
 * with the view as `?tab=`; anything else is the view's own route. The
 * layout's params ride along, less the ones the path now says.
 */
function placeOf(here: PlanPlace, patch: Patch) {
  const { tab: nextTab, course: _course, ...rest } = patch;
  const tab = "tab" in patch ? (nextTab ?? "progress") : here.tab;
  const course = "course" in patch ? patch.course : here.course;
  // Samples' pick is its own route's: leaving Samples leaves it behind.
  const search = (prev: Record<string, unknown>) => {
    const { tab: _t, course: _c, sample: _s, ...kept } = prev;
    return { ...kept, ...rest } as PlanSearch;
  };
  return course
    ? {
        ...planCourseLocation(course, tab),
        search: (prev: Record<string, unknown>) => ({
          ...search(prev),
          ...planCourseLocation(course, tab).search,
        }),
      }
    : { to: PLAN_VIEW_PATHS[tab], search };
}

function PlanRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const router = useRouter();

  useEffect(() => {
    void initAnalytics();
  }, []);

  // The open view: its route says which (`staticData.planView`); a course
  // drill-in says which view it's over (`?tab=`).
  const viewTab = useChildMatches({
    select: (matches) => matches[0]?.staticData.planView,
  });
  const drillTab = useChildMatches({
    select: (matches) =>
      matches[0]?.routeId === COURSE_ROUTE
        ? PlanDrillSearchSchema.parse(matches[0].search).tab
        : undefined,
  });
  const drillCode = useChildMatches({
    select: (matches) => {
      const match = matches[0];
      if (match?.routeId !== COURSE_ROUTE) return undefined;
      const { code } = match.params as { code?: string };
      const parsed = CourseCodeSchema.safeParse(code?.toUpperCase());
      return parsed.success ? parsed.data : undefined;
    },
  });
  const tab: PlanTab = viewTab ?? drillTab ?? "progress";
  // The sample Samples has picked, with the samples its loader brought: the
  // semesters preview it as ghosts.
  const sampleId = useChildMatches({
    select: (matches) =>
      matches[0]?.routeId === SAMPLES_ROUTE
        ? PlanSamplesSearchSchema.parse(matches[0].search).sample
        : undefined,
  });
  const samples = useChildMatches({
    select: (matches) =>
      matches[0]?.routeId === SAMPLES_ROUTE
        ? (matches[0].loaderData as readonly SamplePreview[] | undefined)
        : undefined,
  });
  const preview = useMemo(
    () => samples?.find((t) => t.id === sampleId) ?? null,
    [sampleId, samples],
  );
  // A link from before the course's route (`/plan?course=CMSC351`) shows
  // the course at once, and moves to its route in place.
  const course = drillCode ?? search.course;
  const nav = useMemo<PlanNav>(() => {
    const here: PlanPlace = { ...search, course, tab };
    return {
      search: here,
      go: (patch, options: PlanNavOptions = {}) => {
        // One course's details for another takes its place in history, so
        // Back closes to the view rather than walking every course you
        // looked at (the owner, Dec 9: "a million things in the history to
        // click back through"). Deeper moves still push.
        const sibling =
          options.drill === true &&
          (here.course !== undefined || here.credit !== undefined) &&
          (patch.course !== undefined || patch.credit !== undefined);
        void navigate({
          ...placeOf(here, patch),
          replace: options.replace ?? sibling,
          ...(options.drill
            ? {
                state: (prev: Record<string, unknown>) => ({
                  ...prev,
                  [DRILL_KEY]: true,
                }),
              }
            : {}),
        } as never);
      },
      back: (patch) => {
        const state = router.history.location.state as unknown as Record<
          string,
          unknown
        >;
        if (state[DRILL_KEY] === true) router.history.back();
        else void navigate({ ...placeOf(here, patch), replace: true } as never);
      },
    };
  }, [search, course, tab, navigate, router]);

  useEffect(() => {
    if (drillCode || !search.course) return;
    void navigate({
      ...placeOf({ ...search, tab }, { course: search.course }),
      replace: true,
      state: (prev: Record<string, unknown>) => prev,
    } as never);
  }, [drillCode, search, tab, navigate]);

  return <PlanPage nav={nav} view={<Outlet />} preview={preview} />;
}
