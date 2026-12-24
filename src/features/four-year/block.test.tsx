import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { aFourYear, aFourYearCreditEntry } from "~/fixtures";
import { createTestQueryClient } from "~/state/query/testing";
import { InRouter } from "~/ui/test-utils";
import { TooltipProvider } from "~/ui/tooltip";
import { EntryBlock } from "./block";
import { PlanModelProvider, PlanNavProvider, usePlanModel } from "./model";
import { activeDoc, INITIAL_FOUR_YEAR_STORE, useFourYear } from "./store";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

const lab = aFourYearCreditEntry({
  id: "entry_lab",
  title: "PHYSICS LAB",
  via: "transfer",
  credits: 1,
});

function Lab() {
  const doc = useFourYear(activeDoc);
  // biome-ignore lint/style/noNonNullAssertion: the test opens a doc first
  const model = usePlanModel(doc!, "2026-09-26", undefined);
  return (
    <PlanNavProvider
      value={{ search: { tab: "search" }, go: vi.fn(), back: vi.fn() }}
    >
      <PlanModelProvider value={model}>
        <ul>
          <EntryBlock entry={lab} status="done" />
        </ul>
      </PlanModelProvider>
    </PlanNavProvider>
  );
}

it("says one credit as one", () => {
  const doc = aFourYear({ entries: [lab] });
  useFourYear.setState({
    ...INITIAL_FOUR_YEAR_STORE,
    phase: "ready",
    history: { past: [], present: { docs: [doc] }, future: [] },
    activeId: doc.id,
  });
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <TooltipProvider>
        <InRouter>
          <Lab />
        </InRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  );
  expect(
    screen.getByRole("button", { name: /^Physics Lab.*credit/i }),
  ).toHaveAccessibleName(/ 1 credit$/);
});
