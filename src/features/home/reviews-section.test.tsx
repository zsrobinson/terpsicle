import {
  QueryClientProvider,
  type UseQueryResult,
} from "@tanstack/react-query";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  dismissedToReview,
  type InstructorToReview,
  reviewedKey,
} from "~/core/reviews";
import { COURSE_INDEX_MANIFEST_KEY, courseIndexDeptKey } from "~/core/schema";
import { useAccount } from "~/features/auth/account-store";
import { useSyncedPrefs } from "~/features/prefs/synced-prefs";
import {
  aCourseIndexDept,
  aCourseIndexEntry,
  aCourseIndexManifest,
  FIXTURE_HASH,
} from "~/fixtures";
import { resetPageSource } from "~/lib/published-source";
import { createMemoryDataSource } from "~/state/data-source";
import {
  createMemoryQueryStorage,
  setQueryStorage,
} from "~/state/query/persister";
import { connectPublished } from "~/state/query/published";
import { createTestQueryClient } from "~/state/query/testing";
import { renderInRouter } from "~/ui/test-utils";
import { ReviewsSection } from "./reviews-section";

// Home's "To review": the rows Reviews has for your classes, which say who
// taught you, in which course, when, and what the course is called.

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

const ROWS: InstructorToReview[] = [
  { termId: "202601", course: "CMSC351", name: "Ada Brandt" },
  { termId: "202508", course: "CMSC132", name: "Leo Marsh" },
];

beforeEach(() => {
  setQueryStorage(createMemoryQueryStorage());
  resetPageSource();
  // The course index knows CMSC351, and has never heard of CMSC132.
  connectPublished(
    createMemoryDataSource({
      [COURSE_INDEX_MANIFEST_KEY]: aCourseIndexManifest(),
      [courseIndexDeptKey("CMSC", FIXTURE_HASH)]: aCourseIndexDept({
        courses: [aCourseIndexEntry({ code: "CMSC351", title: "Algorithms" })],
      }),
    }),
  );
});

afterEach(() => {
  setQueryStorage(null);
  connectPublished(null);
  resetPageSource();
});

/** The section with those rows; reviews here, or `outside` on PlanetTerp. */
async function show({ outside }: { outside: boolean }) {
  renderInRouter(
    <QueryClientProvider client={createTestQueryClient()}>
      <ReviewsSection
        toReview={{
          rows: ROWS,
          reviewed: {} as UseQueryResult<ReadonlySet<string>>,
        }}
        outside={outside}
        snapshot={{}}
      />
    </QueryClientProvider>,
  );
  const items = within(
    await screen.findByRole("list", { name: "Instructors to review" }),
  ).getAllByRole("listitem");
  const row = (code: string) =>
    items.find((li) => li.textContent?.includes(code)) as HTMLElement;
  return { titled: row("CMSC351"), untitled: row("CMSC132") };
}

describe("Home's To review", () => {
  it.each([
    ["here", false, "/reviews/cmsc351"],
    ["on PlanetTerp", true, "https://planetterp.com/course/CMSC351"],
  ])("says what each class was, reviewed %s", async (_, outside, href) => {
    const { titled, untitled } = await show({ outside });
    // As drawn at first, and for good where the index has no title.
    expect(untitled).toHaveTextContent(/Leo Marsh in CMSC132.*Fall 2025/);
    expect(await within(titled).findByText(/Algorithms$/)).toBeInTheDocument();
    expect(titled).toHaveTextContent(
      /Ada Brandt in CMSC351.*Spring 2026 · Algorithms/,
    );
    expect(untitled).not.toHaveTextContent("·");
    // Where a row leads hasn't changed.
    expect(within(titled).getByRole("link").getAttribute("href")).toContain(
      href,
    );
  });

  it("keeps the keyboard's place when a row's dismissed", async () => {
    useAccount.setState({ status: "signed-out" });
    function Dismissable() {
      const prefs = useSyncedPrefs();
      const gone = prefs ? dismissedToReview(prefs) : new Set<string>();
      return (
        <ReviewsSection
          toReview={{
            rows: ROWS.filter((r) => !gone.has(reviewedKey(r.course, r.name))),
            reviewed: {} as UseQueryResult<ReadonlySet<string>>,
          }}
          outside
          snapshot={{}}
        />
      );
    }
    renderInRouter(
      <QueryClientProvider client={createTestQueryClient()}>
        <Dismissable />
      </QueryClientProvider>,
    );
    const user = userEvent.setup();
    const dismiss = await screen.findByRole("button", {
      name: "Dismiss Ada Brandt in CMSC351",
    });
    act(() => dismiss.focus());
    await user.keyboard("{Enter}");
    await waitFor(() => expect(dismiss).not.toBeInTheDocument());
    expect(
      screen.getByRole("button", { name: "Dismiss Leo Marsh in CMSC132" }),
    ).toHaveFocus();
  });
});
