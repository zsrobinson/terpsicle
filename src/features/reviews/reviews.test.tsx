import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REVIEW_HELD_WORDS } from "~/core/reviews";
import {
  COURSE_INDEX_MANIFEST_KEY,
  type CourseSearchRow,
  courseSearchKey,
  HISTORY_MANIFEST_KEY,
  historyDeptKey,
  type MyReview,
  manifestKey,
  planetTerpIndexKey,
  type ReviewWriteResult,
  TERMS_KEY,
} from "~/core/schema";
import { NO_LOCAL } from "~/features/home/local";
import {
  aCourseIndexManifest,
  aCourseSearchFile,
  aFourYear,
  aFourYearEntry,
  aGradeRecord,
  aManifest,
  aMyReview,
  anInstructor,
  aPageReview,
  aPlan,
  aPlanCourse,
  aPlanetTerpDept,
  aPlanetTerpIndex,
  aPlanetTerpManifest,
  aPlanetTerpReview,
  aSectionSnapshot,
  aTerm,
  aTermsFile,
  FIXTURE_HASH,
  fixtureTermId,
  someCourseGrades,
  someGrades,
} from "~/fixtures";
import { dismissToast } from "~/ui/toast";
import { CoursePage } from "./course-page";
import { useDeleteReview } from "./delete-review";
import { ReviewsHomePage } from "./home-page";
import { InstructorPage } from "./instructor-page";
import { MyReviewsPage } from "./mine-page";
import { ReviewsNotFound } from "./not-found";
import {
  instructorSuggestions,
  loadInstructorPage,
  loadReviewsHome,
  loadReviewsPage,
  readerFor,
  SEARCH_RESULTS,
} from "./page-data";
import { useReviews } from "./reviews-store";
import { TaughtOnlyPage } from "./taught-only-page";
import {
  fakeReviewsClient,
  publishFiles,
  renderPage,
  resetReviewsUi,
  STUDENT,
  setAccount,
} from "./testing";

// Signed in, the account's prefs sync (~/features/prefs); these tests have
// no sync server.
vi.mock("~/features/prefs/account-sync", () => ({
  syncPrefs: () => {},
  stopPrefsSync: () => {},
}));

// Your plans on this device, as the pages read them; none unless a
// test says so.
const yourPlans = vi.hoisted(() => ({
  value: null as import("~/features/home/local").HomeLocal | null,
}));
vi.mock("~/features/home/local", async (original) => {
  const actual = await original<typeof import("~/features/home/local")>();
  return {
    ...actual,
    readHomeLocal: async () => yourPlans.value ?? actual.NO_LOCAL,
  };
});

// PlanetTerp (the fixtures): Ada Brandt ("brandt"), 4.2 from 61 reviews.
const BODY =
  "Lectures were clear and the exams matched the homework. Office hours helped a lot.";

/**
 * The Schedule of Classes' terms: a schedule says what you took only for a
 * term it still lists. Spring 2026 is over, and still listed here.
 */
const LISTED = aTermsFile({
  terms: [
    aTerm(),
    aTerm({ id: "202601", name: "Spring 2026", season: "spring", year: 2026 }),
  ],
});

beforeEach(() => {
  yourPlans.value = null;
  resetReviewsUi();
  publishFiles({
    [TERMS_KEY]: LISTED,
    "planetterp/manifest.json": aPlanetTerpManifest(),
    [`planetterp/dept/CMSC.${FIXTURE_HASH}.json`]: aPlanetTerpDept(),
  });
});

afterEach(() => {
  toast.dismiss();
});

/** CMSC351 and CMSC250 with two instructors each, so there's a choice. */
function publishTwo() {
  const grades = {
    ...someCourseGrades(),
    byInstructor: { brandt: aGradeRecord(), cole: aGradeRecord() },
  };
  publishFiles({
    [TERMS_KEY]: LISTED,
    "planetterp/manifest.json": aPlanetTerpManifest(),
    [`planetterp/dept/CMSC.${FIXTURE_HASH}.json`]: aPlanetTerpDept({
      instructors: {
        brandt: anInstructor(),
        cole: anInstructor({ slug: "cole", name: "Sam Cole" }),
      },
      names: { "ada brandt": "brandt", "sam cole": "cole" },
      courses: { CMSC250: grades, CMSC351: grades },
    }),
  });
}

/** The route's loader, reading as a browser does. */
const load = async (
  slug: string,
  search: Parameters<typeof loadReviewsPage>[1] = {},
) => loadReviewsPage(slug, search, await readerFor(undefined));
const loadHome = async (q?: string) =>
  loadReviewsHome(q, await readerFor(undefined));

/** Presses Write a review, and hands back the form it opens. */
async function openForm(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    await screen.findByRole("button", { name: "Write a review" }),
  );
  return screen.findByRole("form", { name: "Write a review" });
}

/** Opens a review's ⋯, and picks from it. */
async function fromMenu(
  user: ReturnType<typeof userEvent.setup>,
  action: string,
) {
  await user.click(
    await screen.findByRole("button", { name: "More for this review" }),
  );
  await user.click(await screen.findByRole("menuitem", { name: action }));
}

/** Brandt's page as the route renders it: the loader, then the page. */
async function instructor(course: string | null = "CMSC351") {
  const page = await load("brandt", course ? { course } : {});
  if (page.kind !== "instructor")
    throw new Error("the loader didn't find brandt");
  return renderPage(
    <InstructorPage
      data={page.instructor}
      reviews={page.reviews}
      write={false}
    />,
  );
}

/** CMSC351's page as the route renders it. */
async function course() {
  const page = await load("cmsc351");
  if (page.kind !== "course") throw new Error("the loader didn't find CMSC351");
  return renderPage(
    <CoursePage data={page.course} reviews={page.reviews} write={null} />,
    "/reviews/cmsc351",
  );
}

/** Rates it in the form's half-star slider, from the keyboard. */
async function rate(
  user: ReturnType<typeof userEvent.setup>,
  form: HTMLElement,
  stars: number,
) {
  within(form).getByRole("slider", { name: "Rating" }).focus();
  await user.keyboard(`{End}${"{ArrowLeft}".repeat((5 - stars) * 2)}`);
}

/** reviews/page's answer: ours, then PlanetTerp's first page. */
const answer =
  (
    terpsicle: ReturnType<typeof aPageReview>[] | null,
    planetTerp: ReturnType<typeof aPlanetTerpReview>[] = [],
    next: string | null = null,
  ) =>
  async () => ({ terpsicle, planetTerp, next });

