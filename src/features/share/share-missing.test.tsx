import { act, render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderPlanTab } from "~/features/courses/testing";
import { MOBILE_QUERY } from "~/hooks/use-media-query";
import { Toaster } from "~/ui/sonner";
import { openShare, ShareButton } from "./share-button";

// Its own file: here Share's lazy parts only arrive once `chunks.here`.
const chunks = vi.hoisted(() => ({
  here: false,
  async arriving<T>(original: () => Promise<T>): Promise<T> {
    if (!chunks.here) throw new TypeError("Failed to fetch");
    return original();
  },
}));
vi.mock("./share-sheet", chunks.arriving);
vi.mock("./week-share", chunks.arriving);
vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

const MISSING = "Share didn't load. Check your connection and try again.";

beforeEach(() => {
  chunks.here = false;
  localStorage.clear();
  toast.dismiss();
});
afterEach(() => vi.restoreAllMocks());

it("on a phone, says the sheet didn't load, and opens it on the next press", async () => {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches: query === MOBILE_QUERY,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
  render(
    <>
      <p>The page</p>
      <ShareButton
        title="Share Schedule A"
        tooltip="Share"
        note="A copy."
        link={() => "https://terpsicle.com/schedule?plan=x"}
      />
      <Toaster />
    </>,
  );
  act(() => openShare());
  expect(await screen.findByText(MISSING)).toBeInTheDocument();
  expect(screen.getByText("The page")).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).toBeNull();

  // No "online" event says it's back (a deploy, a flaky network).
  chunks.here = true;
  act(() => openShare());
  const sheet = await screen.findByRole("dialog", { name: "Share Schedule A" });
  expect(
    within(sheet).getByRole("textbox", { name: "Share link" }),
  ).toHaveValue("https://terpsicle.com/schedule?plan=x");
});

it("in the popover, says the picture and calendar didn't load, and the link still copies", async () => {
  const { user } = await renderPlanTab([], "courses");
  const button = screen.getByRole("button", { name: "Share" });
  await user.click(button);
  const popover = await screen.findByRole("dialog", {
    name: "Share Schedule A",
  });
  expect(
    await within(popover).findByText(
      "The picture and calendar file didn't load. Check your connection and open Share again.",
    ),
  ).toBeInTheDocument();
  expect(
    within(popover).getByRole("button", { name: "Copy link" }),
  ).toBeEnabled();

  chunks.here = true;
  await user.click(button);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await user.click(button);
  expect(
    await screen.findByRole("button", { name: "Copy picture" }),
  ).toBeInTheDocument();
});
