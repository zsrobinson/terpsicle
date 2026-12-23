import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { FLAGS_OFF, useAccount } from "~/features/auth/account-store";
import { TooltipProvider } from "~/ui/tooltip";
import { AppFrame } from "./app-frame";
import type { MissingPageData } from "./missing-page-data";
import { NotFoundPage } from "./not-found-page";

// The missing page (docs/PRODUCT-MODEL.md §3): the address, the closest
// match when the loader found one, then the products.

async function show(data?: MissingPageData) {
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <AppFrame>
          <NotFoundPage data={data} />
        </AppFrame>
      ),
    }),
    history: createMemoryHistory({ initialEntries: ["/x"] }),
  });
  render(
    <TooltipProvider delayDuration={0}>
      <RouterProvider router={router} />
    </TooltipProvider>,
  );
  await screen.findByRole("heading", {
    name: "Nothing's at this address",
    level: 1,
  });
}

const products = () =>
  within(screen.getByRole("navigation", { name: "Where to go" }));

describe("the missing page", () => {
  beforeEach(() => {
    // The account known: the products wait for its flags (round 18).
    useAccount.setState({
      status: "signed-out",
      flags: { ...FLAGS_OFF, reviewsPages: true },
    });
  });

  it("offers the course the address names first", async () => {
    await show({
      address: "/class/cmsc-351",
      course: { code: "CMSC351", title: "Algorithms" },
      instructor: null,
    });
    expect(screen.getByText("/class/cmsc-351")).toBeInTheDocument();
    expect(
      screen.getByText("We checked every floor of McKeldin."),
    ).toBeInTheDocument();
    expect(screen.getByText(/Did you mean/)).toHaveTextContent(
      "Did you mean CMSC351, Algorithms?",
    );
    expect(screen.getByRole("link", { name: "View CMSC351" })).toHaveAttribute(
      "href",
      "/schedule/course/CMSC351",
    );
    expect(products().getByRole("link", { name: "Schedule" })).toBeVisible();
  });

  it("offers an instructor's reviews, on PlanetTerp while ours are off", async () => {
    useAccount.setState({ flags: { ...FLAGS_OFF, reviewsPages: false } });
    await show({
      address: "/prof/goldman-aaron",
      course: null,
      instructor: { id: "goldman_aaron", name: "Aaron Goldman" },
    });
    expect(screen.getByText(/Did you mean/)).toHaveTextContent(
      "Did you mean Aaron Goldman?",
    );
    expect(screen.getByRole("link", { name: "View reviews" })).toHaveAttribute(
      "href",
      "https://planetterp.com/professor/goldman_aaron",
    );
  });

  it("links an instructor's own page while ours are on", async () => {
    await show({
      address: "/prof/goldman-aaron",
      course: null,
      instructor: { id: "goldman_aaron", name: "Aaron Goldman" },
    });
    expect(screen.getByRole("link", { name: "View reviews" })).toHaveAttribute(
      "href",
      "/reviews/goldman-aaron",
    );
  });

  it("shows the products alone when nothing matches, and no address it wasn't given", async () => {
    await show();
    expect(screen.queryByText(/Did you mean/)).toBeNull();
    expect(within(screen.getByRole("main")).queryByRole("button")).toBeNull();
    expect(products().getAllByRole("listitem").length).toBeGreaterThanOrEqual(
      4,
    );
  });
});
