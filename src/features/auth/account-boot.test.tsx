import { QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { type ReactNode, useEffect } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { initAnalytics } from "~/lib/analytics";
import { createTestQueryClient } from "~/state/query/testing";
import { AccountBoot } from "./account-boot";

const capture = vi.hoisted(() => vi.fn());
vi.mock("~/lib/posthog-client", () => ({ startPostHog: () => ({ capture }) }));
// The real site's settings: anywhere else, nothing is counted.
vi.mock("~/lib/config", async (original) => ({
  ...(await original<typeof import("~/lib/config")>()),
  clientConfig: {
    mode: "production",
    dataSource: "live",
    posthogToken: "phc_test",
  },
}));

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

/** A page's route, which starts analytics once it's up. */
function Page(): ReactNode {
  useEffect(() => void initAnalytics(), []);
  return null;
}

// The account boot comes before the page in the root layout, so its effect
// runs first: the sign-in is counted before analytics has started.
it("counts a sign-in that lands before analytics has started", async () => {
  vi.spyOn(window.location, "hostname", "get").mockReturnValue("terpsicle.com");
  vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    Response.json({}, { status: 503 }),
  );
  window.history.replaceState(null, "", "/schedule?signed-in=1");
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <AccountBoot />
      <Page />
    </QueryClientProvider>,
  );
  await vi.waitFor(() =>
    expect(capture).toHaveBeenCalledWith("signin_completed", {
      firstOnDevice: true,
    }),
  );
  expect(capture).toHaveBeenCalledTimes(1);
});
