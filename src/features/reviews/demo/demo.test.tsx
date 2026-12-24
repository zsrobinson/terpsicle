import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReviewsPageSearch } from "~/core/schema";
import { NO_LOCAL, readHomeLocal } from "~/features/home/local";
import { aFourYear, aFourYearEntry } from "~/fixtures";
import { MyReviewsPage } from "../mine-page";
import { loadReviewsPage } from "../page-data";
import { ReviewsPage } from "../reviews-page";
import {
  fakeReviewsClient,
  renderPage,
  resetReviewsUi,
  setAccount,
} from "../testing";
import { YourReviewsColumn } from "../to-review";
import { demoReader, resetDemo } from "./api";
import chem from "./data/chem.json";
import cmsc from "./data/cmsc.json";
import cmsc351 from "./data/cmsc351.json";
import econ from "./data/econ.json";
import index from "./data/index.json";
import math from "./data/math.json";
import { SAMPLE_REVIEWS, SAMPLE_YOURS } from "./data/samples";
import {
  DemoCourseExtraSchema,
  DemoDeptSchema,
  DemoIndexSchema,
} from "./data/schema";
import { ReviewsDemoProvider } from "./provider";

// This device's plans: none, unless a test says so.
vi.mock("~/features/home/local", async (original) => {
  const actual = await original<typeof import("~/features/home/local")>();
  return { ...actual, readHomeLocal: vi.fn(async () => actual.NO_LOCAL) };
});

const DEPTS = [chem, cmsc, econ, math];

