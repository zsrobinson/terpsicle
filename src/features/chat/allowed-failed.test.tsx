import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { MOBILE_QUERY } from "~/hooks/use-media-query";
import { Toaster } from "~/ui/sonner";
import { TooltipProvider } from "~/ui/tooltip";
import { Allowed } from "./composer";

// Its own file: the sheet's code never arrives here.
vi.mock("./allowed-sheet", () => {
  throw new Error("offline");
});

afterEach(() => vi.restoreAllMocks());

it("says the rules didn't load on a phone, and goes back to closed", async () => {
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
    <TooltipProvider>
      <Allowed />
      <Toaster />
    </TooltipProvider>,
  );
  const button = screen.getByRole("button", { name: "What's allowed" });
  await userEvent.setup().click(button);
  expect(
    await screen.findByText(
      "What's allowed didn't load. Check your connection and try again.",
    ),
  ).toBeInTheDocument();
  await waitFor(() => expect(button).toHaveAttribute("aria-expanded", "false"));
});
