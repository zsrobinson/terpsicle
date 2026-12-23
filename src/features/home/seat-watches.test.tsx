import { onlineManager, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fakeSeatWatchesClient,
  resetSeatWatches,
  seatAlertsAccount,
} from "~/features/alerts/testing";
import { SeatBell } from "~/features/course-details/seat-bell";
import {
  aMeUser,
  aPlan,
  aSeatWatch,
  fixtureTermId,
  mockDataSource,
} from "~/fixtures";
import { ApiCallError } from "~/server/fns/api";
import { createBucketDataSource } from "~/state/data-source";
import { connectPublished } from "~/state/query/published";
import { createTestQueryClient } from "~/state/query/testing";
import { renderInRouter } from "~/ui/test-utils";
import { TooltipProvider } from "~/ui/tooltip";
import { NO_LOCAL } from "./local";
import { TermSection } from "./schedule-section";
import { WithSeatWatches } from "./seat-watches";
import { readHomeSnapshot } from "./snapshot";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));
// The bell outside a router: the explainer's own tests are with the course
// panel's (course-details.test.tsx). Here it only needs its button.
vi.mock("~/features/course-details/watch-explainer", () => ({
  WatchExplainer: ({ onWatch }: { onWatch: () => void }) => (
    <button type="button" onClick={onWatch}>
      Watch for a seat
    </button>
  ),
}));

beforeEach(() => {
  resetSeatWatches();
});
afterEach(() => onlineManager.setOnline(true));

/** What Home's Schedule part gets: the term's watched sections, or "none yet". */
function HomeWatches({ termId = fixtureTermId }: { termId?: string }) {
  return (
    <WithSeatWatches termId={termId}>
      {(watches): ReactNode => (
        <output data-testid="home-watches">
          {watches === null
            ? "loading"
            : watches.map((w) => w.sectionKey).join(",") || "none"}
        </output>
      )}
    </WithSeatWatches>
  );
}

function renderHomeAndBell() {
  const client = createTestQueryClient();
  render(
    <QueryClientProvider client={client}>
      <TooltipProvider delayDuration={0}>
        <SeatBell termId={fixtureTermId} sectionKey="CMSC351-0101" />
        <HomeWatches />
      </TooltipProvider>
    </QueryClientProvider>,
  );
  return { user: userEvent.setup() };
}

const homeSays = () => screen.getByTestId("home-watches");

describe("Home's seat watches", () => {
  it("are the term's, from the same list Schedule's bells change: a watch shows on Home at once", async () => {
    const api = fakeSeatWatchesClient([
      aSeatWatch({ termId: "202608", sectionKey: "ENGL393-0101" }),
    ]);
    // The server is slow to answer: Home has it before then.
    api.watch.mockImplementationOnce(() => new Promise(() => {}));
    seatAlertsAccount(aMeUser());
    const { user } = renderHomeAndBell();
    // Another term's watch isn't this term's.
    await waitFor(() => expect(homeSays()).toHaveTextContent("none"));

    await user.click(
      screen.getByRole("button", { name: /^Watch for a seat.*0101$/ }),
    );
    // The term's first watch explains itself; its own button starts it.
    await user.click(
      await screen.findByRole("button", { name: "Watch for a seat" }),
    );
    expect(homeSays()).toHaveTextContent("CMSC351-0101");
    expect(api.list).toHaveBeenCalledOnce();
  });

  it("aren't asked for while signed out", () => {
    const api = fakeSeatWatchesClient([aSeatWatch()]);
    seatAlertsAccount(null);
    renderHomeAndBell();
    expect(homeSays()).toHaveTextContent("loading");
    expect(api.list).not.toHaveBeenCalled();
  });

  it.each(["fails", "waits for a connection"])(
    "stop holding a row when asking for them %s",
    async (how) => {
      connectPublished(createBucketDataSource(mockDataSource));
      const api = fakeSeatWatchesClient([]);
      if (how === "fails")
        api.list.mockRejectedValue(new ApiCallError("forbidden", 403));
      else onlineManager.setOnline(false);
      seatAlertsAccount(aMeUser());
      const plan = aPlan({ name: "Schedule A" });
      renderInRouter(
        <QueryClientProvider client={createTestQueryClient()}>
          <TermSection
            local={{ ...NO_LOCAL, plans: [plan] }}
            plan={plan}
            next={false}
            campus={null}
            now={0}
            snapshot={{ ...readHomeSnapshot(), rows: { watches: 1 } }}
          />
        </QueryClientProvider>,
        "/home",
      );
      await screen.findByRole("link", { name: "Schedule A" });
      await screen.findByText(/credits/);
      await waitFor(() =>
        expect(
          screen.queryByRole("status", { name: "Loading your seat watches" }),
        ).toBeNull(),
      );
      // Not counted as none: the next visit still holds the last one's rows.
      expect(readHomeSnapshot().rows?.watches).toBeUndefined();
    },
  );
});
