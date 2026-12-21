import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewsDemoCourseSchema } from "~/core/reviews";
import type { ReviewsDemoSearch } from "~/core/schema";
import recorded from "~/fixtures/reviews-demo/course.json";
import { SAMPLE_REVIEWS, SAMPLE_YOURS } from "~/fixtures/reviews-demo/samples";
import {
  fakeReviewsClient,
  renderPage,
  resetReviewsUi,
  setAccount,
} from "../testing";
import { ReviewsDemoPage } from "./demo-page";

let client: ReturnType<typeof fakeReviewsClient>;
const fetched = vi.fn(async () => new Response("{}"));
beforeEach(() => {
  resetReviewsUi();
  client = fakeReviewsClient();
  setAccount({ reviews: "off" });
  fetched.mockClear();
  vi.stubGlobal("fetch", fetched);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** The page with its search kept here, as the route keeps it in the address. */
function Demo({ start }: { start: ReviewsDemoSearch }) {
  const [search, setSearch] = useState(start);
  return (
    <ReviewsDemoPage
      search={search}
      onSearch={(change) => setSearch((s) => ({ ...s, ...change }))}
    />
  );
}
const demo = (start: ReviewsDemoSearch = {}) =>
  renderPage(<Demo start={start} />, "/reviews/demo");

const BODY =
  "The practice exams are the best way to study, and the homework is where it clicks.";

function sentNothing() {
  for (const call of [
    client.reviews.submit,
    client.reviews.edit,
    client.reviews.delete,
    client.reports.create,
  ])
    expect(call).not.toHaveBeenCalled();
  expect(fetched).not.toHaveBeenCalled();
}

describe("the demo's data", () => {
  it("is a course the schema accepts", () => {
    expect(() => ReviewsDemoCourseSchema.parse(recorded)).not.toThrow();
  });

  it("has samples about people who taught what they're about", () => {
    const courses = new Map(
      recorded.instructors.map((i) => [i.slug, i.courses.map((c) => c.code)]),
    );
    for (const r of [...SAMPLE_REVIEWS, ...SAMPLE_YOURS])
      expect(courses.get(r.instructorId), r.id).toContain(r.course);
  });
});

describe("the review form", () => {
  it("says what's missing, then posts nowhere and says so", async () => {
    const user = userEvent.setup();
    const stored = localStorage.length;
    await demo({ write: "wyss-gallifent" });
    const form = screen.getByRole("form", { name: "Write a review" });
    const post = within(form).getByRole("button", { name: "Post review" });
    await user.click(post);
    expect(within(form).getByRole("status")).toHaveTextContent(
      "Pick a rating first.",
    );

    act(() => within(form).getByRole("slider", { name: "Rating" }).focus());
    await user.keyboard("{End}{ArrowLeft}");
    await user.type(within(form).getByLabelText("Your review"), BODY);
    await user.click(post);

    expect(
      await screen.findByRole("heading", { name: "Nothing was saved" }),
    ).toHaveFocus();
    const yours = screen.getByRole("list", { name: "Your review" });
    expect(yours).toHaveTextContent(BODY);
    expect(yours).toHaveTextContent("Justin Wyss-Gallifent");
    sentNothing();
    expect(localStorage).toHaveLength(stored);

    // What you wrote is still there to change.
    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.getByLabelText("Your review")).toHaveValue(BODY);
  });
});

describe("reviews", () => {
  it("takes a report nowhere, and says so", async () => {
    const user = userEvent.setup();
    await demo();
    const first = within(
      screen.getByRole("list", { name: "Reviews" }),
    ).getAllByRole("article")[0];
    if (!first) throw new Error("no sample reviews");
    await user.click(within(first).getByRole("button", { name: /^Report/ }));
    await user.click(within(first).getByRole("radio", { name: "A threat" }));
    await user.click(within(first).getByRole("button", { name: /^Send/ }));
    await waitFor(() => expect(first).toHaveTextContent("nothing was sent"));
    sentNothing();
  });

  it("deletes one of yours, and puts it back", async () => {
    const user = userEvent.setup();
    await demo({ yours: "1" });
    const rows = () =>
      within(screen.getByRole("list", { name: "Your reviews" })).getAllByRole(
        "article",
      );
    expect(rows()).toHaveLength(2);
    await user.click(
      screen.getAllByRole("button", { name: "Delete" })[0] as HTMLElement,
    );
    expect(rows()).toHaveLength(1);
    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(rows()).toHaveLength(2);
    sentNothing();
  });

  it("offers a way out of filters that match nothing", async () => {
    const user = userEvent.setup();
    await demo({ rating: "low" });
    expect(screen.queryByRole("list", { name: "Reviews" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByRole("list", { name: "Reviews" })).toBeVisible();
  });
});

it("opens an instructor beside the course, and Esc gives focus back", async () => {
  const user = userEvent.setup();
  await demo();
  const row = within(
    screen.getByRole("list", { name: "Who's taught it" }),
  ).getByRole("button", { name: "Clyde Kruskal" });
  await user.click(row);
  expect(
    screen.getByRole("heading", { level: 2, name: "Clyde Kruskal" }),
  ).toHaveFocus();
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
    "Algorithms",
  );
  await user.keyboard("{Escape}");
  expect(
    within(screen.getByRole("list", { name: "Who's taught it" })).getByRole(
      "button",
      { name: "Clyde Kruskal" },
    ),
  ).toHaveFocus();

  // From a review's name, it's that name again.
  const name = within(
    screen.getByRole("list", { name: "Reviews" }),
  ).getAllByRole("button", { name: "Clyde Kruskal" })[1];
  if (!name) throw new Error("no second sample of theirs");
  await user.click(name);
  await user.keyboard("{Escape}");
  expect(name).toHaveFocus();
});
