import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TermId } from "~/core/schema";
import type {
  CatalogFreshness as CatalogValue,
  SeatsFreshness as Freshness,
} from "~/state/data-hooks";
import { TooltipProvider } from "~/ui/tooltip";
import {
  exactTimeSuffix,
  LIVE_DOT_MS,
  Provenance,
  SeatsFreshness,
} from "./seats-freshness";

const NOW = Date.parse("2026-12-05T20:00:00Z"); // 3:00 PM in College Park
const TERM = "202701" as TermId;
let fresh: Freshness;
let catalog: CatalogValue | null = null;

vi.mock("~/state/data-hooks", () => ({
  useSeatsFreshness: () => fresh,
  useCatalogFreshness: () => catalog,
  useNow: () => NOW,
}));

afterEach(() => {
  vi.clearAllMocks();
  catalog = null;
});

function show(asOf: string, text: string, state: Freshness["state"] = "live") {
  fresh = { state, text, asOf };
  render(
    <TooltipProvider>
      <SeatsFreshness termId={TERM} dept="CMSC" />
    </TooltipProvider>,
  );
}

describe("SeatsFreshness", () => {
  it("wears the live dot while Testudo's count is recent", () => {
    show(new Date(NOW - 2 * 60_000).toISOString(), "Seats as of 2 minutes ago");
    expect(screen.getByTestId("seats-freshness")).toHaveTextContent(
      /^Seats as of 2 minutes ago/,
    );
    expect(screen.getByTestId("seats-live")).toBeInTheDocument();
  });

  it("says an old count's age without the dot", () => {
    show(
      new Date(NOW - LIVE_DOT_MS - 60_000).toISOString(),
      "Seats as of 7 hours ago",
    );
    expect(screen.getByTestId("seats-freshness")).toHaveTextContent(
      /^Seats as of 7 hours ago/,
    );
    expect(screen.queryByTestId("seats-live")).toBeNull();
  });

  it("gives screen readers the exact time, and a focus stop for its tooltip", () => {
    show("2026-12-05T19:30:00.000Z", "Seats as of 30 minutes ago");
    const line = screen.getByTestId("seats-freshness");
    expect(line).toHaveTextContent("Seats as of 30 minutes ago, at 2:30 PM");
    expect(screen.getByText(", at 2:30 PM")).toHaveClass("sr-only");
    expect(line).toHaveAttribute("tabindex", "0");
  });

  it("never wears the live dot for a department whose counts were kept", () => {
    show("2026-12-05T19:30:00.000Z", "Seats as of 30 minutes ago", "behind");
    expect(screen.queryByTestId("seats-live")).toBeNull();
    expect(screen.getByTestId("seats-freshness")).toHaveAttribute(
      "data-state",
      "behind",
    );
  });
});

describe("SeatsFreshness with the counts' own time (Plan)", () => {
  it("says when the counts are from while the term's catalog isn't loaded here (review round 25)", () => {
    fresh = { state: "loading", text: "", asOf: null };
    render(
      <TooltipProvider>
        <SeatsFreshness
          termId={TERM}
          dept="CMSC"
          asOf="2026-12-05T19:30:00.000Z"
        />
      </TooltipProvider>,
    );
    expect(screen.getByTestId("seats-freshness")).toHaveTextContent(
      /^Seats as of 30 minutes ago/,
    );
  });

  it("draws nothing while loading with no time of its own", () => {
    fresh = { state: "loading", text: "", asOf: null };
    render(
      <TooltipProvider>
        <SeatsFreshness termId={TERM} dept="CMSC" />
      </TooltipProvider>,
    );
    expect(screen.queryByTestId("seats-freshness")).toBeNull();
  });
});

describe("Provenance", () => {
  const renderIt = () => {
    fresh = {
      state: "live",
      text: "Seats as of 30 minutes ago",
      asOf: "2026-12-05T19:30:00.000Z",
    };
    render(
      <TooltipProvider>
        <Provenance termId={TERM} course="GEOL100" asOf={null} />
      </TooltipProvider>,
    );
  };

  it("gives the seats' time alone while course details are as fresh as the crawl", () => {
    renderIt();
    expect(screen.queryByTestId("catalog-freshness")).toBeNull();
    expect(screen.getByTestId("seats-freshness")).toHaveTextContent(
      /^Seats as of 30 minutes ago/,
    );
  });

  it("gives both times while the details are behind, and links to Testudo's page", () => {
    catalog = {
      reason: "department",
      text: "Course details from 8 hours ago",
      asOf: "2026-12-05T12:00:00.000Z",
      at: "7:00 AM",
    };
    renderIt();
    expect(screen.getByTestId("catalog-freshness")).toHaveTextContent(
      "Details 8 hours ago, at 7:00 AM, seats 30 minutes ago",
    );
    const link = screen.getByRole("link", { name: /Check Testudo/ });
    expect(link).toHaveAttribute(
      "href",
      "https://app.testudo.umd.edu/soc/202701/GEOL/GEOL100",
    );
    expect(link).toHaveAttribute("target", "_blank");
  });
});

describe("exactTimeSuffix", () => {
  it("adds the clock time, without repeating a day or date already said", () => {
    expect(exactTimeSuffix("Seats as of 30 minutes ago", "2:30 PM")).toBe(
      ", at 2:30 PM",
    );
    expect(
      exactTimeSuffix("Seats as of yesterday", "yesterday at 10:30 PM"),
    ).toBe(" at 10:30 PM");
    expect(
      exactTimeSuffix("Course details from Sep 25", "Sep 25 at 2:00 AM"),
    ).toBe(" at 2:00 AM");
  });
});
