import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PhoneSearchButton } from "./search";
import {
  fakeReviewsClient,
  renderPage,
  resetReviewsUi,
  STUDENT,
  setAccount,
} from "./testing";
import { useWriting } from "./write-review";

// Its own file: here the code only arrives once `chunks.here`.
const chunks = vi.hoisted(() => ({
  here: false,
  async arriving<T>(original: () => Promise<T>): Promise<T> {
    if (!chunks.here) throw new TypeError("Failed to fetch");
    return original();
  },
}));
vi.mock("./search-sheet", chunks.arriving);
vi.mock("./composer", chunks.arriving);
vi.mock("~/features/prefs/account-sync", () => ({
  syncPrefs: () => {},
  stopPrefsSync: () => {},
}));

beforeEach(() => {
  chunks.here = false;
  resetReviewsUi();
});
afterEach(() => {
  toast.dismiss();
});

it("a phone's search says it didn't load, and opens on the next press", async () => {
  const user = userEvent.setup();
  await renderPage(<PhoneSearchButton />);
  const button = screen.getByRole("button", { name: "Search reviews" });
  await user.click(button);
  expect(
    await screen.findByText(
      "Search didn't load. Check your connection and try again.",
    ),
  ).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).toBeNull();

  chunks.here = true;
  await user.click(button);
  expect(await screen.findByRole("dialog")).toBeInTheDocument();
});

function Page() {
  const writing = useWriting(
    {
      instructors: [],
      courses: ["CMSC351"],
      instructor: null,
      course: "CMSC351",
    },
    false,
    true,
  );
  return (
    <>
      <button type="button" onClick={() => writing.open("new")}>
        Write a review
      </button>
      {writing.popup}
    </>
  );
}

it("the review form says it didn't load, and the next press asks for it again", async () => {
  setAccount({ reviews: "on", user: STUDENT });
  fakeReviewsClient();
  const user = userEvent.setup();
  await renderPage(<Page />);
  const button = screen.getByRole("button", { name: "Write a review" });
  await user.click(button);
  expect(
    await screen.findByText(
      "The review form didn't load. Check your connection and try again.",
    ),
  ).toBeInTheDocument();

  chunks.here = true;
  await user.click(button);
  expect(
    await screen.findByRole("form", { name: "Write a review" }),
  ).toBeInTheDocument();
});
