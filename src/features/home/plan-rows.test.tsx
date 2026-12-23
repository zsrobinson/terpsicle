import { QueryClientProvider } from "@tanstack/react-query";
import { act, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { FLAGS_OFF, useAccount } from "~/features/auth/account-store";
import { aMeUser, aPlan, mockDataSource } from "~/fixtures";
import { createBucketDataSource } from "~/state/data-source";
import { connectPublished } from "~/state/query/published";
import { createTestQueryClient } from "~/state/query/testing";
import { renderInRouter } from "~/ui/test-utils";
import { NO_LOCAL } from "./local";
import { TermSection } from "./schedule-section";
import { readHomeSnapshot } from "./snapshot";

// The seat watches' code never arrives here.
vi.mock("./seat-watches", () => {
  throw new TypeError("Failed to fetch");
});

it("keeps the plan's row when the seat watches around it don't load, and stops waiting for them", async () => {
  connectPublished(createBucketDataSource(mockDataSource));
  useAccount.setState({
    status: "signed-in",
    user: aMeUser(),
    flags: { ...FLAGS_OFF, signIn: true, seatAlerts: true },
  });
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
  await act(async () => vi.dynamicImportSettled());
  expect(screen.getByRole("link", { name: "Schedule A" })).toBeInTheDocument();
  expect(
    screen.queryByRole("status", { name: "Loading your seat watches" }),
  ).toBeNull();
});
