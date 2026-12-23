// Rendering helpers for the shell's UI tests. Not used by the app.

import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  type AnyRouter,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  type RouteComponent,
  RouterProvider,
  redirect,
  stringifySearchWith,
} from "@tanstack/react-router";
import { act, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createContext, useContext, useState } from "react";
import { onTestFinished } from "vitest";
import {
  canonicalScheduleLocation,
  TAB_PATHS,
} from "~/core/routing/schedule-location";
import type { RailTab } from "~/core/schema";
import {
  DrillSearchSchema,
  GenerateTabSearchSchema,
  LegacyScheduleSearchSchema,
  ScheduleSearchSchema,
  SearchTabSearchSchema,
} from "~/core/schema/schedule-url";
import { AppFrame } from "~/features/site/app-frame";
import { useCatalog } from "~/state/catalog-store";
import type { DrillKind } from "~/state/drill";
import { loadStores } from "~/state/testing";
import { useUi } from "~/state/ui-store";
import { Toaster } from "~/ui/sonner";
import { TooltipProvider } from "~/ui/tooltip";
import { AppShell, type AppShellProps } from "./app-shell";
import { goTo } from "./schedule-nav";

/** Components for the scheduler's routes, as its route files give them. */
export interface ShellRoutes {
  tabs?: Partial<Record<RailTab, RouteComponent>>;
  drills?: Partial<Record<DrillKind, RouteComponent>>;
}

const DRILL_PATHS: Record<DrillKind, string> = {
  course: "course/$code",
  connection: "connection/$connectionId",
  block: "block/$blockId",
  "walk-settings": "walk-settings",
  "generated-plan": "result/$resultId",
};

const PropsContext = createContext<AppShellProps>({});

function FrameRoute() {
  return (
    <AppFrame>
      <Outlet />
    </AppFrame>
  );
}

function ScheduleRoute() {
  return <AppShell {...useContext(PropsContext)} />;
}

/**
 * The scheduler's route tree as src/routes/_app/schedule.*.tsx has it (same ids,
 * search schemas and old-URL redirect), with the given components.
 */
export function createScheduleRouter(
  routes: ShellRoutes = {},
  path = "/schedule/courses",
): AnyRouter {
  const root = createRootRoute();
  // The layout every page is under (src/routes/_app.tsx), which is part of
  // each route's id.
  const app = createRoute({
    getParentRoute: () => root,
    id: "_app",
    component: FrameRoute,
  });
  const schedule = createRoute({
    getParentRoute: () => app,
    path: "schedule",
    validateSearch: ScheduleSearchSchema,
    component: ScheduleRoute,
  });
  const index = createRoute({
    getParentRoute: () => schedule,
    path: "/",
    validateSearch: LegacyScheduleSearchSchema,
    beforeLoad: ({ search }) => {
      const location = canonicalScheduleLocation(search);
      if (location) throw redirect({ ...location, replace: true } as never);
    },
  });
  const tabs = (Object.keys(TAB_PATHS) as RailTab[]).map((tab) =>
    createRoute({
      getParentRoute: () => schedule,
      path: tab,
      ...(tab === "search" ? { validateSearch: SearchTabSearchSchema } : {}),
      ...(tab === "generate"
        ? { validateSearch: GenerateTabSearchSchema }
        : {}),
      ...(routes.tabs?.[tab] ? { component: routes.tabs[tab] } : {}),
    }),
  );
  const drills = (Object.keys(DRILL_PATHS) as DrillKind[]).map((kind) =>
    createRoute({
      getParentRoute: () => schedule,
      path: DRILL_PATHS[kind],
      validateSearch: DrillSearchSchema,
      ...(routes.drills?.[kind] ? { component: routes.drills[kind] } : {}),
    }),
  );
  return createRouter({
    routeTree: root.addChildren([
      app.addChildren([schedule.addChildren([index, ...tabs, ...drills])]),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
    stringifySearch: stringifySearchWith(JSON.stringify),
  });
}

let current: AnyRouter | null = null;

/** Waits for the router to settle after a navigation (a click, Back). */
export async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 50 && current?.state.status !== "idle"; i++)
      await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** The URL the shell is on: `/schedule/course/CMSC351?tab=search`. */
export function currentPath(): string {
  const location = current?.history.location;
  return location ? `${location.pathname}${location.search}` : "";
}

/** Several features' routes as one. */
function mergeRoutes(
  routes: ShellRoutes | readonly ShellRoutes[],
): ShellRoutes {
  const list = Array.isArray(routes) ? routes : [routes as ShellRoutes];
  return {
    tabs: Object.assign({}, ...list.map((r) => r.tabs ?? {})),
    drills: Object.assign({}, ...list.map((r) => r.drills ?? {})),
  };
}

/** Opens a tab, as its rail button would (without the analytics). */
export function showTab(tab: RailTab): void {
  act(() => {
    useUi.getState().setSidebarOpen(true);
    goTo({ tab, drill: null });
  });
}

/** The shell on the stub catalog with nothing saved yet, plus the toaster. */
export async function renderShell({
  routes = {},
  path = "/schedule/courses",
  termLoading = false,
  ...props
}: AppShellProps & {
  /** The term's departments are still coming in (`TermCatalog.settled`). */
  termLoading?: boolean;
  routes?: ShellRoutes | readonly ShellRoutes[];
  /** Where the shell opens. */
  path?: string;
} = {}): Promise<{
  user: ReturnType<typeof userEvent.setup>;
  router: AnyRouter;
  setProps: (next: AppShellProps) => void;
  /** The shell's query client, for a test to load published data into. */
  queryClient: QueryClient;
}> {
  // The shell's query client is the catalog's, as the router's is in the app.
  const queryClient = await loadStores();
  if (termLoading) {
    const { ensureTerm } = useCatalog.getState();
    useCatalog.setState({ ensureTerm: () => new Promise(() => {}) });
    onTestFinished(() => useCatalog.setState({ ensureTerm }));
  }
  const user = userEvent.setup();
  const router = createScheduleRouter(mergeRoutes(routes), path);
  current = router;
  await router.load();
  let setShellProps: (next: AppShellProps) => void = () => {};
  function Tree() {
    const [shellProps, set] = useState<AppShellProps>(props);
    setShellProps = set;
    return (
      <QueryClientProvider client={queryClient}>
        <TooltipProvider delayDuration={0}>
          <PropsContext.Provider value={shellProps}>
            <RouterProvider router={router} />
          </PropsContext.Provider>
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    );
  }
  render(<Tree />);
  await settle();
  /** Re-renders with new props, as a URL change would. */
  const setProps = (next: AppShellProps) => act(() => setShellProps(next));
  return { user, router, setProps, queryClient };
}

/**
 * This browser's plans and prefs have been read, as the scheduler's boot
 * says once they have (./boot): the URL is followed from here, and the
 * term picker draws the term (until then, the frame snapshot's).
 */
export async function restoreLocalState(): Promise<void> {
  act(() => useUi.setState({ restored: true }));
  await settle();
}
