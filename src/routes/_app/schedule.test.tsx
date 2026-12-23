import "fake-indexeddb/auto";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
  stringifySearchWith,
} from "@tanstack/react-router";
import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RETURNING_FLAG_KEY } from "~/core/routing";
import {
  aFourYear,
  aFourYearEntry,
  aSavedCourse,
  fixtureTermId,
} from "~/fixtures";
import { useCatalog } from "~/state/catalog-store";
import { TerpsicleDb } from "~/state/db";
import { fourYearLinkDb } from "~/state/four-year-link";
import { createTestQueryClient } from "~/state/query/testing";
import { openPlanNow, resetStores } from "~/state/testing";
import { useWorkspace } from "~/state/workspace-store";
import { Toaster } from "~/ui/sonner";
import { TooltipProvider } from "~/ui/tooltip";
import { Route as AppRoute } from "../_app";
import { Route } from "./schedule";
import { Route as CoursesRoute } from "./schedule.courses";

// The real `/schedule` layout, opened at a URL as the address bar has it: the
// router reads `term=202701` as a number, and only the schema makes a term of
// it.

vi.mock("~/lib/analytics", () => ({ track: vi.fn(), initAnalytics: vi.fn() }));
vi.mock("~/lib/config", async (original) => {
  const real = await original<typeof import("~/lib/config")>();
  return {
    ...real,
    clientConfig: { ...real.clientConfig, dataSource: "mock" },
  };
});

function openSchedule(path: string) {
  const root = createRootRoute();
  const app = AppRoute.update({
    id: "/_app",
    getParentRoute: () => root,
  } as never);
  const schedule = Route.update({
    id: "/schedule",
    path: "/schedule",
    getParentRoute: () => app,
  } as never);
  const courses = CoursesRoute.update({
    id: "/courses",
    path: "/courses",
    getParentRoute: () => schedule,
  } as never);
  const router = createRouter({
    routeTree: root.addChildren([
      app.addChildren([schedule.addChildren([courses])]),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
    stringifySearch: stringifySearchWith(JSON.stringify),
  });
  const { unmount } = render(
    <QueryClientProvider client={createTestQueryClient()}>
      <TooltipProvider>
        <RouterProvider router={router} />
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>,
  );
  return { router, unmount };
}

/**
 * Holds each page's first read of what's saved until it's let go: the stores
 * are filled right after it. `letGo(0)` is the first page's.
 */
function holdReads() {
  const real = TerpsicleDb.prototype.transaction;
  const reads: (() => void)[] = [];
  vi.spyOn(TerpsicleDb.prototype, "transaction").mockImplementation(function (
    this: TerpsicleDb,
    ...args: unknown[]
  ) {
    const result = Reflect.apply(real, this, args) as Promise<unknown>;
    const tables = (args[1] as { name: string }[]).map((t) => t.name).sort();
    if (
      args[0] !== "r" ||
      tables.join() !== "blocks,courseColors,plans,settings"
    )
      return result;
    return (async () => {
      const rows = await result;
      await new Promise<void>((resolve) => reads.push(resolve));
      return rows;
    })();
  } as never);
  return {
    waiting: (count: number) =>
      waitFor(() => expect(reads).toHaveLength(count)),
    letGo: (page: number) =>
      act(async () => {
        reads[page]?.();
        await new Promise((resolve) => setTimeout(resolve, 0));
      }),
  };
}

const savedPlans = () => fourYearLinkDb().plans.toArray();
const returning = () => localStorage.getItem(RETURNING_FLAG_KEY);

beforeEach(async () => {
  localStorage.clear();
  resetStores();
  const db = fourYearLinkDb();
  await db.fourYear.clear();
  await db.settings.clear();
  await db.plans.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

it("Plan's View schedule opens the semester's schedule, and drops ?from=", async () => {
  await fourYearLinkDb().fourYear.put(
    aFourYear({ entries: [aFourYearEntry({ code: "CMSC351" })] }),
  );
  const { router } = openSchedule(
    `/schedule/courses?term=${fixtureTermId}&from=plan`,
  );
  expect(
    await screen.findByText(
      /^Schedule A has your course from your four-year plan/,
    ),
  ).toBeInTheDocument();
  expect(openPlanNow()?.courses).toEqual([aSavedCourse("CMSC351")]);
  await waitFor(() =>
    expect(router.state.location.search).not.toHaveProperty("from"),
  );
});

it("saves the plan a first visit makes, and marks the browser returning only once something's in it, when the term list is in before the saved plans are", async () => {
  const reads = holdReads();
  openSchedule("/schedule/courses");
  await reads.waiting(1);
  await waitFor(() => expect(useCatalog.getState().termsState).toBe("ready"));
  await reads.letGo(0);
  await waitFor(() => expect(openPlanNow()).toBeDefined());
  expect(returning()).toBeNull();
  const here = useWorkspace.getState().plans;
  await waitFor(async () => expect(await savedPlans()).toEqual(here));

  useWorkspace.setState({
    plans: here.map((plan) => ({ ...plan, courses: [aSavedCourse()] })),
  });
  expect(returning()).toBe("1");
});

it("a page left before its saved plans were read changes nothing in the next one", async () => {
  const reads = holdReads();
  const first = openSchedule("/schedule/courses");
  await reads.waiting(1);
  first.unmount();
  openSchedule("/schedule/courses");
  await reads.waiting(2);

  // The first one's read comes in, with a term to make a plan for: nobody's
  // there to save it, or to mark the browser returning, so none is made.
  await waitFor(() => expect(useCatalog.getState().termsState).toBe("ready"));
  await reads.letGo(0);
  expect({
    plans: useWorkspace.getState().plans.length,
    returning: returning(),
  }).toEqual({ plans: 0, returning: null });
  expect(useWorkspace.getState().hydrated).toBe(false);

  await reads.letGo(1);
  await waitFor(() => expect(openPlanNow()).toBeDefined());
  const here = useWorkspace.getState().plans;
  expect(here).toHaveLength(1);
  // An empty Schedule A is nobody's own work: nothing marks the browser.
  expect(returning()).toBeNull();
  await waitFor(async () => expect(await savedPlans()).toEqual(here));
});

it("nor when it comes in after a change made in the next one", async () => {
  const reads = holdReads();
  const first = openSchedule("/schedule/courses");
  await reads.waiting(1);
  first.unmount();
  openSchedule("/schedule/courses");
  await reads.waiting(2);
  await reads.letGo(1);
  await waitFor(() => expect(openPlanNow()).toBeDefined());
  const here = useWorkspace.getState().plans;
  await reads.letGo(0);
  expect(useWorkspace.getState().plans).toBe(here);
});
