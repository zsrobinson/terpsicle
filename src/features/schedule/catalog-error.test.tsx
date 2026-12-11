import { act, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockDataSource } from "~/fixtures";
import { useCatalog } from "~/state/catalog-store";
import {
  createBucketDataSource,
  DataError,
  type DataSource,
} from "~/state/data-source";
import { renderShell, restoreLocalState } from "./test-utils";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

/** The mock bucket, behind a connection that can drop. */
function flakySource() {
  const inner = createBucketDataSource(mockDataSource);
  let offline = true;
  const source: DataSource = {
    kind: "live",
    readJson: (key) =>
      offline
        ? Promise.reject(new DataError(key, "network", "offline"))
        : inner.readJson(key),
    readBinary: (key) =>
      offline
        ? Promise.reject(new DataError(key, "network", "offline"))
        : inner.readBinary(key),
  };
  return {
    source,
    reconnect: () => {
      offline = false;
    },
  };
}

describe("catalog load failures", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("with nothing saved, says what went wrong in place of the calendar, and retries", async () => {
    const { user, queryClient } = await renderShell();
    await restoreLocalState();
    const flaky = flakySource();
    await act(async () => {
      useCatalog.getState().connect(queryClient, flaky.source);
      await useCatalog.getState().loadTerms();
    });

    const words =
      "Couldn't reach terpsicle.com to load the course catalog. Check your connection and try again.";
    // The kit's inline error: a quiet status, never an alert.
    expect(screen.getByText(words).closest("[role=status]")).not.toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    flaky.reconnect();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Spring 2027")).toBeInTheDocument();
    expect(screen.queryByText(words)).toBeNull();
  });

  it("offers Reload when this tab is older than the catalog's format", async () => {
    const reload = vi
      .spyOn(window.location, "reload")
      .mockImplementation(() => {});
    const { user } = await renderShell();
    act(() =>
      useCatalog.setState({
        terms: null,
        appStale: true,
        termsError:
          "Terpsicle has been updated since this page opened. Reload to load the course catalog.",
      }),
    );
    expect(
      screen.getByText(/Terpsicle has been updated since this page opened/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Reload" }));
    expect(reload).toHaveBeenCalledOnce();
    reload.mockRestore();
  });

  it("with saved data on screen, says nothing in the bar but its save dot", async () => {
    await renderShell();
    act(() => useCatalog.setState({ network: "offline" }));

    // Nothing else announces offline (docs/PRODUCT-MODEL.md §6.1): no word
    // in the bar and no alert. Signed out, changes are saved in this
    // browser either way, so the dot keeps saying so.
    const bar = screen.getByRole("banner");
    expect(within(bar).queryByText(/offline/i)).toBeNull();
    expect(
      within(bar).getByRole("button", { name: "Saved in this browser" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
