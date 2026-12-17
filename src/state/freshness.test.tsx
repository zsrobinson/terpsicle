import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  aManifest,
  aManifestDepartment,
  aSeatsFile,
  aTerm,
  fixtureTermId,
} from "~/fixtures";
import { type TermCatalog, useCatalog } from "./catalog-store";
import {
  CATALOG_LATE_MS,
  useCatalogFreshness,
  useSeatsFreshness,
} from "./data-hooks";
import { resetStores } from "./testing";

// When course details and seats may be behind Testudo, the hooks say since
// when (docs/ACCURACY.md, DATA.md §2.4).

const NOW = Date.parse("2026-12-05T20:00:00Z"); // 3:00 PM in College Park
const CRAWLED = "2026-12-05T18:00:00.000Z";
const SEATS_AT = "2026-12-05T19:30:00.000Z";

function load(
  departments = [
    aManifestDepartment({ code: "CMSC" }),
    aManifestDepartment({ code: "GEOL" }),
  ],
  crawledAt = CRAWLED,
) {
  const manifest = aManifest({
    catalogCrawledAt: crawledAt,
    departments,
    seats: { hash: "0".repeat(16), asOf: SEATS_AT, fetchedAt: SEATS_AT },
  });
  const term: Partial<TermCatalog> = {
    manifest,
    manifestState: "ready",
    seats: aSeatsFile({ asOf: SEATS_AT }),
  };
  useCatalog.setState({
    terms: [aTerm()],
    byTerm: { [fixtureTermId]: term as TermCatalog },
  });
}

beforeEach(() => {
  resetStores();
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => vi.useRealTimers());

describe("useCatalogFreshness", () => {
  it("says nothing while the details are as fresh as the crawl", () => {
    load();
    const { result } = renderHook(() =>
      useCatalogFreshness(fixtureTermId, "CMSC"),
    );
    expect(result.current).toBeNull();
  });

  it("says since when a department Testudo didn't answer for is from", () => {
    load([
      aManifestDepartment({ code: "CMSC" }),
      aManifestDepartment({
        code: "GEOL",
        catalogAsOf: "2026-12-05T12:00:00.000Z",
      }),
    ]);
    const geol = renderHook(() => useCatalogFreshness(fixtureTermId, "GEOL"));
    expect(geol.result.current).toEqual({
      reason: "department",
      text: "Course details from 8 hours ago",
      asOf: "2026-12-05T12:00:00.000Z",
      at: "7:00 AM",
    });
    const cmsc = renderHook(() => useCatalogFreshness(fixtureTermId, "CMSC"));
    expect(cmsc.result.current).toBeNull();
  });

  it("says so when the crawl itself is late", () => {
    load(undefined, new Date(NOW - CATALOG_LATE_MS - 60_000).toISOString());
    const { result } = renderHook(() =>
      useCatalogFreshness(fixtureTermId, "CMSC"),
    );
    expect(result.current).toMatchObject({
      reason: "late",
      text: "Course details from 5 hours ago",
    });
  });

  it("dates saved details while offline", () => {
    load();
    useCatalog.setState({ network: "offline" });
    const { result } = renderHook(() =>
      useCatalogFreshness(fixtureTermId, "CMSC"),
    );
    expect(result.current).toMatchObject({
      reason: "offline",
      text: "Offline · course details from 2 hours ago",
      at: "1:00 PM",
    });
  });
});

describe("useSeatsFreshness for one department", () => {
  it("gives the department's own older time when its counts were kept", () => {
    load([
      aManifestDepartment({ code: "CMSC" }),
      aManifestDepartment({
        code: "GEOL",
        seatsAsOf: "2026-12-05T16:30:00.000Z",
      }),
    ]);
    const geol = renderHook(() => useSeatsFreshness(fixtureTermId, "GEOL"));
    expect(geol.result.current).toEqual({
      state: "behind",
      text: "Seats as of 3 hours ago",
      asOf: "2026-12-05T16:30:00.000Z",
    });
    const cmsc = renderHook(() => useSeatsFreshness(fixtureTermId, "CMSC"));
    expect(cmsc.result.current).toMatchObject({
      state: "live",
      text: "Seats as of 30 minutes ago",
    });
  });

  // Review round 17: "Seats unknown" first, then "Seats as of 3 hours ago"
  // 46px wider, its start moving left as the counts came.
  it("says nothing while the counts the manifest has are still coming", () => {
    load();
    useCatalog.setState((s) => ({
      byTerm: {
        [fixtureTermId]: {
          ...(s.byTerm[fixtureTermId] as TermCatalog),
          seats: null,
        },
      },
    }));
    const { result } = renderHook(() => useSeatsFreshness(fixtureTermId));
    expect(result.current).toEqual({ state: "loading", text: "", asOf: null });
  });
});
