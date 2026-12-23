import "fake-indexeddb/auto";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { useAccount } from "~/features/auth/account-store";
import { mockDataSource } from "~/fixtures";
import { createBucketDataSource } from "~/state/data-source";
import { connectPublished } from "~/state/query/published";
import { renderInRouter } from "~/ui/test-utils";
import type { PlanNav } from "./model";
import { PlanPage } from "./plan-page";
import { activeDoc, useFourYear } from "./store";

// Its own file: the first visit's code only arrives once `chunk.here`.
const chunk = vi.hoisted(() => ({ here: false }));
vi.mock("./first-visit", async (original) => {
  if (!chunk.here) throw new TypeError("Failed to fetch");
  return original();
});

it("says so in its place, and Try again brings it", async () => {
  connectPublished(createBucketDataSource(mockDataSource));
  useAccount.setState({ status: "signed-out" });
  const nav = {
    search: { tab: "overview" },
    go: vi.fn(),
  } as unknown as PlanNav;
  renderInRouter(<PlanPage nav={nav} view={null} />, "/plan");
  expect(
    await screen.findByText(
      "This page didn't load. Check your connection and try again.",
    ),
  ).toBeInTheDocument();
  chunk.here = true;
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(
    await screen.findByRole("button", { name: "Start your plan" }),
  ).toBeInTheDocument();

  // The keys work here too: the only plan may just have been deleted.
  const { dispatch } = useFourYear.getState();
  act(() => {
    dispatch({
      type: "create",
      id: "plan_only_one",
      firstTermId: "202608",
      now: "2026-09-26T16:00:00.000Z",
    });
    dispatch({ type: "delete", docId: "plan_only_one" });
  });
  fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
  await waitFor(() => expect(activeDoc(useFourYear.getState())).not.toBeNull());
});
