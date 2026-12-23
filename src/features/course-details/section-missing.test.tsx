import { act, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { openCourse } from "~/features/courses/actions";
import { renderPlanTab } from "~/features/courses/testing";
import { SearchPanel } from "~/features/search/search-panel";
import { ScheduleCourseDetails } from "./schedule-course";

// Its own file: here the code only arrives once `chunks.here`.
const chunks = vi.hoisted(() => ({
  here: false,
  async arriving<T>(original: () => Promise<T>): Promise<T> {
    if (!chunks.here) throw new TypeError("Failed to fetch");
    return original();
  },
}));
vi.mock("./section-sheet", chunks.arriving);
vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

afterEach(() => vi.restoreAllMocks());

it("on a touch screen, a section's row says its menu didn't load, and opens it on the next tap", async () => {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches: query === "(pointer: coarse)",
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
  const { user } = await renderPlanTab(
    [
      { tabs: { search: SearchPanel } },
      { drills: { course: ScheduleCourseDetails } },
    ],
    "search",
  );
  act(() => openCourse("CMSC351"));
  const row = () => screen.findByRole("button", { name: "Actions for 0101" });
  await user.click(await row());
  expect(
    await screen.findByText(
      "That section's menu didn't load. Check your connection and try again.",
    ),
  ).toBeInTheDocument();
  await waitFor(async () => expect(await row()).toHaveFocus());

  chunks.here = true;
  await user.click(await row());
  expect(
    await screen.findByRole("menu", { name: "CMSC351 0101" }),
  ).toBeInTheDocument();
});
