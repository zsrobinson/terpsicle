import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TermId } from "~/core/schema";
import type { SeatsFreshness as Freshness } from "~/state/data-hooks";
import { TooltipProvider } from "~/ui/tooltip";
import { LIVE_DOT_MS, SeatsFreshness } from "./seats-freshness";

const NOW = Date.parse("2026-12-05T15:00:00Z");
let fresh: Freshness;

vi.mock("~/state/data-hooks", () => ({
  useSeatsFreshness: () => fresh,
  useNow: () => NOW,
}));

afterEach(() => vi.clearAllMocks());

function show(asOf: string, text: string) {
  fresh = { state: "live", text, asOf };
  render(
    <TooltipProvider>
      <SeatsFreshness termId={"202701" as TermId} />
    </TooltipProvider>,
  );
}

describe("SeatsFreshness", () => {
  it("wears the live dot while Testudo's count is recent", () => {
    show(new Date(NOW - 2 * 60_000).toISOString(), "Seats as of 2 minutes ago");
    expect(screen.getByText("Seats as of 2 minutes ago")).toBeInTheDocument();
    expect(screen.getByTestId("seats-live")).toBeInTheDocument();
  });

  it("says an old count's age without the dot", () => {
    show(
      new Date(NOW - LIVE_DOT_MS - 60_000).toISOString(),
      "Seats as of 7 hours ago",
    );
    expect(screen.getByText("Seats as of 7 hours ago")).toBeInTheDocument();
    expect(screen.queryByTestId("seats-live")).toBeNull();
  });
});
