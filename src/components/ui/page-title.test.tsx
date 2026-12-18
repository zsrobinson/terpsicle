import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PageHeader } from "./page-header";
import { usePageTitleGone } from "./page-title";

function Bar() {
  return <p>{usePageTitleGone() ? "named" : "unnamed"}</p>;
}

// No layout here, so the test says where the title is (the real scroll is
// in e2e/brand-bar.spec.ts).
let report: (isIntersecting: boolean, top: number) => void;

beforeEach(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: unknown[]) => void) {
        report = (isIntersecting, top) =>
          act(() =>
            callback([{ isIntersecting, boundingClientRect: { top } }]),
          );
      }
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("usePageTitleGone", () => {
  it("is true only once the page's title has gone under the bar", () => {
    const page = (title: boolean) => (
      <>
        <Bar />
        {title ? <PageHeader size="reading" title="Reviews" /> : null}
      </>
    );
    const { rerender } = render(page(true));
    expect(screen.getByText("unnamed")).toBeInTheDocument();
    report(true, 80);
    expect(screen.getByText("unnamed")).toBeInTheDocument();
    report(false, -20);
    expect(screen.getByText("named")).toBeInTheDocument();
    report(true, 60);
    expect(screen.getByText("unnamed")).toBeInTheDocument();
    // Below the window it isn't past anything.
    report(false, 900);
    expect(screen.getByText("unnamed")).toBeInTheDocument();
    // The next page starts at its top.
    report(false, -20);
    rerender(page(false));
    expect(screen.getByText("unnamed")).toBeInTheDocument();
  });
});