let client: ReturnType<typeof fakeReviewsClient>;
const fetched = vi.fn(async () => new Response("{}"));
beforeEach(() => {
  resetReviewsUi();
  resetDemo();
  vi.mocked(readHomeLocal).mockResolvedValue(NO_LOCAL);
  client = fakeReviewsClient();
  // As production has it: signed out, and our own Reviews off.
  setAccount({ reviews: "off" });
  fetched.mockClear();
  vi.stubGlobal("fetch", fetched);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function open(slug: string, search: ReviewsPageSearch = {}) {
  const page = await loadReviewsPage(slug, search, demoReader);
  if (page.kind === "missing" || page.kind === "moved")
    throw new Error(`The demo has no page at ${slug}`);
  return renderPage(
    <ReviewsDemoProvider>
      <ReviewsPage page={page} search={search} />
    </ReviewsDemoProvider>,
    `/reviews/demo/${slug}`,
  );
}

const BODY =
  "The practice problems are the best way to study, and the homework is where it clicks.";

describe("the demo's data", () => {
  it("is what the recording script writes", () => {
    for (const dept of DEPTS)
      expect(() => DemoDeptSchema.parse(dept)).not.toThrow();
    expect(() => DemoIndexSchema.parse(index)).not.toThrow();
    expect(() => DemoCourseExtraSchema.parse(cmsc351)).not.toThrow();
  });

  it("has a page for everyone and everything a sample is about", () => {
    const codes = new Set(DEPTS.flatMap((d) => d.courses.map((c) => c.code)));
    const people = new Set(DEPTS.flatMap((d) => Object.keys(d.instructors)));
    for (const r of [...SAMPLE_REVIEWS, ...SAMPLE_YOURS]) {
      expect(codes).toContain(r.course);
      expect(people).toContain(r.instructorId);
    }
  });

  it("never rates a real instructor low", () => {
    for (const r of [...SAMPLE_REVIEWS, ...SAMPLE_YOURS])
      expect(r.rating, r.id).toBeGreaterThanOrEqual(4);
  });
});

describe("the demo's pages", () => {
  it("are the real ones, and every link in them stays in the demo", async () => {
    await open("cmsc351");
    expect(
      await screen.findByRole("heading", { level: 1, name: /Algorithms$/ }),
    ).toBeInTheDocument();
    const teaching = screen.getByRole("list", { name: /^Teaching in / });
    expect(within(teaching).getAllByRole("link").length).toBeGreaterThan(0);
    const ours = screen
      .getAllByRole("link")
      .map((a) => a.getAttribute("href") ?? "")
      .filter((href) => href.startsWith("/reviews"));
    expect(ours.length).toBeGreaterThan(5);
    for (const href of ours) expect(href).toMatch(/^\/reviews(\/demo.*)?$/);
  });

  it("keep the bar's search, which is above the page, in the demo", async () => {
    const user = userEvent.setup();
    await open("cmsc351");
    const bar = document.querySelector<HTMLElement>('[data-slot="app-bar"]');
    if (!bar) throw new Error("No bar");
    await user.type(
      await within(bar).findByRole("combobox", {
        name: "Search instructors and courses",
      }),
      "kruskal",
    );
    const hit = await screen.findByRole("option", { name: /Clyde Kruskal/ });
    expect(hit.closest("a") ?? hit.querySelector("a")).toHaveAttribute(
      "href",
      "/reviews/demo/kruskal",
    );
    expect(fetched).not.toHaveBeenCalled();
  });

  it("say once that it's a demo, and mark every sample beside its name or stars", async () => {
    await open("cmsc351");
    const badges = await screen.findAllByText("Sample");
    const rows = [...document.querySelectorAll("article[data-review]")];
    expect(rows.length).toBeGreaterThan(0);
    expect(badges.map((b) => b.closest("article"))).toEqual(rows);
    for (const b of badges) expect(b).toHaveAttribute("data-slot", "badge");
    expect(
      screen.getAllByText(/^A demo: real ratings and grades, sample reviews/),
    ).toHaveLength(1);
  });

  it("don't say you took or reviewed what you didn't", async () => {
    const user = userEvent.setup();
    // One of the sample "yours" is about him in this course.
    await open("cmsc330");
    expect(
      await screen.findByText(/^It helps the next student decide\./),
    ).toBeInTheDocument();
    expect(screen.queryByText(/You (took|reviewed)/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Write a review" }));
    const form = await screen.findByRole("form", { name: "Write a review" });
    expect(
      within(form).getByRole("combobox", { name: "Who taught you?" }),
    ).toHaveTextContent("Pick an instructor");
    cleanup();
    await renderPage(
      <ReviewsDemoProvider>
        <YourReviewsColumn />
      </ReviewsDemoProvider>,
      "/reviews/demo",
    );
    expect(
      await screen.findByRole("list", { name: "Your reviews" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("list", { name: "Classes to review" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/You've reviewed/)).not.toBeInTheDocument();
  });

  it("say what your own plans say you took", async () => {
    vi.mocked(readHomeLocal).mockResolvedValue({
      ...NO_LOCAL,
      fourYear: aFourYear({
        entries: [
          aFourYearEntry({ term: "202508", code: "CMSC351" }),
          // The demo has no page for it, so it isn't offered.
          aFourYearEntry({ term: "202508", code: "ENGL101" }),
        ],
      }),
    });
    await renderPage(
      <ReviewsDemoProvider>
        <YourReviewsColumn />
      </ReviewsDemoProvider>,
      "/reviews/demo",
    );
    const list = await screen.findByRole("list", { name: "Classes to review" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(list).toHaveTextContent("CMSC351");
    const yours = screen.getByRole("list", { name: "Your reviews" });
    expect(within(yours).getAllByText("Sample")).toHaveLength(
      SAMPLE_YOURS.length,
    );
    // Its titles come from our own course files, asked for only now.
    await waitFor(() => expect(fetched).toHaveBeenCalled());
  });

  it("keep a course's opened and sorted instructors in the address, for Back", async () => {
    const user = userEvent.setup();
    await open("math140");
    const before = await screen.findByRole("list", {
      name: "Taught it before",
    });
    const listed = within(before).getAllByRole("listitem").length;
    await user.click(screen.getByRole("button", { name: /^Show \d+ more$/ }));
    const rows = await within(before).findAllByRole("listitem");
    await waitFor(() => expect(rows.length).toBeGreaterThan(listed));
    expect(
      screen.queryByRole("button", { name: /^Show \d+ more$/ }),
    ).toBeNull();
    // The button's gone: focus is on the first row it brought, not the page.
    expect(
      within(
        within(before).getAllByRole("listitem")[listed] as HTMLElement,
      ).getByRole("link"),
    ).toHaveFocus();
  });

  it("open for an instructor, and for them in one course", async () => {
    await open("kruskal", { course: "CMSC351" });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Clyde Kruskal" }),
    ).toBeInTheDocument();
  });

  it("post a review to the page and send nothing", async () => {
    const user = userEvent.setup();
    await open("kruskal", { course: "CMSC351" });
    await user.click(
      await screen.findByRole("button", { name: "Write a review" }),
    );
    const form = await screen.findByRole("form", { name: "Write a review" });
    act(() => within(form).getByRole("slider", { name: "Rating" }).focus());
    await user.keyboard("{End}");
    await user.type(within(form).getByLabelText("Your review"), BODY);
    await user.click(within(form).getByRole("button", { name: "Post review" }));
    await waitFor(() =>
      expect(screen.queryByRole("form")).not.toBeInTheDocument(),
    );
    // The route reads the page again after a write; here, by hand.
    cleanup();
    await open("kruskal", { course: "CMSC351" });
    expect(await screen.findByText(BODY)).toBeInTheDocument();
    for (const call of [
      client.reviews.submit,
      client.reviews.page,
      client.reviews.mine,
    ])
      expect(call).not.toHaveBeenCalled();
    expect(fetched).not.toHaveBeenCalled();
  });

  it("list what you wrote, signed out as you are", async () => {
    await renderPage(
      <ReviewsDemoProvider>
        <MyReviewsPage />
      </ReviewsDemoProvider>,
      "/reviews/demo/mine",
    );
    await waitFor(() =>
      expect(document.querySelectorAll("article[data-review]")).toHaveLength(
        SAMPLE_YOURS.length,
      ),
    );
    expect(client.reviews.mine).not.toHaveBeenCalled();
  });
});
