import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { MOBILE_QUERY } from "~/hooks/use-media-query";
import { Toaster } from "~/ui/sonner";
import { openShare, ShareButton, useShareSaid } from "./share-button";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));
afterEach(() => vi.restoreAllMocks());

function Download() {
  const said = useShareSaid();
  return (
    <button type="button" onClick={said}>
      Add to calendar
    </button>
  );
}

function phone() {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches: query === MOBILE_QUERY,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
}

const share = (
  <>
    <ShareButton
      title="Share Schedule A"
      tooltip="Share"
      note="A copy."
      link={() => "https://terpsicle.com/schedule?plan=x"}
    >
      <Download />
    </ShareButton>
    <Toaster />
  </>
);

// Toasts go under an open sheet, so "Downloaded …" was said behind it.
it("on a phone, closes its sheet once a toast has something to say", async () => {
  phone();
  render(share);
  act(() => openShare());
  const user = userEvent.setup();
  await user.click(
    await screen.findByRole("button", { name: "Add to calendar" }),
  );
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("on a phone, closes its sheet to say a copy was blocked", async () => {
  phone();
  render(share);
  const user = userEvent.setup();
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: () => Promise.reject(new Error("blocked")) },
    configurable: true,
  });
  act(() => openShare());
  await user.click(await screen.findByRole("button", { name: "Copy link" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(await screen.findByText(/^Couldn't copy/)).toBeInTheDocument();
});

it("on a desktop, the popover stays open beside its toast", async () => {
  render(share);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Share" }));
  const popover = await screen.findByRole("dialog");
  await user.click(
    within(popover).getByRole("button", { name: "Add to calendar" }),
  );
  expect(popover).toBeVisible();
});
