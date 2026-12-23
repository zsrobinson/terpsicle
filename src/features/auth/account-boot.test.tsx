import { onlineManager, QueryClientProvider } from "@tanstack/react-query";
import { act, render } from "@testing-library/react";
import { type ReactNode, useEffect } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { initAnalytics } from "~/lib/analytics";
import { createTestQueryClient } from "~/state/query/testing";
import { AccountBoot } from "./account-boot";
import { FLAGS_OFF, useAccount } from "./account-store";
import { ME_RETRY_MS } from "./me-query";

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
  vi.useRealTimers();
  onlineManager.setOnline(true);
  useAccount.setState({ status: "loading", user: null });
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

/** Every retry spent: the page has stopped asking. */
const spendRetries = () =>
  act(() =>
    vi.advanceTimersByTimeAsync(
      ME_RETRY_MS.reduce((sum, ms) => sum + ms, 0) + 1000,
    ),
  );

it.each([
  [
    "the connection is back",
    () => {
      onlineManager.setOnline(false);
      onlineManager.setOnline(true);
    },
  ],
  [
    "the page is looked at again",
    () => void window.dispatchEvent(new Event("visibilitychange")),
  ],
])("asks who's signed in again once %s", async (_when, comeBack) => {
  vi.useFakeTimers();
  let answers = false;
  const fetched = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    if (!answers) throw new TypeError("Failed to fetch");
    return Response.json({
      status: "signed-in",
      flags: { ...FLAGS_OFF, signIn: true },
      user: {
        id: "testudo",
        name: "Testudo Terrapin",
        email: "testudo@terpmail.umd.edu",
        isAdmin: false,
        createdAt: "2026-10-01T15:00:00.000Z",
      },
      pushPublicKey: null,
    });
  });
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <AccountBoot />
    </QueryClientProvider>,
  );
  await spendRetries();
  expect(useAccount.getState().status).toBe("signed-out");
  const asked = fetched.mock.calls.length;
  await spendRetries();
  expect(fetched).toHaveBeenCalledTimes(asked);

  answers = true;
  await act(async () => {
    comeBack();
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(useAccount.getState().status).toBe("signed-in");

  // Known now: coming back again asks nothing.
  const known = fetched.mock.calls.length;
  await act(async () => {
    comeBack();
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(fetched).toHaveBeenCalledTimes(known);
});