describe("an instructor's page", () => {
  it("combines PlanetTerp's rating with ours, and shows the math", async () => {
    setAccount({ reviews: "on" });
    fakeReviewsClient({ page: answer([aPageReview({ rating: 5 })]) });
    // Every course: PlanetTerp's index says which departments list her.
    publishFiles({
      "planetterp/manifest.json": aPlanetTerpManifest({
        index: { hash: FIXTURE_HASH },
      }),
      [`planetterp/dept/CMSC.${FIXTURE_HASH}.json`]: aPlanetTerpDept(),
      [planetTerpIndexKey(FIXTURE_HASH)]: aPlanetTerpIndex(),
    });
    await instructor(null);
    expect(
      await screen.findByRole("heading", { name: "Ada Brandt" }),
    ).toBeInTheDocument();
    // (4.2 × 61 + 5) / 62 = 4.21
    // The count shows; the sources and their math are in the tooltip.
    expect(await screen.findByTestId("rating-math")).toHaveTextContent(
      /^from 62 reviews$/,
    );
    expect(
      screen.getByRole("img", { name: "4.2 out of 5 stars" }),
    ).toBeInTheDocument();
    const user = userEvent.setup();
    await user.hover(screen.getByText("4.2"));
    expect(
      await screen.findByRole("tooltip", {
        name: "4.2 from 62 reviews: 4.2 from 61 on PlanetTerp, 5.0 from 1 on Terpsicle",
      }),
    ).toBeInTheDocument();
    // Grades come after the reviews, and are PlanetTerp's, credited.
    expect(screen.getByText(/from PlanetTerp\.$/)).toBeInTheDocument();
  });

  it("lists PlanetTerp's reviews among ours, newest first, each marked", async () => {
    setAccount({ reviews: "on" });
    fakeReviewsClient({
      page: answer(
        [aPageReview({ createdMonth: "2026-10", body: "Ours, the newest." })],
        [
          aPlanetTerpReview({
            createdMonth: "2025-12",
            body: "Theirs, from last year.",
          }),
        ],
      ),
    });
    const { container } = await instructor();
    const cards = await waitFor(() => {
      const found = container.querySelectorAll("article[data-review]");
      if (found.length < 2) throw new Error("not both yet");
      return [...found] as HTMLElement[];
    });
    expect(cards.map((c) => c.dataset.source ?? "terpsicle")).toEqual([
      "terpsicle",
      "planetterp",
    ]);
    const theirs = cards[1] as HTMLElement;
    expect(theirs).toHaveTextContent("Theirs, from last year.");
    expect(theirs).toHaveTextContent("Expected an A");
    const chip = within(theirs).getByRole("link", { name: "PlanetTerp" });
    expect(chip).toHaveAttribute(
      "href",
      "https://planetterp.com/professor/brandt",
    );
    // A way out: a new tab, and the arrow that says it leaves.
    expect(chip).toHaveAttribute("target", "_blank");
    expect(chip.querySelector("[data-outside-arrow]")).not.toBeNull();
    await userEvent.setup().hover(chip);
    expect(
      await screen.findByRole("tooltip", { name: /Written on PlanetTerp/ }),
    ).toBeInTheDocument();
  });

  it("reads on through PlanetTerp's with Show more, and tries again", async () => {
    setAccount({ reviews: "on" });
    let calls = 0;
    const client = fakeReviewsClient({
      page: answer(
        [],
        [aPlanetTerpReview({ body: "The first page." })],
        "2025-12-01T00:00:00.000Z|0123456789abcdef",
      ),
      planetTerp: async () => {
        calls += 1;
        if (calls === 1) throw new Error("offline");
        return {
          reviews: [
            aPlanetTerpReview({
              id: "fedcba9876543210",
              createdMonth: "2024-02",
              body: "An older one.",
            }),
          ],
          next: null,
        };
      },
    });
    const user = userEvent.setup();
    await instructor();
    await user.click(await screen.findByRole("button", { name: "Show more" }));
    expect(
      await screen.findByText(
        "Couldn't load more reviews. Check your connection.",
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("An older one.")).toBeInTheDocument();
    expect(client.reviews.planetTerp).toHaveBeenLastCalledWith({
      instructorId: "brandt",
      course: "CMSC351",
      cursor: "2025-12-01T00:00:00.000Z|0123456789abcdef",
      sort: "latest",
    });
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });

  it("drops more of the old order's when you change it before they come", async () => {
    setAccount({ reviews: "on" });
    let arrive = () => {};
    const waited = new Promise<void>((done) => {
      arrive = done;
    });
    fakeReviewsClient({
      page: async (input) => ({
        terpsicle: [],
        planetTerp: [aPlanetTerpReview({ body: `The first, ${input.sort}.` })],
        next: "2025-12-01T00:00:00.000Z|0123456789abcdef",
      }),
      planetTerp: async () => {
        await waited;
        return {
          reviews: [
            aPlanetTerpReview({ id: "fedcba9876543210", body: "Too late." }),
          ],
          next: null,
        };
      },
    });
    const user = userEvent.setup();
    const latest = await load("brandt", { course: "CMSC351" });
    const oldest = await load("brandt", { course: "CMSC351", sort: "oldest" });
    if (latest.kind !== "instructor" || oldest.kind !== "instructor")
      throw new Error("the loader didn't find brandt");
    // The route keeps the page up and hands it the new order's answer.
    const pages = { latest, oldest };
    function Route() {
      const [sort, setSort] = useState<keyof typeof pages>("latest");
      return (
        <>
          <button type="button" onClick={() => setSort("oldest")}>
            Reorder
          </button>
          <InstructorPage
            data={pages[sort].instructor}
            reviews={pages[sort].reviews}
            sort={sort}
            write={false}
          />
        </>
      );
    }
    renderPage(<Route />);
    await user.click(await screen.findByRole("button", { name: "Show more" }));
    await user.click(screen.getByRole("button", { name: "Reorder" }));
    await screen.findByText("The first, oldest.");
    await act(async () => arrive());
    expect(screen.queryByText("Too late.")).toBeNull();
    // The new order's own next page is still to be asked for.
    expect(screen.getByRole("button", { name: "Show more" })).toBeEnabled();
  });

  it("shows words as plain text, and nothing about who wrote them", async () => {
    setAccount({ reviews: "on", user: STUDENT });
    fakeReviewsClient({
      page: answer([
        aPageReview({
          body: `${BODY} <b>Really</b> <img src=x onerror=alert(1)>`,
          termId: "202508",
          grade: "B+",
          edited: true,
        }),
      ]),
    });
    const { container } = await instructor();
    const card = await waitFor(() => {
      const found = container.querySelector("article[data-review]");
      if (!found) throw new Error("no review yet");
      return found as HTMLElement;
    });
    expect(card).toHaveTextContent("<b>Really</b>");
    expect(card.querySelector("b, img")).toBeNull();
    expect(card).toHaveTextContent("Fall 2025 · Got a B+ · Edited");
    expect(card).toHaveTextContent("Oct 2026");
    // The reader is signed in; their name appears only on their account link.
    expect(card).not.toHaveTextContent(STUDENT.name);
    expect(card).not.toHaveTextContent(STUDENT.id);
    expect(within(card).queryByText("Yours")).toBeNull();
  });

  it("shows PlanetTerp's only while Reviews is off here", async () => {
    setAccount({ reviews: "off" });
    fakeReviewsClient({
      page: answer(null, [aPlanetTerpReview({ body: "Theirs." })]),
    });
    await instructor();
    expect(await screen.findByText("Theirs.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Write a review/ })).toBeNull();
    // Nothing of ours to report.
    expect(
      screen.queryByRole("button", { name: "More for this review" }),
    ).toBeNull();
  });

  it("reads but doesn't write while Reviews is read-only", async () => {
    setAccount({ reviews: "read", user: STUDENT });
    fakeReviewsClient({ page: answer([aPageReview()]) });
    await instructor();
    expect(await screen.findByText(aPageReview().body)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Write a review/ })).toBeNull();
    await fromMenu(userEvent.setup(), "Report");
    expect(
      await screen.findByRole("form", { name: "Report this review" }),
    ).toBeInTheDocument();
  });

  it("filters reviews and grades by course beside the sort, and says which", async () => {
    publishTwo();
    setAccount({ reviews: "on" });
    fakeReviewsClient({
      page: async () => ({
        terpsicle: [aPageReview()],
        planetTerp: [aPlanetTerpReview()],
        next: null,
        planetTerpCount: 41,
      }),
    });
    await instructor();
    expect(
      await screen.findByRole("heading", { name: "Ada Brandt", level: 1 }),
    ).toBeInTheDocument();
    // No back link: where it went changed in ways you wouldn't expect.
    expect(screen.queryByRole("link", { name: /^Back/ })).toBeNull();
    // The heading names the course to a screen reader, with
    // every review of theirs in it counted (41 of PlanetTerp's, 1 of ours).
    expect(
      screen.getByRole("heading", { name: /^Reviews in CMSC351\s*42$/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Course" })).toHaveTextContent(
      "CMSC351",
    );
    expect(
      screen.getByRole("heading", { name: /^Grades in CMSC351/ }),
    ).toBeInTheDocument();
    // "In CMSC351": the code goes to the course's page.
    expect(
      screen
        .getAllByRole("link", { name: "CMSC351" })
        .map((l) => l.getAttribute("href")),
    ).toContain("/reviews/cmsc351");
  });

  it("leads on to their other reviews where a course has none of them", async () => {
    publishTwo();
    setAccount({ reviews: "on" });
    fakeReviewsClient({ page: answer([], []) });
    await instructor();
    expect(
      await screen.findByText(/No one's reviewed Ada Brandt in CMSC351 yet\./),
    ).toBeVisible();
    expect(
      screen.getByRole("link", {
        name: /^Read their \d+ reviews from other courses$/,
      }),
    ).toHaveAttribute("href", "/reviews/brandt");
  });

  it("sorts the reviews from the address, and asks for more in that order", async () => {
    setAccount({ reviews: "on" });
    const client = fakeReviewsClient({
      page: answer(
        [aPageReview({ rating: 2, body: "Ours, a two." })],
        [
          aPlanetTerpReview({ rating: 5, body: "Theirs, a five." }),
          aPlanetTerpReview({
            id: "fedcba9876543210",
            rating: 3,
            body: "Theirs, a three.",
          }),
        ],
      ),
    });
    const page = await load("brandt", { course: "CMSC351", sort: "highest" });
    if (page.kind !== "instructor") throw new Error("no brandt");
    expect(client.reviews.page).toHaveBeenCalledWith(
      expect.objectContaining({ sort: "highest" }),
    );
    const { container } = await renderPage(
      <InstructorPage
        data={page.instructor}
        reviews={page.reviews}
        write={false}
        sort="highest"
      />,
    );
    await screen.findByText("Theirs, a five.");
    const bodies = [...container.querySelectorAll("article[data-review]")].map(
      (a) => a.querySelector("[data-private]")?.textContent,
    );
    expect(bodies).toEqual([
      "Theirs, a five.",
      "Theirs, a three.",
      "Ours, a two.",
    ]);
    expect(
      screen.getByRole("combobox", { name: "Sort reviews" }),
    ).toHaveTextContent("Highest rated");
  });

  it("opens the form when the address asks (Review your instructors)", async () => {
    setAccount({ reviews: "on", user: STUDENT });
    fakeReviewsClient();
    const page = await load("brandt", { course: "CMSC351" });
    if (page.kind !== "instructor") throw new Error("no brandt");
    await renderPage(
      <InstructorPage data={page.instructor} reviews={page.reviews} write />,
    );
    expect(
      await screen.findByRole("form", { name: "Write a review" }),
    ).toBeInTheDocument();
  });

  it("asks you to sign in to write or report, over the page", async () => {
    setAccount({ reviews: "on" });
    fakeReviewsClient({ page: answer([aPageReview()]) });
    const user = userEvent.setup();
    await instructor();
    await user.click(
      await screen.findByRole("button", { name: "Write a review" }),
    );
    const write = await screen.findByRole("dialog", { name: "Write a review" });
    expect(
      within(write).getByText(/Sign in with your UMD account to write it/),
    ).toBeInTheDocument();
    // Back with the form open (`?write`), not just on the page.
    const signIn = await within(write).findByRole("link", { name: /^Sign in/ });
    const start = new URL(signIn.getAttribute("href") ?? "", "https://x.test");
    const back = new URL(start.searchParams.get("return") ?? "", start);
    expect(back.pathname).toBe(window.location.pathname);
    expect(back.searchParams.get("write")).toBeTruthy();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await fromMenu(user, "Report");
    expect(
      await screen.findByText(/Sign in with your UMD account to report/),
    ).toBeInTheDocument();
  });

  it("holds their grades in a course up against everyone's", async () => {
    setAccount({ reviews: "on" });
    fakeReviewsClient();
    const page = await load("brandt", { course: "CMSC351" });
    if (page.kind !== "instructor") throw new Error("no brandt");
    const [first] = page.instructor.courses;
    if (!first) throw new Error("no grades");
    await renderPage(
      <InstructorPage
        data={{
          ...page.instructor,
          courseGrades: someGrades({ A: 1, F: 9 }),
          gradesByTerm: [
            {
              termId: "202501",
              instructorId: "brandt",
              counts: someGrades({ B: 7 }),
            },
            {
              termId: "202408",
              instructorId: "brandt",
              counts: first.grades.counts,
            },
          ],
        }}
        reviews={page.reviews}
        write={false}
        term="202501"
      />,
    );
    expect(
      await screen.findByRole("columnheader", { name: "Whole course" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Everyone in CMSC351")).toBeInTheDocument();
    // One term's, when the address asks.
    expect(
      screen.getByText(/students\s*in Spring 2025, from PlanetTerp\./),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("combobox", { name: "Grades from" }),
    ).toHaveTextContent("Spring 2025");
  });

  it("asks for only the reviews in a rating band, and says when there are none", async () => {
    setAccount({ reviews: "on" });
    const client = fakeReviewsClient();
    const page = await load("brandt", { course: "CMSC351", rating: "low" });
    if (page.kind !== "instructor") throw new Error("no brandt");
    expect(client.reviews.page).toHaveBeenCalledWith(
      expect.objectContaining({ rating: "low" }),
    );
    await renderPage(
      <InstructorPage
        data={page.instructor}
        reviews={page.reviews}
        write={false}
        rating="low"
      />,
    );
    expect(
      await screen.findByText("No reviews rated under 3 stars."),
    ).toBeInTheDocument();
    // The filter stays, to undo it.
    expect(screen.getByRole("combobox", { name: "Rating" })).toHaveTextContent(
      "Under 3 stars",
    );
  });
});

describe("writing a review", () => {
  it("fixes a stage-0 problem in place, with the specific words, before sending", async () => {
    setAccount({ reviews: "on", user: STUDENT });
    const client = fakeReviewsClient();
    const user = userEvent.setup();
    await instructor();
    const form = await openForm(user);
    await rate(user, form, 4);
    await user.type(
      within(form).getByLabelText("Your review"),
      `${BODY} Notes at https://example.com/cmsc351`,
    );
    await user.click(within(form).getByRole("button", { name: "Post review" }));
    expect(
      within(form).getByText(
        "Take out the link. Reviews can only link to umd.edu.",
        { exact: false },
      ),
    ).toBeInTheDocument();
    expect(
      within(form).getByText("https://example.com/cmsc351"),
    ).toBeInTheDocument();
    expect(client.reviews.submit).not.toHaveBeenCalled();

    // Fixing it takes the problem away as you type.
    const box = within(form).getByLabelText("Your review");
    await user.clear(box);
    await user.type(box, BODY);
    expect(within(form).queryByText(/Take out the link/)).toBeNull();
  });

  it("sends it, and shows it waiting when a person has to look first", async () => {
    setAccount({ reviews: "on", user: STUDENT });
    const held: MyReview = aMyReview({
      status: "held",
      reason: "model-unavailable",
      publishedAt: null,
    });
    let written = false;
    const client = fakeReviewsClient({
      submit: async () => {
        written = true;
        return {
          status: "held",
          reviewId: held.id,
          reason: "model-unavailable",
        };
      },
      mine: async () => ({ reviews: written ? [held] : [] }),
    });
    const user = userEvent.setup();
    await instructor();
    const form = await openForm(user);
    await rate(user, form, 4);
    await user.type(within(form).getByLabelText("Your review"), BODY);
    await user.click(within(form).getByRole("button", { name: "Post review" }));

    await waitFor(() =>
      expect(client.reviews.submit).toHaveBeenCalledWith({
        instructorId: "brandt",
        reviewedName: "Ada Brandt",
        dept: "CMSC",
        course: "CMSC351",
        termId: null,
        rating: 4,
        grade: null,
        body: BODY,
      }),
    );
    // The form closes; your review shows where it stands, only to you.
    await waitFor(() =>
      expect(screen.queryByRole("form", { name: "Write a review" })).toBeNull(),
    );
    expect(
      await screen.findByText("Only you can see this"),
    ).toBeInTheDocument();
    expect(screen.getAllByText(REVIEW_HELD_WORDS).length).toBeGreaterThan(0);
    expect(screen.getByText("Held")).toBeInTheDocument();
    // Yours is right there, so nothing asks you to be the first.
    expect(screen.getByText("No one else's yet.")).toBeInTheDocument();
  });

  it("offers the term under way and earlier ones, never one ahead", async () => {
    // A Sunday in Fall 2026, while the catalog leads with Spring 2027.
    vi.useFakeTimers({
      now: new Date("2026-09-27T16:00:00Z"),
      toFake: ["Date"],
    });
    try {
      setAccount({ reviews: "on", user: STUDENT });
      fakeReviewsClient();
      const user = userEvent.setup();
      await instructor();
      const form = await openForm(user);
      await user.click(
        within(form).getByRole("combobox", { name: "When you took it" }),
      );
      const options = screen.getAllByRole("option").map((o) => o.textContent);
      expect(options.slice(0, 4)).toEqual([
        "Rather not say",
        "Fall 2026",
        "Summer 2026",
        "Spring 2026",
      ]);
      expect(options).not.toContain("Spring 2027");
    } finally {
      vi.useRealTimers();
    }
  });

  it("says why it can't send without clearing what you wrote", async () => {
    setAccount({ reviews: "on", user: STUDENT });
    fakeReviewsClient({
      submit: async () => ({ status: "limit", retryAfterSeconds: 3 * 3600 }),
    });
    const user = userEvent.setup();
    await instructor();
    const form = await openForm(user);
    await rate(user, form, 5);
    await user.type(within(form).getByLabelText("Your review"), BODY);
    await user.click(within(form).getByRole("button", { name: "Post review" }));
    expect(
      await within(form).findByText(
        "You've written 10 reviews this week. You can write another in 3 hours.",
      ),
    ).toBeInTheDocument();
    expect(within(form).getByLabelText("Your review")).toHaveValue(BODY);
  });

  it("says why it didn't send, though the form was closed meanwhile", async () => {
    setAccount({ reviews: "on", user: STUDENT });
    let answerIt: (r: ReviewWriteResult) => void = () => {};
    fakeReviewsClient({
      submit: () =>
        new Promise((resolve) => {
          answerIt = resolve;
        }),
    });
    const user = userEvent.setup();
    await instructor();
    const form = await openForm(user);
    await rate(user, form, 5);
    await user.type(within(form).getByLabelText("Your review"), BODY);
    await user.click(within(form).getByRole("button", { name: "Post review" }));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await act(async () =>
      answerIt({ status: "limit", retryAfterSeconds: 3 * 3600 }),
    );
    expect(
      await screen.findByText(
        "You've written 10 reviews this week. You can write another in 3 hours.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Your review wasn't posted")).toBeInTheDocument();
    const again = await openForm(user);
    expect(within(again).getByLabelText("Your review")).toHaveValue(BODY);
  });
});

describe("your own review", () => {
  const mine = aMyReview();

  it("edits it, starting from what you wrote", async () => {
    setAccount({ reviews: "on", user: STUDENT });
    const client = fakeReviewsClient({
      page: answer([aPageReview({ id: mine.id })]),
      mine: async () => ({ reviews: [mine] }),
    });
    const user = userEvent.setup();
    await instructor();
    expect(await screen.findByText("Yours")).toBeInTheDocument();
    // Yours: edit and delete, never report.
    await user.click(
      screen.getByRole("button", { name: "More for this review" }),
    );
    const actions = await screen.findAllByRole("menuitem");
    expect(actions.map((a) => a.textContent)).toEqual(["Edit", "Delete"]);
    await user.click(screen.getByRole("menuitem", { name: "Edit" }));
    const form = await screen.findByRole("form", { name: "Edit your review" });
    expect(within(form).getByLabelText("Your review")).toHaveValue(mine.body);
    await rate(user, form, 5);
    await user.click(
      within(form).getByRole("button", { name: "Save changes" }),
    );
    await waitFor(() =>
      expect(client.reviews.edit).toHaveBeenCalledWith({
        reviewId: mine.id,
        rating: 5,
        termId: mine.termId,
        grade: mine.grade,
        body: mine.body,
      }),
    );
  });

  it("keeps an edit you've started when the form closes, until it's sent", async () => {
    setAccount({ reviews: "on", user: STUDENT });
    fakeReviewsClient({
      page: answer([aPageReview({ id: mine.id })]),
      mine: async () => ({ reviews: [mine] }),
    });
    const user = userEvent.setup();
    await instructor();
    const openEdit = async () => {
      await user.click(
        await screen.findByRole("button", { name: "More for this review" }),
      );
      await user.click(await screen.findByRole("menuitem", { name: "Edit" }));
      return screen.findByRole("form", { name: "Edit your review" });
    };
    const form = await openEdit();
    await user.type(within(form).getByLabelText("Your review"), " And more.");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const again = await openEdit();
    const words = within(again).getByLabelText("Your review");
    expect(words).toHaveValue(`${mine.body} And more.`);
    // Back to what it said: nothing to keep.
    await user.clear(words);
    await user.type(words, mine.body);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const last = await openEdit();
    expect(within(last).getByLabelText("Your review")).toHaveValue(mine.body);
    // Sent, though the server answers as it was: nothing of it is kept.
    await user.type(within(last).getByLabelText("Your review"), " Sent.");
    await user.click(
      within(last).getByRole("button", { name: "Save changes" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(
      within(await openEdit()).getByLabelText("Your review"),
    ).not.toHaveValue(`${mine.body} Sent.`);
  });

  it("deletes with Undo instead of asking first", async () => {
    setAccount({ reviews: "on", user: STUDENT });
    const client = fakeReviewsClient({
      page: answer([aPageReview({ id: mine.id })]),
      mine: async () => ({ reviews: [mine] }),
    });
    const user = userEvent.setup();
    const { container } = await instructor();
    await screen.findByText("Yours");
    await fromMenu(user, "Delete");
    expect(container.querySelector("article[data-review]")).toBeNull();
    expect(await screen.findByText("Review deleted")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Yours")).toBeInTheDocument();
    expect(client.reviews.delete).not.toHaveBeenCalled();
  });

  it("tells the server once Undo has passed", async () => {
    setAccount({ reviews: "on", user: STUDENT });
    const client = fakeReviewsClient();
    // The toaster, which runs the toast's timer and close.
    function DeleteIt() {
      const remove = useDeleteReview();
      return (
        <button type="button" onClick={() => remove(mine.id)}>
          Delete it
        </button>
      );
    }
    await renderPage(<DeleteIt />);
    await userEvent
      .setup()
      .click(await screen.findByRole("button", { name: "Delete it" }));
    expect(useReviews.getState().deleting[mine.id]).toBe(true);
    // Sonner adds a toast on a timer but applies a dismiss on the next
    // frame, so a dismiss sent before the toast is up is lost. Wait for it.
    expect(await screen.findByText("Review deleted")).toBeInTheDocument();
    // The toast's close (timing out, or dismissed) commits it.
    await act(async () => {
      dismissToast(`review-delete-${mine.id}`);
    });
    await waitFor(() =>
      expect(client.reviews.delete).toHaveBeenCalledWith(
        { reviewId: mine.id },
        { fetcher: expect.any(Function) },
      ),
    );
    // Closing the page in the next moment doesn't stop it.
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("{}"));
    await client.reviews.delete.mock.calls[0]?.[1]?.fetcher?.("/api/x", {});
    expect(fetchSpy).toHaveBeenCalledWith("/api/x", { keepalive: true });
    fetchSpy.mockRestore();
    // The page reads its reviews again.
    await waitFor(() => expect(useReviews.getState().changes).toBe(1));
  });
});

describe("reporting", () => {
  it("sends the reason and folds the review away with thanks", async () => {
    setAccount({ reviews: "on", user: STUDENT });
    const review = aPageReview();
    const client = fakeReviewsClient({ page: answer([review]) });
    const user = userEvent.setup();
    await instructor();
    await fromMenu(user, "Report");
    const form = await screen.findByRole("form", {
      name: "Report this review",
    });
    // Pressed with no reason, it says what's missing and sends nothing.
    await user.click(within(form).getByRole("button", { name: "Send report" }));
    expect(within(form).getByRole("status")).toHaveTextContent(
      "Pick what's wrong with it first.",
    );
    expect(client.reports.create).not.toHaveBeenCalled();
    await user.click(
      within(form).getByRole("radio", { name: "Names a student" }),
    );
    await user.click(within(form).getByRole("button", { name: "Send report" }));
    await waitFor(() =>
      expect(client.reports.create).toHaveBeenCalledWith({
        surface: "review",
        ref: review.id,
        reason: "names-a-student",
        note: null,
      }),
    );
    expect(
      await screen.findByText(/You reported this review/),
    ).toBeInTheDocument();
    expect(screen.queryByText(review.body)).toBeNull();
  });
});

describe("a course's page", () => {
  it("lists who's taught it with their numbers, linking to each", async () => {
    setAccount({ reviews: "on" });
    fakeReviewsClient();
    await course();
    const before = await screen.findByRole("list", { name: "Taught it" });
    const link = within(before).getByRole("link", { name: "Ada Brandt" });
    expect(link).toHaveAttribute("href", "/reviews/brandt?course=CMSC351");
    expect(screen.getAllByTestId("grade-bars")).toHaveLength(1);
    // What you'd weigh, read out whole: when, how they're rated, how they
    // grade here.
    expect(before).toHaveTextContent(/Ada Brandt.*Spring 2025/);
    expect(before).toHaveTextContent(/4\.2 from 61 reviews on PlanetTerp/);
    expect(before).toHaveTextContent(/average GPA \d\.\d\d.*\d+% A, \d+% B/);
  });

  it("counts our reviews in the course's rating, reached from a link in the app too", async () => {
    setAccount({ reviews: "on" });
    fakeReviewsClient({
      page: async () => ({
        terpsicle: [],
        planetTerp: [],
        next: null,
        planetTerpCourse: { rating: 3, reviewCount: 2 },
        terpsicleCourse: { rating: 5, reviewCount: 2 },
      }),
    });
    await course();
    expect(await screen.findByText("from 4 reviews")).toBeVisible();
  });

  it("names the course in its heading, code and title as words apart", async () => {
    setAccount({ reviews: "on" });
    fakeReviewsClient();
    const page = await load("cmsc351");
    if (page.kind !== "course")
      throw new Error("the loader didn't find CMSC351");
    renderPage(
      <CoursePage
        data={{ ...page.course, title: "Algorithms" }}
        reviews={page.reviews}
        write={null}
      />,
      "/reviews/cmsc351",
    );
    const heading = await screen.findByRole("heading", { level: 1 });
    expect(heading.textContent).toBe("CMSC351 Algorithms");
  });

  it("lists everyone our instructor history has, PlanetTerp's or not", async () => {
    setAccount({ reviews: "on" });
    fakeReviewsClient();
    publishFiles({
      [TERMS_KEY]: LISTED,
      "planetterp/manifest.json": aPlanetTerpManifest(),
      [`planetterp/dept/CMSC.${FIXTURE_HASH}.json`]: aPlanetTerpDept(),
      [HISTORY_MANIFEST_KEY]: {
        schemaVersion: 1,
        generatedAt: "2026-09-29T12:00:00.000Z",
        terms: [],
        departments: [{ code: "CMSC", hash: FIXTURE_HASH }],
      },
      [historyDeptKey("CMSC", FIXTURE_HASH)]: {
        schemaVersion: 1,
        dept: "CMSC",
        courses: [
          {
            code: "CMSC351",
            title: "Algorithms",
            offerings: [
              {
                termId: "202601",
                source: "terpsicle",
                instructors: ["Ada Brandt"],
                sections: [{ code: "0101", instructors: ["Ada Brandt"] }],
              },
              {
                termId: "202508",
                source: "terpsicle",
                instructors: ["Ada Brandt", "Jo Early"],
                sections: [],
              },
            ],
          },
        ],
      },
    });
    await course();
    // Newest first, each with the last term they taught it.
    const before = await screen.findByRole("list", { name: "Taught it" });
    expect(before).toHaveTextContent(
      /Ada Brandt.*Spring 2026.*Jo Early.*Fall 2025.*No reviews yet/,
    );
    // Every row opens a page, theirs too: our own, found through the course.
    expect(
      within(before).getByRole("link", { name: /Jo Early/ }),
    ).toHaveAttribute("href", "/reviews/jo-early?course=CMSC351");

    // That page: who they are, what they taught term by term, no reviews.
    const page = await load("jo-early", { course: "CMSC351" });
    if (page.kind !== "taught") throw new Error("the loader didn't find her");
    cleanup();
    await renderPage(<TaughtOnlyPage data={page.taught} write={false} />);
    expect(
      screen.getByRole("heading", { name: "Jo Early", level: 1 }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("list", { name: "Taught in Fall 2025" }),
    ).toHaveTextContent("CMSC351");
    expect(screen.getByText(/No one's reviewed Jo Early yet/)).toBeVisible();
  });

  it("lists every instructor's reviews, each saying who it's about", async () => {
    setAccount({ reviews: "on" });
    fakeReviewsClient({
      page: answer(
        [aPageReview({ body: "Ours about Brandt." })],
        [aPlanetTerpReview({ body: "Theirs about Brandt." })],
      ),
    });
    const { container } = await course();
    expect(await screen.findByText("Ours about Brandt.")).toBeInTheDocument();
    expect(screen.getByText("Theirs about Brandt.")).toBeInTheDocument();
    const cards = container.querySelectorAll("article[data-review]");
    for (const card of cards) expect(card).toHaveTextContent(/^Ada Brandt/);
  });

  it("asks who taught you from its one Write a review", async () => {
    publishTwo();
    setAccount({ reviews: "on", user: STUDENT });
    const client = fakeReviewsClient();
    await course();
    expect(
      screen.getByRole("heading", { name: /^CMSC351/, level: 1 }),
    ).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: /Write a review/ }),
    );
    const form = await screen.findByRole("form", { name: "Write a review" });
    const who = within(form).getByRole("combobox", { name: "Who taught you?" });
    expect(who).toHaveTextContent("Pick an instructor");
    // Sent before it's answered, it says so.
    await rate(user, form, 4);
    await user.type(within(form).getByLabelText("Your review"), BODY);
    await user.click(within(form).getByRole("button", { name: "Post review" }));
    expect(
      within(form).getByText("Pick who taught you first."),
    ).toBeInTheDocument();
    await user.click(who);
    await user.click(await screen.findByRole("option", { name: /Ada Brandt/ }));
    expect(within(form).queryByText("Pick who taught you first.")).toBeNull();
    await user.click(within(form).getByRole("button", { name: "Post review" }));
    await waitFor(() =>
      expect(client.reviews.submit).toHaveBeenCalledWith(
        expect.objectContaining({
          instructorId: "brandt",
          reviewedName: "Ada Brandt",
          course: "CMSC351",
        }),
      ),
    );
  });

  it("keeps what you typed when the form closes", async () => {
    setAccount({ reviews: "on", user: STUDENT });
    fakeReviewsClient();
    await course();
    const user = userEvent.setup();
    const form = await openForm(user);
    await user.type(within(form).getByLabelText("Your review"), "Half a tho");
    await user.click(within(form).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const again = await openForm(user);
    expect(within(again).getByLabelText("Your review")).toHaveValue(
      "Half a tho",
    );
  });

  it("keeps a review you've started while you look at another page", async () => {
    publishTwo();
    setAccount({ reviews: "on", user: STUDENT });
    const client = fakeReviewsClient();
    client.reviews.submit.mockResolvedValue({
      status: "published",
      reviewId: "r1",
    });
    const page = await course();
    const user = userEvent.setup();
    const form = await openForm(user);
    await user.click(within(form).getByRole("combobox", { name: /taught/ }));
    await user.click(await screen.findByRole("option", { name: /Ada Brandt/ }));
    await rate(user, form, 4);
    await user.type(within(form).getByLabelText("Your review"), BODY);
    page.unmount();

    const back = await course();
    const again = await openForm(user);
    expect(within(again).getByLabelText("Your review")).toHaveValue(BODY);
    expect(
      within(again).getByRole("combobox", { name: /taught/ }),
    ).toHaveTextContent("Ada Brandt");
    // In memory, never in the browser's storage.
    expect(JSON.stringify({ ...sessionStorage, ...localStorage })).not.toMatch(
      BODY.slice(0, 20),
    );
    await user.click(
      within(again).getByRole("button", { name: "Post review" }),
    );
    await waitFor(() => expect(client.reviews.submit).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    back.unmount();

    // Posted, it's forgotten.
    await course();
    const fresh = await openForm(user);
    expect(within(fresh).getByLabelText("Your review")).toHaveValue("");
  });

  it("names the class you took and haven't reviewed, and fills in the term", async () => {
    publishTwo();
    setAccount({ reviews: "on", user: STUDENT });
    fakeReviewsClient();
    yourPlans.value = {
      ...NO_LOCAL,
      plans: [
        aPlan({
          termId: "202601",
          courses: [
            aPlanCourse({
              courseCode: "CMSC351",
              sectionCode: "0101",
              snapshot: aSectionSnapshot({ instructors: ["Ada Brandt"] }),
            }),
          ],
        }),
      ],
    };
    await course();
    expect(
      await screen.findByText(/^You took it with Ada Brandt in Spring 2026\./),
    ).toBeInTheDocument();
    const form = await openForm(userEvent.setup());
    expect(
      within(form).getByRole("combobox", { name: "Who taught you?" }),
    ).toHaveTextContent("Ada Brandt");
    expect(within(form).getByLabelText("When you took it")).toHaveTextContent(
      "Spring 2026",
    );
  });

  // Owner, 2026-09-30: never the signed-out state first.
  it("says nothing by the button until it knows whether the class was yours", async () => {
    fakeReviewsClient({ mine: () => new Promise(() => {}) });
    setAccount({ reviews: "on", user: STUDENT });
    await course();
    const yours = await screen.findByRole("region", { name: "Your review" });
    // Long enough for this device's plans to have been read.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(yours).toHaveAttribute("data-your-review", "waiting");
    expect(yours).toHaveTextContent(/^Write a review$/);
  });

  it("asks who taught you when your plans know only the course", async () => {
    publishTwo();
    setAccount({ reviews: "on", user: STUDENT });
    fakeReviewsClient();
    // A transcript's term: the course, not who taught it; and a schedule
    // of a term Testudo no longer lists, which doesn't count.
    yourPlans.value = {
      ...NO_LOCAL,
      plans: [
        aPlan({
          termId: "202508",
          courses: [
            aPlanCourse({
              courseCode: "CMSC351",
              sectionCode: "0101",
              snapshot: aSectionSnapshot({ instructors: ["Ada Brandt"] }),
            }),
          ],
        }),
      ],
      fourYear: aFourYear({
        entries: [aFourYearEntry({ term: "202508", code: "CMSC351" })],
      }),
    };
    await course();
    expect(
      await screen.findByText(/^You took it in Fall 2025\./),
    ).toBeInTheDocument();
    const form = await openForm(userEvent.setup());
    expect(
      within(form).getByRole("combobox", { name: "Who taught you?" }),
    ).toHaveTextContent("Pick an instructor");
  });

  it("says you've reviewed it, with Edit, once you have", async () => {
    setAccount({ reviews: "on", user: STUDENT });
    fakeReviewsClient({
      mine: async () => ({
        reviews: [aMyReview({ createdAt: "2026-05-02T14:00:00.000Z" })],
      }),
    });
    yourPlans.value = {
      ...NO_LOCAL,
      plans: [
        aPlan({
          termId: "202601",
          courses: [
            aPlanCourse({
              courseCode: "CMSC351",
              sectionCode: "0101",
              snapshot: aSectionSnapshot({ instructors: ["Ada Brandt"] }),
            }),
          ],
        }),
      ],
    };
    await course();
    const box = await screen.findByRole("region", {
      name: "Your review",
    });
    expect(
      await within(box).findByText(/You reviewed Ada Brandt in May 2026/),
    ).toHaveTextContent(/Posted\.$/);
    expect(
      within(box).getByRole("button", { name: "Edit your review" }),
    ).toBeInTheDocument();
  });
});

describe("/reviews", () => {
  it("shows a first-time visitor its numbers, the newest reviews, what's most taken and every department", async () => {
    setAccount({ reviews: "on" });
    fakeReviewsClient({
      latest: async () => ({
        terpsicle: [
          aPageReview({ createdMonth: "2027-02", body: "Ours, just posted." }),
        ],
        planetTerp: [
          aPlanetTerpReview({
            createdMonth: "2026-11",
            course: null,
            body: "Theirs, from the fall.",
          }),
        ],
        instructors: { brandt: "Ada Brandt" },
      }),
    });
    publishFiles({
      [TERMS_KEY]: aTermsFile(),
      [manifestKey(fixtureTermId)]: aManifest(),
      "planetterp/manifest.json": aPlanetTerpManifest({
        index: { hash: FIXTURE_HASH },
      }),
      [planetTerpIndexKey(FIXTURE_HASH)]: aPlanetTerpIndex({
        totals: {
          courses: 4512,
          professors: 3121,
          reviews: 21044,
          grades: 100,
          counts: someGrades(),
        },
      }),
    });
    const data = await loadHome();
    await renderPage(<ReviewsHomePage data={data} q="" />);
    // Titled like every page: the product's name; being free goes without saying.
    expect(
      screen.getByRole("heading", { name: "Reviews", level: 1 }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/no sign-in/)).toBeNull();
    // The numbers, as PlanetTerp's front page counts them.
    for (const [label, n] of [
      ["Courses", "4,512"],
      ["Professors", "3,121"],
      ["Reviews", "21,044"],
    ] as const)
      expect(
        screen
          .getByText(label, { selector: "dt" })
          .closest("div")
          ?.querySelector(".sr-only"),
      ).toHaveTextContent(n);
    // The newest reviews, ours and PlanetTerp's, each saying who it's about.
    const recent = screen
      .getByRole("heading", { name: "Recent reviews" })
      .closest("section") as HTMLElement;
    const cards = [...recent.querySelectorAll("article[data-review]")];
    expect(cards.map((c) => c.textContent)).toEqual([
      expect.stringMatching(/^Ada Brandt in CMSC351.*Ours, just posted\./),
      expect.stringMatching(/^Ada Brandt.*Theirs, from the fall\./),
    ]);
    expect(
      within(recent).getByRole("link", { name: /Ada Brandt\s*in\s*CMSC351/ }),
    ).toHaveAttribute("href", "/reviews/brandt?course=CMSC351");
    // Grades across UMD, then the most reviewed, in the narrow column.
    const side = screen.getByLabelText("More on Reviews");
    expect(
      within(side).getByRole("heading", { name: "Grades across UMD" }),
    ).toBeInTheDocument();
    expect(
      within(side).getByRole("heading", { name: "Most reviewed" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /CMSC351\s*Algorithms/ }),
    ).toHaveAttribute("href", "/reviews/cmsc351");
    expect(screen.getByText("13,592")).toBeInTheDocument();
    const most = screen
      .getByRole("heading", { name: "Most reviewed", level: 2 })
      .closest("section") as HTMLElement;
    expect(
      within(most).getByRole("link", { name: "Ada Brandt" }),
    ).toHaveAttribute("href", "/reviews/brandt");
    // No department listing, and no "Courses in your plans" (owner).
    expect(screen.queryByRole("heading", { name: "Departments" })).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Where this comes from" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Write a review/ }),
    ).toBeInTheDocument();
  });
});

describe("/reviews search", () => {
  it("finds instructors and courses alike, and the server's HTML has them", async () => {
    setAccount({ reviews: "on" });
    fakeReviewsClient();
    publishFiles({
      "planetterp/manifest.json": aPlanetTerpManifest({
        index: { hash: FIXTURE_HASH },
      }),
      [planetTerpIndexKey(FIXTURE_HASH)]: aPlanetTerpIndex({
        instructors: {
          brandt: ["Ada Brandt", ["CMSC"]],
          canada_jo: ["Jo Canada", ["MATH"]],
        },
      }),
    });
    const data = await loadHome("ada");
    expect(data.results.instructors).toEqual([
      ["brandt", "Ada Brandt"],
      ["canada_jo", "Jo Canada"],
    ]);
    await renderPage(<ReviewsHomePage data={data} q="ada" />);
    const instructors = screen.getByRole("list", { name: "Instructors" });
    expect(
      within(instructors).getByRole("link", { name: "Jo Canada" }),
    ).toHaveAttribute("href", "/reviews/canada-jo");
  });

  it("puts the course called just what you typed first, as Schedule's search does", async () => {
    setAccount({ reviews: "on" });
    fakeReviewsClient();
    const row = (code: string, title: string): CourseSearchRow => [
      code,
      title,
      3,
      3,
      [],
    ];
    publishFiles({
      [COURSE_INDEX_MANIFEST_KEY]: aCourseIndexManifest(),
      [courseSearchKey(FIXTURE_HASH)]: aCourseSearchFile({
        courses: [
          row("BIOI607", "Data Structures and Algorithms for Bioinformatics"),
          // More of them than the list holds, all before it by code.
          ...Array.from({ length: SEARCH_RESULTS }, (_, i) =>
            row(`CMSC10${i}`, `Algorithms in Practice ${i}`),
          ),
          row("CMSC351", "Algorithms"),
          row("STAT400", "Jose Statistics"),
        ],
      }),
      "planetterp/manifest.json": aPlanetTerpManifest({
        index: { hash: FIXTURE_HASH },
      }),
      [planetTerpIndexKey(FIXTURE_HASH)]: aPlanetTerpIndex({
        instructors: { calderon: ["Jose Calderon", ["MATH"]] },
      }),
    });
    const { results } = await loadHome("algorithms");
    expect(results.courses[0]?.[0]).toBe("CMSC351");
    expect(results.courses).toHaveLength(SEARCH_RESULTS);
    // A department browses its courses, and only its own; four letters that
    // aren't one are a name's.
    const cmsc = (await loadHome("cmsc")).results;
    expect(cmsc.dept).toBe("CMSC");
    expect(cmsc.courses).toHaveLength(SEARCH_RESULTS + 1);
    const jose = (await loadHome("jose")).results;
    expect(jose.dept).toBeNull();
    expect(jose.instructors).toEqual([["calderon", "Jose Calderon"]]);
  });

  it("⌘K (Ctrl K off a Mac) focuses the search box, which shows the key", async () => {
    setAccount({ reviews: "on" });
    fakeReviewsClient();
    publishFiles({
      "planetterp/manifest.json": aPlanetTerpManifest({
        index: { hash: FIXTURE_HASH },
      }),
      [planetTerpIndexKey(FIXTURE_HASH)]: aPlanetTerpIndex(),
    });
    const data = await loadHome("");
    await renderPage(<ReviewsHomePage data={data} q="" />);
    const user = userEvent.setup();
    // The stand-in or the box it hands over to: the same field to the eye.
    const box = screen.getByLabelText("Search instructors and courses");
    expect(box).not.toHaveFocus();
    expect(box.closest("[data-shortcut]")).toHaveAttribute(
      "data-shortcut",
      "Ctrl+K",
    );
    await user.keyboard("{Control>}k{/Control}");
    await waitFor(() =>
      expect(
        screen.getByLabelText("Search instructors and courses"),
      ).toHaveFocus(),
    );
  });
});

describe("addresses", () => {
  it("move to one address per page, and tell courses from instructors", async () => {
    publishFiles({
      "planetterp/manifest.json": aPlanetTerpManifest({
        index: { hash: FIXTURE_HASH },
      }),
      [`planetterp/dept/CMSC.${FIXTURE_HASH}.json`]: aPlanetTerpDept(),
      [planetTerpIndexKey(FIXTURE_HASH)]: aPlanetTerpIndex(),
    });
    fakeReviewsClient();
    expect(await load("CMSC351")).toEqual({
      kind: "moved",
      slug: "cmsc351",
    });
    expect(await load("Brandt")).toEqual({
      kind: "moved",
      slug: "brandt",
    });
    expect((await load("brandt")).kind).toBe("instructor");
    expect((await load("cmsc351")).kind).toBe("course");
    expect(await load("zzzz999")).toEqual({
      kind: "missing",
      what: "course",
    });
  });
});

describe("a page nobody publishes", () => {
  it("is not found, with who the address may have meant", async () => {
    publishFiles({
      "planetterp/manifest.json": aPlanetTerpManifest({
        index: { hash: FIXTURE_HASH },
      }),
      [`planetterp/dept/CMSC.${FIXTURE_HASH}.json`]: aPlanetTerpDept(),
      [planetTerpIndexKey(FIXTURE_HASH)]: aPlanetTerpIndex(),
    });
    expect(
      await loadInstructorPage(
        "ada-brandt",
        undefined,
        await readerFor(undefined),
      ),
    ).toBeNull();
    const suggestions = await instructorSuggestions(
      "ada-brandt",
      await readerFor(undefined),
    );
    await renderPage(
      <ReviewsNotFound data={{ what: "instructor", suggestions }} />,
    );
    expect(
      screen.getByRole("heading", { name: "Instructor not found" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ada Brandt" })).toHaveAttribute(
      "href",
      "/reviews/brandt",
    );
  });
});

describe("/reviews/mine", () => {
  it("says where each review stands, and why one wasn't posted", async () => {
    setAccount({ reviews: "on", user: STUDENT });
    fakeReviewsClient({
      mine: async () => ({
        reviews: [
          aMyReview({ id: "rvHeldReview0000000001", status: "held" }),
          aMyReview({
            id: "rvRejectedReview000001",
            status: "rejected",
            reason: "targets-person",
            course: "CMSC330",
          }),
        ],
      }),
    });
    await renderPage(<MyReviewsPage />, "/reviews/mine");
    expect(await screen.findByText("Held")).toBeInTheDocument();
    expect(screen.getByText(REVIEW_HELD_WORDS)).toBeInTheDocument();
    expect(screen.getByText("Not posted")).toBeInTheDocument();
    expect(
      screen.getByText(
        "It wasn't posted. Why: Targets a person. You can delete it and write a new one.",
      ),
    ).toBeInTheDocument();
  });

  it("starts you off when you haven't written one", async () => {
    setAccount({ reviews: "on", user: STUDENT });
    fakeReviewsClient({ mine: async () => ({ reviews: [] }) });
    await renderPage(<MyReviewsPage />, "/reviews/mine");
    expect(
      await screen.findByRole("heading", { name: "No reviews yet" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Find a course" })).toHaveAttribute(
      "href",
      "/reviews",
    );
  });

  it("asks you to sign in when you aren't", async () => {
    setAccount({ reviews: "on" });
    fakeReviewsClient();
    await renderPage(<MyReviewsPage />, "/reviews/mine");
    expect(
      await screen.findByText(/Sign in with your UMD account to see/),
    ).toBeInTheDocument();
  });
});
