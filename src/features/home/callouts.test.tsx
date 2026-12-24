import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { useAccount } from "~/features/auth/account-store";
import { renderInRouter } from "~/ui/test-utils";
import { SetupGroup, useDismissedCallouts } from "./callouts";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

function Setup() {
  const gone = useDismissedCallouts();
  const ids = (["todo", "plan", "sign-in"] as const).filter(
    (id) => !gone?.has(id),
  );
  return <SetupGroup ids={ids} next={null} chat={null} />;
}

it("closing a Set up row leaves the keyboard on the next one", async () => {
  useAccount.setState({ status: "signed-out" });
  renderInRouter(<Setup />);
  const user = userEvent.setup();
  const [close] = await screen.findAllByRole("button", { name: /^Close / });
  if (!close) throw new Error("expected a row");
  act(() => close.focus());
  await user.keyboard("{Enter}");
  await waitFor(() => expect(close).not.toBeInTheDocument());
  expect(screen.getAllByRole("button", { name: /^Close / })[0]).toHaveFocus();
});
