import { act, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { FLAGS_OFF, useAccount } from "~/features/auth/account-store";
import { aMeUser } from "~/fixtures";
import { renderInRouter } from "~/ui/test-utils";
import { SettingsPage } from "./settings-page";

// The code for the two live lines never arrives here.
vi.mock("~/features/travel/saved-travel", () => {
  throw new TypeError("Failed to fetch");
});
vi.mock("~/features/alerts/watch-count", () => {
  throw new TypeError("Failed to fetch");
});

it("keeps the rows, with what each is for, when their live lines don't load", async () => {
  useAccount.setState({
    status: "signed-in",
    user: aMeUser(),
    flags: { ...FLAGS_OFF, signIn: true, seatAlerts: true },
  });
  renderInRouter(<SettingsPage />, "/settings");
  await screen.findByRole("heading", { name: "Settings" });
  // Long enough for both to have failed.
  await act(async () => vi.dynamicImportSettled());
  expect(
    screen.getByText("Your pace, extra time per trip and routes"),
  ).toBeInTheDocument();
  expect(
    screen.getByText("The sections you're watching for a seat"),
  ).toBeInTheDocument();
});
