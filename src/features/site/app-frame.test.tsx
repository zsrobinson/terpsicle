import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { PageBar } from "~/components/page-bar";
import { FLAGS_OFF, useAccount } from "~/features/auth/account-store";
import { TooltipProvider } from "~/ui/tooltip";
import { AppFrame } from "./app-frame";

// The bar is one thing across the products (src/routes/_app.tsx): a page
// brings only its own context and actions, and takes them when it goes.

/** Todo, slow to arrive, and Plan, each with its own part of the bar. */
function renderFrame(path: string) {
  let arrive = () => {};
  const wait = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  const root = createRootRoute({
    component: () => (
      <AppFrame>
        <Outlet />
      </AppFrame>
    ),
  });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: "/plan",
        component: () => (
          <>
            <PageBar
              heading="Plan"
              context={<p>Plan's context</p>}
              share={<button type="button">Share plan</button>}
            />
            <p>Plan's page</p>
          </>
        ),
      }),
      createRoute({
        getParentRoute: () => root,
        path: "/todo",
        loader: () => wait,
        component: () => (
          <>
            <PageBar context={<p>Todo's context</p>} />
            <p>Todo's page</p>
          </>
        ),
      }),
      createRoute({
        getParentRoute: () => root,
        path: "/settings",
        component: () => <p>Settings' page</p>,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
    // The page before stays until this one's ready, as a quick click has it.
    defaultPendingMs: 60_000,
  });
  render(
    <TooltipProvider delayDuration={0}>
      <RouterProvider router={router} />
    </TooltipProvider>,
  );
  return { router, arrive: () => act(async () => arrive()) };
}

const bar = () => screen.getByRole("banner");
const product = (name: string) =>
  within(screen.getByRole("navigation", { name: "Products" })).getByRole(
    "link",
    { name },
  );

beforeEach(() => {
  useAccount.setState({
    status: "signed-out",
    flags: { ...FLAGS_OFF, todo: true },
    user: null,
  });
});

describe("AppFrame", () => {
  it("keeps the bar and the focus as products change, and the page's part with its page", async () => {
    const { arrive } = renderFrame("/plan");
    await screen.findByText("Plan's page");
    const drawn = bar();
    const todo = product("Todo");
    expect(product("Plan")).toHaveAttribute("aria-current", "page");
    expect(within(drawn).getByText("Plan's context")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Plan" }),
    ).toBeInTheDocument();

    await userEvent.click(todo);
    // The product answers the click; the rest is still the page on screen's.
    expect(todo).toHaveAttribute("aria-current", "page");
    expect(product("Plan")).not.toHaveAttribute("aria-current");
    expect(within(drawn).getByText("Plan's context")).toBeInTheDocument();

    await arrive();
    await screen.findByText("Todo's page");
    expect(bar()).toBe(drawn);
    expect(product("Todo")).toBe(todo);
    expect(todo).toHaveFocus();
    expect(within(drawn).getByText("Todo's context")).toBeInTheDocument();
    expect(within(drawn).queryByText("Plan's context")).toBeNull();
    expect(screen.queryByRole("button", { name: "Share plan" })).toBeNull();
  });

  it("clears the last page's part for a page with none of its own", async () => {
    const { router } = renderFrame("/plan");
    await screen.findByText("Plan's page");
    await act(() => router.navigate({ to: "/settings" as never }));
    expect(await screen.findByText("Settings' page")).toBeInTheDocument();
    expect(within(bar()).queryByText("Plan's context")).toBeNull();
    expect(within(bar()).queryByRole("link", { current: "page" })).toBeNull();
  });
});
