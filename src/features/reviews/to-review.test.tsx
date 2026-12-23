import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  COURSE_INDEX_MANIFEST_KEY,
  courseIndexDeptKey,
  TERMS_KEY,
} from "~/core/schema";
import { NO_LOCAL } from "~/features/home/local";
import {
  aCourseIndexDept,
  aCourseIndexEntry,
  aCourseIndexManifest,
  aFourYear,
  aFourYearEntry,
  aPlan,
  aPlanCourse,
  aPlanetTerpDept,
  aPlanetTerpManifest,
  aSectionSnapshot,
  aTerm,
  aTermsFile,
  FIXTURE_HASH,
} from "~/fixtures";
import { loadReviewsHome, readerFor } from "./page-data";
import {
  fakeReviewsClient,
  publishFiles,
  renderPage,
  resetReviewsUi,
  STUDENT,
  setAccount,
} from "./testing";
import { ReviewsThinPage } from "./thin-page";
import { YourReviewsColumn } from "./to-review";

// The classes you took, as Reviews lists them: who taught you, which course,
// what it was called and when.

vi.mock("~/features/prefs/account-sync", () => ({
  syncPrefs: () => {},
  stopPrefsSync: () => {},
}));

// This device's plans: CMSC351 with Ada Brandt in Spring 2026, and
// CMSC132 in Fall 2025 from the four-year plan, which doesn't say with whom.
vi.mock("~/features/home/local", async (original) => {
  const actual = await original<typeof import("~/features/home/local")>();
  return { ...actual, readHomeLocal: async () => TOOK };
});
const TOOK = {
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
  fourYear: aFourYear({
    entries: [aFourYearEntry({ term: "202508", code: "CMSC132" })],
  }),
};

const FILES = {
  [TERMS_KEY]: aTermsFile({
    terms: [
      aTerm(),
      aTerm({
        id: "202601",
        name: "Spring 2026",
        season: "spring",
        year: 2026,
      }),
    ],
  }),
  "planetterp/manifest.json": aPlanetTerpManifest(),
  [`planetterp/dept/CMSC.${FIXTURE_HASH}.json`]: aPlanetTerpDept(),
};

/** The course index, with these titles, in its files' order: by code. */
const titled = (titles: Record<string, string>) => ({
  [COURSE_INDEX_MANIFEST_KEY]: aCourseIndexManifest(),
  [courseIndexDeptKey("CMSC", FIXTURE_HASH)]: aCourseIndexDept({
    courses: Object.entries(titles).map(([code, title]) =>
      aCourseIndexEntry({ code, title }),
    ),
  }),
});

const TITLES = titled({
  CMSC132: "Object-Oriented Programming II",
  CMSC351: "Algorithms",
});

beforeEach(() => {
  resetReviewsUi();
  setAccount({ reviews: "on", user: STUDENT });
  fakeReviewsClient();
});

/** A list's rows, once `list` is on the page. */
async function rowsOf(list: string) {
  const items = within(
    await screen.findByRole("list", { name: list }),
  ).getAllByRole("listitem");
  const row = (code: string) =>
    items.find((li) => li.textContent?.includes(code)) as HTMLElement;
  return { named: row("CMSC351"), unnamed: row("CMSC132") };
}

describe("your classes on /reviews", () => {
  it("say what each class was: its course's title beside who, where and when", async () => {
    publishFiles({ ...FILES, ...TITLES });
    await renderPage(<YourReviewsColumn />);
    const { named, unnamed } = await rowsOf("Classes to review");
    expect(await within(named).findByText(/Algorithms$/)).toBeInTheDocument();
    expect(named).toHaveTextContent(
      "Ada Brandt in CMSC351Spring 2026 · Algorithms",
    );
    expect(unnamed).toHaveTextContent(
      "CMSC132 Object-Oriented Programming IIFall 2025 · Who taught you?",
    );
    // Where a row leads hasn't changed.
    expect(within(named).getByRole("link")).toHaveAttribute(
      "href",
      expect.stringMatching(/^\/reviews\/brandt\?course=CMSC351&write=/),
    );
    expect(within(unnamed).getByRole("link")).toHaveAttribute(
      "href",
      "/reviews/cmsc132",
    );
  });

  it("say what they know where the course index has no title", async () => {
    publishFiles({ ...FILES, ...titled({ CMSC351: "Algorithms" }) });
    await renderPage(<YourReviewsColumn />);
    const { named, unnamed } = await rowsOf("Classes to review");
    await within(named).findByText(/Algorithms$/);
    expect(unnamed).toHaveTextContent("CMSC132Fall 2025 · Who taught you?");
  });

  it("say what they know when the course index won't load", async () => {
    publishFiles(FILES);
    await renderPage(<YourReviewsColumn />);
    const { named, unnamed } = await rowsOf("Classes to review");
    expect(named).toHaveTextContent("Ada Brandt in CMSC351Spring 2026");
    expect(named).not.toHaveTextContent("·");
    expect(unnamed).toHaveTextContent("CMSC132Fall 2025 · Who taught you?");
  });

  it("say it on the thin page too, each still a way out to PlanetTerp", async () => {
    publishFiles({ ...FILES, ...TITLES });
    const data = await loadReviewsHome(undefined, await readerFor(undefined));
    await renderPage(<ReviewsThinPage data={data} />);
    const { named, unnamed } = await rowsOf("Your classes");
    await within(named).findByText(/Algorithms$/);
    expect(named).toHaveTextContent(
      "Ada Brandt in CMSC351Spring 2026 · Algorithms",
    );
    expect(unnamed).toHaveTextContent(
      "CMSC132 Object-Oriented Programming IIFall 2025",
    );
    expect(
      within(named).getByRole("link", {
        name: "Reviews of Ada Brandt in CMSC351 on PlanetTerp",
      }),
    ).toHaveAttribute("href", "https://planetterp.com/professor/brandt");
  });
});
