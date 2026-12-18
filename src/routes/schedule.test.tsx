import "fake-indexeddb/auto";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
  stringifySearchWith,
} from "@tanstack/react-router";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import {
  aFourYear,
  aFourYearEntry,
  aSavedCourse,
  fixtureTermId,
} from "~/fixtures";
import { fourYearLinkDb } from "~/state/four-year-link";
import { createTestQueryClient } from "~/state/query/testing";
import { openPlanNow, resetStores } from "~/state/testing";
import { Toaster } from "~/ui/sonner";
import { TooltipProvider } from "~/ui/tooltip";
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
  const schedule = Route.update({
    id: "/schedule",
    path: "/schedule",
    getParentRoute: () => root,
  } as never);
  const courses = CoursesRoute.update({
    id: "/courses",
    path: "/courses",
    getParentRoute: () => schedule,
  } as never);
  const router = createRouter({
    routeTree: root.addChildren([schedule.addChildren([courses])]),
    history: createMemoryHistory({ initialEntries: [path] }),
    stringifySearch: stringifySearchWith(JSON.stringify),
  });
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <TooltipProvider>
        <RouterProvider router={router} />
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>,
  );
  return router;
}

beforeEach(async () => {
  localStorage.clear();
  resetStores();
  const db = fourYearLinkDb();
  await db.fourYear.clear();
  await db.settings.clear();
});

it("Plan's View schedule opens the semester's schedule, and drops ?from=", async () => {
  await fourYearLinkDb().fourYear.put(
    aFourYear({ entries: [aFourYearEntry({ code: "CMSC351" })] }),
  );
  const router = openSchedule(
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
