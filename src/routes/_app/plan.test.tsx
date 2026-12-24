import "fake-indexeddb/auto";
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
  stringifySearchWith,
} from "@tanstack/react-router";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Dexie from "dexie";
import { toast } from "sonner";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { GEN_ED_REQUIREMENTS } from "~/core/four-year/gen-ed";
import { LOCAL_DB_NAME } from "~/core/schema";
import type { FourYearDoc } from "~/core/schema/four-year";
import { FLAGS_OFF, useAccount } from "~/features/auth/account-store";
import { resetFourYearStart, startFourYear } from "~/features/four-year/data";
import {
  INITIAL_FOUR_YEAR_STORE,
  useFourYear,
  validDocs,
  whenSaved,
} from "~/features/four-year/store";
import {
  PLAN_BOARD_ID,
  PLAN_SIDEBAR_ID,
} from "~/features/four-year/workbench-store";
import { resetSyncedPrefsForTests } from "~/features/prefs/synced-prefs";
import { useSyncStatus } from "~/features/sync/status";
import {
  aFourYear,
  aFourYearCreditEntry,
  aFourYearEntry,
  aFourYearWildcardEntry,
  aPlan,
  aPlanCourse,
  aSavedCourse,
  aTerm,
  aTermsFile,
  mockDataSource,
} from "~/fixtures";
import { COARSE_POINTER, MOBILE_QUERY } from "~/hooks/use-media-query";
import { track } from "~/lib/analytics";
import { isApple } from "~/lib/shortcuts";
import { type Bucket, createBucketDataSource } from "~/state/data-source";
import { TerpsicleDb } from "~/state/db";
import { termsQuery } from "~/state/query/catalog";
import {
  createMemoryQueryStorage,
  setQueryStorage,
} from "~/state/query/persister";
import { connectPublished } from "~/state/query/published";
import { createTestQueryClient } from "~/state/query/testing";
import { Toaster } from "~/ui/sonner";
import { TooltipProvider } from "~/ui/tooltip";
import { Route as AppRoute } from "../_app";
import { Route } from "./plan";
import { Route as CourseRoute } from "./plan.course.$code";
import { Route as ImportRoute } from "./plan.import";
import { Route as OverviewRoute } from "./plan.index";
import { Route as ProblemsRoute } from "./plan.problems";
import { Route as SamplesRoute } from "./plan.samples";
import { Route as SearchRoute } from "./plan.search";

// /plan on the fixtures' course index and a fake IndexedDB. 2026-09-26 is in
// Fall 2026, so a plan from Fall 2025 has two done semesters and one in
// progress.

vi.mock("~/lib/analytics", async (original) => ({
  ...(await original<typeof import("~/lib/analytics")>()),
  track: vi.fn(),
}));

/** The next sample-plan load fails with this, once (the Samples route's loader). */
const templateLoads = vi.hoisted(() => ({ fail: null as Error | null }));
vi.mock("~/features/four-year/template-files", async (original) => {
  const real =
    await original<typeof import("~/features/four-year/template-files")>();
  return {
    ...real,
    loadTemplates: async () => {
      const error = templateLoads.fail;
      templateLoads.fail = null;
      if (error) throw error;
      return real.loadTemplates();
    },
  };
});

const NOW = "2026-09-26T16:00:00.000Z";

let router: ReturnType<typeof createRouter>;

/**
 * The real `/plan` routes (the layout's search schema, a route per view,
 * a course's drill-in, the old `?tab=` and `?course=` links, push and
 * replace, Back) on a memory history,
 * in `client` when given (else a fresh one per render), reading `bucket`.
 */
function renderPlan(
  initial = "/plan",
  client?: QueryClient,
  bucket: Bucket = mockDataSource,
) {
  connectPublished(createBucketDataSource(bucket));
  // Before the page's own call, which then shares this start.
  void startFourYear();
  const root = createRootRoute();
  const app = AppRoute.update({
    id: "/_app",
    getParentRoute: () => root,
  } as never);
  const plan = Route.update({
    id: "/plan",
    path: "/plan",
    getParentRoute: () => app,
  } as never);
  const views = (
    [
      [OverviewRoute, "/"],
      [ProblemsRoute, "/problems"],
      [SearchRoute, "/search"],
      [SamplesRoute, "/samples"],
      [ImportRoute, "/import"],
      [CourseRoute, "/course/$code"],
    ] as const
  ).map(([view, path]) =>
    view.update({ id: path, path, getParentRoute: () => plan } as never),
  );
  router = createRouter({
    routeTree: root.addChildren([app.addChildren([plan.addChildren(views)])]),
    history: createMemoryHistory({ initialEntries: [initial] }),
    // As src/router.tsx writes search params.
    stringifySearch: stringifySearchWith(JSON.stringify),
  });
  render(
    <TooltipProvider delayDuration={0}>
      <RouterProvider router={router} />
      <Toaster />
    </TooltipProvider>,
    client
      ? {
          wrapper: ({ children }) => (
            <QueryClientProvider client={client}>
              {children}
            </QueryClientProvider>
          ),
        }
      : undefined,
  );
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
}

/**
 * Puts `words` in the search box at once. Typed, each key draws the 50
 * results again, which is most of a test that's about something else.
 */
async function search(
  user: ReturnType<typeof userEvent.setup>,
  box: HTMLElement,
  words: string,
) {
  await user.clear(box);
  await user.paste(words);
  expect(box).toHaveValue(words);
}

async function seed(doc: FourYearDoc) {
  const db = new TerpsicleDb();
  await db.open();
  await db.fourYear.put(doc);
  db.close();
}

async function saved(): Promise<FourYearDoc[]> {
  await whenSaved();
  const db = new TerpsicleDb();
  await db.open();
  const rows = await db.fourYear.toArray();
  db.close();
  return rows;
}

/** A button in the toast that says `text`. */
function toastButton(text: string, name: string): HTMLElement {
  const toast = screen.getByText(text).closest("[data-sonner-toast]");
  if (!(toast instanceof HTMLElement)) throw new Error(`No toast "${text}"`);
  return within(toast).getByRole("button", { name });
}

const column = (name: string) =>
  screen.getByRole("region", { name: new RegExp(`^${name}$`) });

/** A semester's list of courses, without its header's credits. */
const courseList = (name: string) =>
  screen.getByRole("list", { name: `${name} courses` });

/** A course's row in its semester. */
const courseRow = (code: string) => {
  // In its semester: a problem listed beside it opens with its code too.
  const board = document.getElementById(PLAN_BOARD_ID);
  if (!board) throw new Error("No semesters");
  return within(board).getByRole("button", {
    name: new RegExp(`^${code}(?! options)`),
  });
};

/** A plan from Fall 2025 with CMSC351 in Spring 2027 and a placeholder in Fall 2027. */
const PLAN = aFourYear({
  firstTermId: "202508",
  entries: [
    aFourYearEntry({ id: "entry_cmsc351", term: "202701", code: "CMSC351" }),
    aFourYearWildcardEntry({ id: "entry_cmsc4xx", term: "202708" }),
  ],
});

// The first visit and Search are their own chunks. Loaded here, so the first
// test to draw one doesn't spend its wait on reading the module.
beforeAll(async () => {
  await Promise.all([
    import("~/features/four-year/first-visit"),
    import("~/features/four-year/search-panel"),
  ]);
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  // Radix menus measure; happy-dom has no layout.
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  useFourYear.setState(INITIAL_FOUR_YEAR_STORE);
  connectPublished(null);
  resetFourYearStart();
  window.localStorage.clear();
  resetSyncedPrefsForTests();
  await Dexie.delete(LOCAL_DB_NAME);
  // No course file saved by an earlier test.
  setQueryStorage(createMemoryQueryStorage());
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the first visit", () => {
  it("offers empty semesters and the transcript, from the semester you pick", async () => {
    const user = renderPlan();
    // The file's first render: the page's modules load for the first time,
    // over a second on a busy machine.
    expect(
      await screen.findByRole(
        "heading",
        { level: 1, name: "Start your four-year plan" },
        { timeout: 5_000 },
      ),
    ).toBeVisible();
    for (const name of ["Start your plan", "Import your transcript"])
      expect(screen.getByRole("button", { name })).toBeVisible();
    expect(screen.queryByText("Coming next")).toBeNull();
    const started = screen.getByLabelText("I started at UMD in");
    expect(started).toHaveTextContent("Fall 2026");

    await user.click(started);
    await user.click(await screen.findByRole("option", { name: "Fall 2025" }));
    // Empty semesters, and Search to fill them (sample plans are gone).
    await user.click(screen.getByRole("button", { name: "Start your plan" }));

    expect(await screen.findByText("My plan")).toBeVisible();
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/plan/search"),
    );
    // The semesters are drawn once the term list has had its say.
    for (const term of ["Before UMD", "Fall 2025", "Spring 2029"])
      expect(await screen.findByRole("heading", { name: term })).toBeVisible();
    // A past semester with nothing in it isn't "Done": its name is enough.
    expect(within(column("Fall 2025")).queryByText("Done")).toBeNull();
    // The semester in progress is Now, as every product tags it.
    expect(within(column("Fall 2026")).getByText("Now")).toBeVisible();
    // The fall or spring you're planning next is Next; later ones have no tag.
    expect(within(column("Spring 2027")).getByText("Next")).toBeVisible();
    expect(within(column("Fall 2027")).queryByText("Planned")).toBeNull();
    // Search says the running total beside the semester it adds to.
    expect(screen.getByText("0 of 120 credits")).toBeVisible();
    const [doc] = await saved();
    expect(doc).toMatchObject({ name: "My plan", firstTermId: "202508" });
  });
});

describe("the first visit's ways in", () => {
  it("lands focus in the search box, so what's typed next is a course", async () => {
    const user = renderPlan();
    await user.click(
      await screen.findByRole("button", { name: "Start your plan" }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("searchbox", { name: "Search courses" }),
      ).toHaveFocus(),
    );
  });

  it("on a phone, lands it on the view, without the keyboard", async () => {
    const fine = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      ...fine(query),
      matches: query === COARSE_POINTER,
    })) as unknown as typeof window.matchMedia;
    const user = renderPlan();
    await user.click(
      await screen.findByRole("button", { name: "Start your plan" }),
    );
    await waitFor(() =>
      expect(document.getElementById(PLAN_SIDEBAR_ID)).toHaveFocus(),
    );
    // Found anew each time: the view may still be settling.
    await waitFor(() =>
      expect(
        screen.getByRole("searchbox", { name: "Search courses" }),
      ).toBeVisible(),
    );
  });
});

describe("the first visit's import", () => {
  it("leaves focus in the paste box", async () => {
    const user = renderPlan();
    await user.click(
      await screen.findByRole("button", { name: "Import your transcript" }),
    );
    const box = await screen.findByRole("textbox");
    await waitFor(() => expect(box).toHaveFocus());
    // A few frames later, still there.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(box).toHaveFocus();
  });
});

describe("a link straight to a view, with no plan yet", () => {
  it("opens Import on a new plan instead of the first visit", async () => {
    renderPlan("/plan/import");
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Import your transcript",
      }),
    ).toBeVisible();
    expect(
      screen.queryByRole("heading", {
        level: 1,
        name: "Start your four-year plan",
      }),
    ).toBeNull();
    expect(router.state.location.pathname).toBe("/plan/import");
  });
});

describe("the demo's link", () => {
  it("goes from the address of a view tapped while the demo opens", async () => {
    // The plans are read, then Search's own code comes, when the test says.
    const gate = () => {
      let open = () => {};
      const held = new Promise<void>((resolve) => {
        open = resolve;
      });
      return { held, open };
    };
    const plans = gate();
    const view = gate();
    const { start } = useFourYear.getState();
    const { loader } = SearchRoute.options;
    useFourYear.setState({
      start: async (db) => {
        await plans.held;
        await start(db);
      },
    });
    SearchRoute.options.loader = (() => view.held) as never;
    try {
      renderPlan("/plan?demo=1");
      await screen.findByText("Loading your four-year plans", {
        selector: "[role=status]",
      });
      act(() => {
        void router.navigate({
          to: "/plan/search",
          search: (prev: Record<string, unknown>) => prev,
        } as never);
      });
      plans.open();
      await waitFor(() =>
        expect(useFourYear.getState().history.present.docs).toHaveLength(1),
      );
      view.open();
      expect(
        await screen.findByRole("searchbox", { name: "Search courses" }),
      ).toBeVisible();
      expect(router.state.location.pathname).toBe("/plan/search");
      expect(router.state.location.search).not.toHaveProperty("demo");
    } finally {
      SearchRoute.options.loader = loader as never;
      useFourYear.setState({ start });
    }
  });
});

describe("a saved plan", () => {
  it("shows its blocks with credits and titles from the course index", async () => {
    await seed(PLAN);
    renderPlan();
    const spring = await screen.findByRole("region", { name: /^Spring 2027$/ });
    expect(within(spring).getByText("CMSC351")).toBeVisible();
    expect(await within(spring).findByText("Algorithms")).toBeVisible();
    expect(courseRow("CMSC351")).toHaveAccessibleName(/3 credits$/);
    const fall = column("Fall 2027");
    expect(within(fall).getByText("Any CMSC 400-level")).toBeVisible();
    const credits = await screen.findByTestId("plan-credits");
    await waitFor(() => expect(credits).toHaveTextContent("6 of 120"));
  });

  it("gives a variable-credit course Testudo's range until you pick its credits", async () => {
    await seed(
      aFourYear({
        firstTermId: "202508",
        entries: [
          aFourYearEntry({ id: "entry_358", term: "202701", code: "ANTH358A" }),
        ],
      }),
    );
    const user = renderPlan();
    const spring = await screen.findByRole("region", { name: /^Spring 2027$/ });
    await waitFor(() =>
      expect(courseRow("ANTH358A")).toHaveAccessibleName(/1–3 credits$/),
    );
    within(spring).getByRole("button", { name: "ANTH358A options" }).focus();
    await user.keyboard("{Enter}");
    (await screen.findByRole("menuitem", { name: /^Credits/ })).focus();
    await user.keyboard("{ArrowRight}");
    (await screen.findByRole("menuitemradio", { name: /^2/ })).focus();
    await user.keyboard("{Enter}");
    await waitFor(() =>
      expect(courseRow("ANTH358A")).toHaveAccessibleName(/\D2 credits$/),
    );
  });

  it("adds a course from Search to the semester you picked, with Undo", async () => {
    await seed(PLAN);
    const user = renderPlan();
    await user.click(
      await screen.findByRole("button", { name: "Add a course to Fall 2026" }),
    );
    const box = screen.getByRole("searchbox", { name: "Search courses" });
    await waitFor(() => expect(box).toHaveFocus());
    expect(
      screen.getByRole("button", { name: /^Adding to Fall 2026/ }),
    ).toBeVisible();
    await search(user, box, "cmsc 42");
    await user.click(
      await screen.findByRole("button", { name: "Add CMSC420 to Fall 2026" }),
    );
    expect(within(column("Fall 2026")).getByText("CMSC420")).toBeVisible();
    expect(await screen.findByText("Added CMSC420 to Fall 2026")).toBeVisible();
    expect((await saved())[0]?.entries).toHaveLength(3);

    await user.click(toastButton("Added CMSC420 to Fall 2026", "Undo"));
    expect(within(column("Fall 2026")).queryByText("CMSC420")).toBeNull();
    expect((await saved())[0]?.entries).toHaveLength(2);
  });

  it("scopes Search to a semester with a chip, which removes the scope", async () => {
    await seed(PLAN);
    const user = renderPlan();
    await user.click(
      within(
        await screen.findByRole("region", { name: "Fall 2026" }),
      ).getByRole("button", { name: "Add a course to Fall 2026" }),
    );
    const chip = await screen.findByRole("button", {
      name: "Adding to Fall 2026. Remove",
    });
    expect(router.state.location.pathname).toBe("/plan/search");
    expect(router.state.location.href).toContain("semester=202608");
    await user.click(chip);
    await waitFor(() =>
      expect(router.state.location.href).not.toContain("semester="),
    );
    // Unscoped, Add goes where the menu in its place says.
    expect(
      await screen.findByRole("button", {
        name: /^Adding to .*\. Change the semester$/,
      }),
    ).toBeVisible();
  });

  it("changes where Add puts a course from Search itself", async () => {
    await seed(PLAN);
    const user = renderPlan("/plan/search");
    await user.click(
      await screen.findByRole("button", {
        name: /^Adding to .*\. Change the semester$/,
      }),
    );
    await user.click(
      await screen.findByRole("menuitemradio", { name: "Spring 2027" }),
    );
    await waitFor(() =>
      expect(router.state.location.href).toContain("semester=202701"),
    );
    expect(
      screen.getByRole("button", { name: "Adding to Spring 2027. Remove" }),
    ).toBeVisible();
    // A choice, so Back takes it back.
    await act(() => router.history.back());
    await waitFor(() =>
      expect(router.state.location.href).not.toContain("semester="),
    );
    await act(() => router.history.forward());
    const box = screen.getByRole("searchbox", { name: "Search courses" });
    await search(user, box, "cmsc 42");
    expect(
      await screen.findByRole("button", { name: "Add CMSC420 to Spring 2027" }),
    ).toBeVisible();
  });

  it("adds the top result with Enter, once: then it says Added", async () => {
    await seed(PLAN);
    const user = renderPlan();
    await user.click(
      await screen.findByRole("button", { name: "Add a course to Fall 2026" }),
    );
    const box = screen.getByRole("searchbox", { name: "Search courses" });
    await waitFor(() => expect(box).toHaveFocus());
    await user.type(box, "cmsc 42");
    // The top result's button shows the shortcut.
    const top = await screen.findByRole("button", {
      name: "Add CMSC420 to Fall 2026",
    });
    expect(
      within(screen.getByRole("list", { name: "Courses" }))
        .getAllByRole("button", { name: /^Add / })
        .at(0),
    ).toBe(top);
    // The row is words, whole: no tooltip over the row above (RULES §7).
    expect(
      screen
        .getByRole("button", { name: /^CMSC420/ })
        .closest("[data-tooltip]"),
    ).toBeNull();
    await user.hover(top);
    expect(
      await screen.findByRole("tooltip", {
        name: "Add CMSC420 to Fall 2026 ↵",
      }),
    ).toBeInTheDocument();

    await user.type(box, "{Enter}");
    expect(within(column("Fall 2026")).getByText("CMSC420")).toBeVisible();
    expect(await screen.findByText("Added CMSC420 to Fall 2026")).toBeVisible();
    expect((await saved())[0]?.entries).toHaveLength(3);

    // Already there: a quiet "Added" instead of a second Add.
    expect(
      screen.queryByRole("button", { name: "Add CMSC420 to Fall 2026" }),
    ).toBeNull();
    const row = screen
      .getAllByTestId("plan-search-added")[0]
      ?.closest("li") as HTMLElement;
    expect(within(row).getByText("CMSC420")).toBeVisible();
    expect(row).toHaveTextContent("Added to Fall 2026");

    // Enter again says so and adds nothing.
    await user.type(box, "{Enter}");
    expect(
      await screen.findByText("CMSC420's already in Fall 2026"),
    ).toBeVisible();
    expect(within(column("Fall 2026")).getAllByText("CMSC420")).toHaveLength(1);
    expect((await saved())[0]?.entries).toHaveLength(3);
  });

  it("says what it searched for and what to try when nothing matches", async () => {
    await seed(PLAN);
    const user = renderPlan("/plan/search?semester=202608");
    const box = await screen.findByRole("searchbox", {
      name: "Search courses",
    });
    await search(user, box, "zzzzqq");
    const title = await screen.findByRole("heading", {
      name: 'No courses match "zzzzqq"',
    });
    expect(title.closest("[role=status]")).toHaveTextContent(
      "Try another code, or a word from its title.",
    );
  });

  it("adds a code Testudo doesn't list, which then asks for its course info", async () => {
    await seed(PLAN);
    const user = renderPlan("/plan/search?semester=202608");
    const box = await screen.findByRole("searchbox", {
      name: "Search courses",
    });
    await search(user, box, "hist 299");
    expect(
      await screen.findByText(
        "Not in Testudo's course list. You can give it a title, credits and GenEds.",
      ),
    ).toBeVisible();
    expect(screen.queryByText(/No courses match/)).toBeNull();
    // Said, once typing settles.
    expect(
      await screen.findByText(
        "No courses match. HIST299 isn't in Testudo's course list; you can still add it.",
        {},
        { timeout: 3000 },
      ),
    ).toBeInTheDocument();
    // Enter adds it, as it adds the top result.
    await user.type(box, "{Enter}");
    expect(within(column("Fall 2026")).getByText("HIST299")).toBeVisible();
    expect(await screen.findByText("Added HIST299 to Fall 2026")).toBeVisible();
    expect(
      (await saved())[0]?.entries.some(
        (e) => e.kind === "course" && e.code === "HIST299",
      ),
    ).toBe(true);
    // A code Testudo has gets its own row, not this one.
    await search(user, box, "cmsc351");
    await screen.findByRole("button", { name: "Add CMSC351 to Fall 2026" });
    expect(
      screen.queryByText(
        "Not in Testudo's course list. You can give it a title, credits and GenEds.",
      ),
    ).toBeNull();
  });

  it("says when the semester you're adding to comes before what a course needs", async () => {
    await seed(
      aFourYear({
        firstTermId: "202508",
        entries: [
          aFourYearEntry({ id: "entry_351", term: "202701", code: "CMSC351" }),
          aFourYearEntry({ id: "entry_330", term: "202708", code: "CMSC330" }),
        ],
      }),
    );
    const user = renderPlan("/plan/course/CMSC420?semester=202608");
    expect(
      await screen.findByText(
        "Fall 2026 is before CMSC351 and CMSC330 in your plan.",
      ),
    ).toBeVisible();
    // Add still adds where you asked; the other way is one click.
    expect(
      screen.getByRole("button", { name: "Add to Fall 2026" }),
    ).toBeVisible();
    await user.click(
      screen.getByRole("button", { name: "Add to Spring 2028" }),
    );
    expect(
      await screen.findByText("Added CMSC420 to Spring 2028"),
    ).toBeVisible();
  });

  it("doesn't empty Search's box once what's typed is long", async () => {
    await seed(PLAN);
    const user = renderPlan("/plan/search");
    const box = await screen.findByRole("searchbox", {
      name: "Search courses",
    });
    const words = "algorithms and data structures ".repeat(5);
    await user.click(box);
    await user.paste(words.slice(0, 90));
    await waitFor(() =>
      expect(router.state.location.search).toHaveProperty("q"),
    );
    await user.paste(words.slice(90));
    // Past what the address keeps, the rest is left off.
    await waitFor(() =>
      expect(router.state.location.search).toMatchObject({
        q: words.slice(0, 100),
      }),
    );
    expect(box).toHaveValue(words.slice(0, 100));
  });

  it("says why a full plan takes no more", async () => {
    await seed(
      aFourYear({
        firstTermId: "202508",
        entries: Array.from({ length: 150 }, (_, i) =>
          aFourYearEntry({
            id: `entry_full_${i}`,
            term: "202708",
            code: `CMSC${100 + i}`,
          }),
        ),
      }),
    );
    const user = renderPlan("/plan/search?semester=202608");
    const box = await screen.findByRole("searchbox", {
      name: "Search courses",
    });
    const full =
      "A four-year plan holds up to 150 courses. Remove one to add another.";
    await search(user, box, "cmsc 42");
    await user.click(
      await screen.findByRole(
        "button",
        { name: "Add CMSC420 to Fall 2026" },
        // Alone, this test is the first to load the search engine.
        { timeout: 10_000 },
      ),
    );
    expect(await screen.findByText(full)).toBeVisible();
    // A placeholder's no different, and what was typed stays.
    await search(user, box, "cmsc4xx");
    await user.keyboard("{Enter}");
    expect(box).toHaveValue("cmsc4xx");
    // Nor is Add in a course's details.
    act(() => void toast.dismiss());
    await waitFor(() => expect(screen.queryByText(full)).toBeNull());
    await act(() =>
      router.navigate({
        to: "/plan/course/$code",
        params: { code: "CMSC351" },
        search: { semester: "202608" },
      } as never),
    );
    await user.click(
      await screen.findByRole(
        "button",
        { name: "Add to Fall 2026" },
        { timeout: 10_000 },
      ),
    );
    expect(await screen.findByText(full)).toBeVisible();
    expect((await saved())[0]?.entries).toHaveLength(150);
  });

  it("offers no second copy in the semester a course is already in", async () => {
    await seed(PLAN);
    renderPlan("/plan/course/CMSC351?semester=202701");
    expect(
      await screen.findByRole("heading", { name: "Algorithms" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /Add to Spring 2027/ }),
    ).toBeNull();
    // From another semester a second copy would be a retake: "In your plan"
    // moves it instead, under the note saying what it needs first.
    await act(() =>
      router.navigate({
        to: "/plan/course/$code",
        params: { code: "CMSC351" },
        search: (prev: Record<string, unknown>) => ({
          ...prev,
          semester: "202608",
        }),
      } as never),
    );
    const mine = await screen.findByRole("region", { name: "In your plan" });
    expect(within(mine).getByText(/ first$/)).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /Add to Fall 2026/ }),
    ).toBeNull();
  });

  it("types a grade from a course's panel, and Undo takes it back", async () => {
    await seed(PLAN);
    const user = renderPlan("/plan/course/CMSC351?semester=202701");
    // The grade's control comes with the course's details, once its
    // department's data is in: about 0.4s after the panel's header here,
    // past the default 1s on a busy CI runner (main's runs took up to 1.1s).
    await user.click(
      await screen.findByRole(
        "button",
        { name: "CMSC351's grade in Spring 2027" },
        { timeout: 3000 },
      ),
    );
    await user.click(await screen.findByRole("radio", { name: "B+" }));
    const grades = () => useFourYear.getState().history.present.docs[0]?.grades;
    expect(grades()).toEqual({ entry_cmsc351: "B+" });
    // A planned semester's grade is a what-if: it counts toward the
    // projected GPA, and shows muted on the course's line.
    expect(
      within(courseList("Spring 2027")).getByRole("button", {
        name: "Grade for CMSC351: B+",
      }),
    ).toHaveClass("text-muted");
    act(() => void router.navigate({ to: "/plan" } as never));
    expect(await screen.findByTestId("projected-gpa")).toHaveTextContent(
      "3.30",
    );
    await user.click(toastButton("Changed CMSC351's grade", "Undo"));
    expect(grades()).toEqual({});
  });

  it("right-clicks a course for its menu, grade included", async () => {
    await seed(PLAN);
    const user = renderPlan("/plan");
    const spring = await screen.findByRole("region", { name: "Spring 2027" });
    const row = (await within(spring).findByText("CMSC351")).closest("li");
    if (!row) throw new Error("CMSC351 has no row");
    fireEvent.contextMenu(row);
    const menu = await screen.findByRole("menu", { name: "CMSC351" });
    // The same items as its ⋯ button.
    expect(
      within(menu).getByRole("menuitem", { name: /Move to/ }),
    ).toBeVisible();
    // A semester still to come has no grade to press yet.
    expect(
      within(spring).queryByRole("button", { name: /^(Set a g|G)rade for / }),
    ).toBeNull();
    // The page under a context menu takes no pointer: the keyboard, then.
    within(menu).getByRole("menuitem", { name: "Grade" }).focus();
    await user.keyboard("{Enter}");
    // The row's own picker, not a second list.
    const picker = await screen.findByRole("dialog", {
      name: "Grade for CMSC351",
    });
    within(picker).getByRole("radio", { name: "A-" }).focus();
    await user.keyboard("{Enter}");
    const grades = () => useFourYear.getState().history.present.docs[0]?.grades;
    expect(grades()).toEqual({ entry_cmsc351: "A-" });
    // Focus goes to the grade it set, which wasn't there as it opened.
    const cell = await within(spring).findByRole("button", {
      name: "Grade for CMSC351: A-",
    });
    await waitFor(() => expect(cell).toHaveFocus());
  });

  it("clears a semester's grades from its menu, with Undo", async () => {
    await seed({ ...PLAN, grades: { entry_cmsc351: "B+" } });
    const user = renderPlan("/plan");
    await user.click(
      await screen.findByRole("button", { name: "Spring 2027 options" }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: "Clear grades" }),
    );
    const grades = () => useFourYear.getState().history.present.docs[0]?.grades;
    expect(grades()).toEqual({});
    await user.click(toastButton("Cleared Spring 2027's grades", "Undo"));
    expect(grades()).toEqual({ entry_cmsc351: "B+" });
  });

  it("shows a course in another semester as addable here", async () => {
    await seed(PLAN);
    const user = renderPlan("/plan/search?semester=202608");
    const box = await screen.findByRole("searchbox", {
      name: "Search courses",
    });
    await search(user, box, "cmsc351");
    // CMSC351 is in Spring 2027; adding it to Fall 2026 is a choice, not a duplicate.
    expect(
      await screen.findByRole("button", { name: "Add CMSC351 to Fall 2026" }),
    ).toBeVisible();
    expect(screen.getByText("In Spring 2027")).toBeVisible();
    expect(screen.queryByTestId("plan-search-added")).toBeNull();
  });

  it("adds a placeholder for a pattern, then picks a course for it", async () => {
    await seed(PLAN);
    const user = renderPlan("/plan/search?semester=202801");
    const box = await screen.findByRole("searchbox", {
      name: "Search courses",
    });
    await search(user, box, "cmsc4xx");
    await user.click(
      await screen.findByRole("button", { name: "Add CMSC4XX to Spring 2028" }),
    );
    // The semesters are drawn once the term list has had its say.
    const spring = await screen.findByRole("region", { name: "Spring 2028" });
    await user.click(
      within(spring).getByRole("button", {
        name: /^Any CMSC 400-level.*3 credits/,
      }),
    );
    expect(await screen.findByText(/^Picking for/)).toBeVisible();
    await user.click(
      await screen.findByRole("button", { name: "Use CMSC420 for CMSC4XX" }),
    );
    await waitFor(() =>
      expect(within(spring).getByText("CMSC420")).toBeVisible(),
    );
    expect(within(spring).queryByText("Any CMSC 400-level")).toBeNull();
  });

  it("moves a block with the keyboard through its menu, and ⌘Z takes it back", async () => {
    await seed(PLAN);
    const user = renderPlan();
    (await screen.findByRole("button", { name: "CMSC351 options" })).focus();
    await user.keyboard("{Enter}");
    (await screen.findByRole("menuitem", { name: "Move to…" })).focus();
    await user.keyboard("{ArrowRight}");
    (await screen.findByRole("menuitem", { name: /^Fall 2027/ })).focus();
    await user.keyboard("{Enter}");
    expect(within(column("Fall 2027")).getByText("CMSC351")).toBeVisible();
    expect(within(column("Spring 2027")).queryByText("CMSC351")).toBeNull();
    // Focus goes with it, so the keyboard carries on from there.
    await waitFor(() =>
      expect(
        within(column("Fall 2027")).getByRole("button", {
          name: "CMSC351 options",
        }),
      ).toHaveFocus(),
    );

    await user.keyboard(isApple ? "{Meta>}z{/Meta}" : "{Control>}z{/Control}");
    await waitFor(() =>
      expect(within(column("Spring 2027")).getByText("CMSC351")).toBeVisible(),
    );
  });

  it("removes a block from its menu, with Undo in the toast", async () => {
    await seed(PLAN);
    const user = renderPlan();
    await user.click(
      await screen.findByRole("button", { name: "CMSC351 options" }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: "Remove from Spring 2027" }),
    );
    expect(within(column("Spring 2027")).queryByText("CMSC351")).toBeNull();
    expect(
      await screen.findByText("Removed CMSC351 from Spring 2027"),
    ).toBeVisible();
    // Its semester is empty now: focus is on its "Add a course".
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Add a course to Spring 2027" }),
      ).toHaveFocus(),
    );
  });

  // Touch has no ⋯ on a row: what a tap opens moves and removes instead.
  it("moves a course and removes it from its drill-in, which then closes", async () => {
    await seed(PLAN);
    const user = renderPlan();
    await user.click(
      await within(
        await screen.findByRole("region", { name: "Spring 2027" }),
      ).findByRole("button", { name: /^CMSC351.*credits$/ }),
    );
    const drill = await screen.findByRole("region", { name: "About CMSC351" });
    await user.click(
      await within(drill).findByRole(
        "button",
        { name: "Spring 2027. Move CMSC351" },
        { timeout: 3000 },
      ),
    );
    await user.click(
      await screen.findByRole("menuitemradio", { name: "Fall 2027" }),
    );
    expect(within(column("Fall 2027")).getByText("CMSC351")).toBeVisible();

    await user.click(
      within(drill).getByRole("button", { name: "Remove from plan" }),
    );
    expect(within(column("Fall 2027")).queryByText("CMSC351")).toBeNull();
    await waitFor(() =>
      expect(
        screen.queryByRole("region", { name: "About CMSC351" }),
      ).toBeNull(),
    );
    await user.click(toastButton("Removed CMSC351 from Fall 2027", "Undo"));
    expect(within(column("Fall 2027")).getByText("CMSC351")).toBeVisible();
  });

  it("moves a placeholder and removes it where it's picked for", async () => {
    await seed(PLAN);
    const user = renderPlan();
    await user.click(
      await within(
        await screen.findByRole("region", { name: "Fall 2027" }),
      ).findByRole("button", { name: /^Any CMSC 400-level.*credits$/ }),
    );
    await user.click(
      await screen.findByRole("button", { name: /^Fall 2027\. Move / }),
    );
    await user.click(
      await screen.findByRole("menuitemradio", { name: "Spring 2028" }),
    );
    const spring = column("Spring 2028");
    const row = within(spring).getByText("Any CMSC 400-level").closest("li");
    // The row Search picks for is the selected one, not "Add a course".
    expect(row).toHaveAttribute("data-state", "current");
    expect(document.querySelector("[data-add-course][data-state]")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Remove from plan" }));
    expect(within(spring).queryByText("Any CMSC 400-level")).toBeNull();
    await waitFor(() => expect(screen.queryByText(/^Picking for/)).toBeNull());
  });

  // Touch has no ⋯ on a row (docs/RULES.md §8), so a tap has to open a place
  // with everything its menu holds. This opens the menu and looks for each of
  // its items there: a new one fails until the panel has it too.
  it.each([
    ["ANTH358A", "About ANTH358A", "PlanetTerp"],
    ["GEOL100", "About GEOL100", "Reviews"],
    ["HONR218L", "About HONR218L", "PlanetTerp"],
    ["CMSC4XX", "Find a course to add", "PlanetTerp"],
    ["AP Psychology", "AP Psychology", "PlanetTerp"],
  ])(
    "a tap opens what the row's menu does: %s",
    async (name, panelName, reviews) => {
      if (reviews === "Reviews")
        useAccount.setState({
          flags: { ...FLAGS_OFF, reviews: "on", reviewsPages: true },
        });
      const beside = (id: string, code: string, term: "before" | "202701") =>
        aFourYearEntry({ id: `entry_${id}`, code, term });
      const middle = {
        ANTH358A: aFourYearEntry({ id: "entry_mid", code: "ANTH358A" }),
        GEOL100: aFourYearEntry({ id: "entry_mid", code: "GEOL100" }),
        // Not in Testudo's course list.
        HONR218L: aFourYearEntry({ id: "entry_mid", code: "HONR218L" }),
        CMSC4XX: aFourYearWildcardEntry({ id: "entry_mid" }),
        "AP Psychology": aFourYearCreditEntry({
          id: "entry_mid",
          title: "AP Psychology",
          via: "ap",
        }),
      }[name];
      if (!middle) throw new Error(`No entry for ${name}`);
      const term = middle.kind === "credit" ? "before" : "202701";
      await seed(
        aFourYear({
          firstTermId: "202508",
          entries: [
            beside("first", "CMSC351", term),
            { ...middle, term } as typeof middle,
            beside("last", "CMSC420", term),
          ],
        }),
      );
      const user = renderPlan();
      const trigger = await screen.findByRole("button", {
        name: `${name} options`,
      });
      // Its choices come with the course index.
      await waitFor(() =>
        expect(screen.getByTestId("plan-credits")).toHaveTextContent(/[1-9]/),
      );
      await user.click(trigger);
      const items = within(await screen.findByRole("menu"))
        .getAllByRole("menuitem")
        .map((item) => item.textContent ?? "");
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

      const row = document.querySelector<HTMLElement>(
        "[data-entry-id=entry_mid] button",
      );
      if (!row) throw new Error("No row");
      await user.click(row);
      const panel = await screen.findByRole("region", { name: panelName });
      const button = (label: RegExp) => () =>
        within(panel).getByRole("button", { name: label });
      /** Where the panel has each of the menu's items. */
      const places: [item: RegExp, place: () => HTMLElement][] = [
        [/^(About|Add course info|What it counts as)/, () => panel],
        [/^Pick a course$/, () => within(panel).getByRole("searchbox")],
        [
          /^Reviews on PlanetTerp/,
          () =>
            within(panel).getByRole("link", {
              name: /^(Reviews on )?PlanetTerp/,
            }),
        ],
        [
          /^View reviews$/,
          () => within(panel).getByRole("link", { name: "View reviews" }),
        ],
        [/^Move up$/, button(/^Move .* up$/)],
        [/^Move down$/, button(/^Move .* down$/)],
        [/^Move to…/, button(/^Spring 2027\. Move /)],
        [/^Credits/, button(/, [\d–]+ credits$/)],
        [/^Counts as/, button(/, Counts as DS/)],
        [/^Grade/, button(/'s grade in Spring 2027$/)],
        [/^Remove from/, button(/^Remove from plan$/)],
      ];
      await waitFor(() => button(/^Move .* up$/)(), { timeout: 3000 });
      for (const item of items) {
        const place = places.find(([words]) => words.test(item))?.[1];
        if (!place) throw new Error(`"${item}" is only in the row's menu`);
        // What's below the title draws just after it.
        await waitFor(() => expect(place(), item).toBeVisible());
      }
      expect(items.length).toBeGreaterThanOrEqual(4);
    },
  );

  it("reorders a course and picks its credits and GenEd from its drill-in", async () => {
    await seed(
      aFourYear({
        firstTermId: "202508",
        entries: ["GEOL100", "ANTH358A"].map((code) =>
          aFourYearEntry({ id: `entry_${code}`, term: "202701", code }),
        ),
      }),
    );
    const user = renderPlan("/plan/course/ANTH358A");
    const entries = () =>
      useFourYear.getState().history.present.docs[0]?.entries ?? [];
    const up = await screen.findByRole(
      "button",
      { name: "Move ANTH358A up" },
      { timeout: 3000 },
    );
    const down = screen.getByRole("button", { name: "Move ANTH358A down" });
    expect(down).toHaveAttribute("aria-disabled", "true");
    await user.click(up);
    expect(entries().map((e) => e.id)).toEqual([
      "entry_ANTH358A",
      "entry_GEOL100",
    ]);
    // At the top now: the button it was pressed on still has the focus.
    expect(up).toHaveAttribute("aria-disabled", "true");
    expect(up).toHaveFocus();

    await user.click(
      screen.getByRole("button", { name: "ANTH358A, 1–3 credits" }),
    );
    await user.click(
      await screen.findByRole("menuitemradio", { name: "1 credit" }),
    );
    expect(
      await screen.findByRole("button", { name: "ANTH358A, 1 credit" }),
    ).toBeVisible();
    expect(entries()[0]).toMatchObject({ credits: 1 });

    await user.click(courseRow("GEOL100"));
    await user.click(
      await screen.findByRole(
        "button",
        { name: /^GEOL100, Counts as/ },
        { timeout: 3000 },
      ),
    );
    await user.click(
      await screen.findByRole("menuitemradio", { name: /^DSNL/ }),
    );
    expect(entries()[1]).toMatchObject({ genEdChoices: { "0": "DSNL" } });
  });

  it("gives focus back to the plan's name after a rename", async () => {
    await seed(PLAN);
    const user = renderPlan();
    for (const [keys, name] of [
      ["Next year{Enter}", "Next year"],
      ["Never mind{Escape}", "Next year"],
    ] as const) {
      await user.click(
        await screen.findByRole("button", { name: /^(My plan|Next year)$/ }),
      );
      await user.click(await screen.findByRole("menuitem", { name: "Rename" }));
      const field = await screen.findByRole("textbox", {
        name: "Four-year plan name",
      });
      await waitFor(() => expect(field).toHaveFocus());
      await user.clear(field);
      await user.keyboard(keys);
      expect(screen.getByRole("button", { name })).toHaveFocus();
    }
  });

  it("deletes the plan on a second press, no dialog, and Undo brings it back", async () => {
    await seed(PLAN);
    const user = renderPlan();
    await user.click(await screen.findByRole("button", { name: /^My plan/ }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Delete My plan?" }),
    );
    expect(await screen.findByText("Start your four-year plan")).toBeVisible();
    await user.click(toastButton("Deleted My plan", "Undo"));
    await waitFor(() => expect(courseRow("CMSC351")).toBeVisible());
  });

  it("lists the GenEds still needed, and a row searches for its courses", async () => {
    await seed(PLAN);
    const user = renderPlan();
    const needed = await screen.findByRole("list", {
      name: "GenEds you still need",
    });
    // The whole row is the way in, what it lacks in words.
    await user.click(
      within(needed).getByRole("button", {
        name: /^Academic Writing FSAW ?, 1 needed\. Find a course$/,
      }),
    );
    // Search opens with that GenEd's chip on, listing only what counts for it.
    expect(
      await screen.findByRole("button", { name: "Gen-eds: FSAW" }),
    ).toBeVisible();
    const courses = await screen.findByRole("list", { name: "Courses" });
    const rows = within(courses).getAllByRole("listitem");
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row).toHaveTextContent("FSAW");
    // One GenEd alone offers its placeholder, as typing "FSAW" does.
    expect(
      screen.getByRole("button", { name: /^Add Any FSAW course to / }),
    ).toBeVisible();
  });

  it("opens Overview at its problems from the bar's count", async () => {
    await seed(
      aFourYear({
        firstTermId: "202508",
        entries: [
          aFourYearEntry({
            id: "entry_cmsc999",
            term: "202701",
            code: "CMSC999",
          }),
        ],
      }),
    );
    const user = renderPlan("/plan/search");
    await user.click(await screen.findByRole("button", { name: "1 problem" }));
    const problems = await screen.findByRole("region", { name: "Problems" });
    expect(router.state.location.pathname).toBe("/plan");
    await waitFor(() => expect(problems).toHaveFocus());
    expect(
      within(problems).getByRole("button", {
        name: "CMSC999 isn't in Testudo",
      }),
    ).toBeVisible();
    // Which problem it is, as the block's description; the semester's own
    // text is only its courses'.
    const block = within(column("Spring 2027")).getByRole("button", {
      name: /^CMSC999(?! options)/,
    });
    expect(block).toHaveAccessibleDescription(
      "Problem: CMSC999 isn't in Testudo",
    );
    expect(within(column("Spring 2027")).getAllByText(/CMSC999/)).toHaveLength(
      1,
    );
  });

  it("doesn't call a full semester light while its courses are on their way", async () => {
    await seed(
      aFourYear({
        firstTermId: "202508",
        entries: [
          // 6 credits of its own, and 8 the catalog has to say.
          aFourYearWildcardEntry({
            id: "entry_pick_1",
            term: "202701",
            credits: 3,
          }),
          aFourYearWildcardEntry({
            id: "entry_pick_2",
            term: "202701",
            credits: 3,
          }),
          aFourYearEntry({
            id: "entry_math140",
            term: "202701",
            code: "MATH140",
          }),
          aFourYearEntry({
            id: "entry_math141",
            term: "202701",
            code: "MATH141",
          }),
        ],
      }),
    );
    let arrive = () => {};
    const held = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    renderPlan("/plan", undefined, {
      get: async (key) => {
        if (/^courses\/.*MATH/.test(key)) await held;
        return mockDataSource.get(key);
      },
    });
    expect(
      await screen.findByRole("status", { name: "Checking your plan" }),
    ).toBeVisible();
    expect(screen.queryByText(/^Spring 2027 has/)).toBeNull();
    act(() => arrive());
    await waitFor(() =>
      expect(
        screen.queryByRole("status", { name: "Checking your plan" }),
      ).toBeNull(),
    );
    expect(screen.queryByText(/^Spring 2027 has/)).toBeNull();
  });

  /** MATH's file waits for `arrive`; with `down`, it fails instead. */
  function holdMath(down = false) {
    const math = { down, arrive: () => {} };
    const held = new Promise<void>((resolve) => {
      math.arrive = resolve;
    });
    const bucket: Bucket = {
      get: async (key) => {
        if (/^courses\/.*MATH/.test(key)) {
          if (math.down) throw new TypeError("Failed to fetch");
          if (!down) await held;
        }
        return mockDataSource.get(key);
      },
    };
    return { math, bucket };
  }

  /** A course that's not in Testudo (a problem in any case), and MATH140. */
  const WITH_MATH = aFourYear({
    firstTermId: "202508",
    entries: [
      aFourYearEntry({ id: "entry_cmsc999", term: "202701", code: "CMSC999" }),
      aFourYearEntry({ id: "entry_math140", term: "202701", code: "MATH140" }),
    ],
  });

  it("counts the problems in the bar and Overview together, once the courses are in", async () => {
    await seed(WITH_MATH);
    const { math, bucket } = holdMath();
    renderPlan("/plan", undefined, bucket);
    expect(
      await screen.findByRole("status", { name: "Checking your plan" }),
    ).toBeVisible();
    // CMSC is in, so there's a count to say too soon.
    await waitFor(() => expect(courseRow("CMSC999")).toBeVisible());
    expect(screen.queryByRole("region", { name: "Problems" })).toBeNull();
    expect(screen.getByTestId("problems-checking")).toBeInTheDocument();
    act(() => math.arrive());
    const problems = await screen.findByRole("region", { name: "Problems" });
    expect(problems).toHaveTextContent(/^Problems1 · 1 note/);
    expect(problems).toHaveTextContent("CMSC999 isn't in Testudo");
    expect(
      screen.getByRole("button", { name: "1 problem · 1 note" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("status", { name: "Checking your plan" }),
    ).toBeNull();
    expect(screen.queryByTestId("problems-checking")).toBeNull();
  });

  it("says some courses didn't load, not a short list or total, till Try again brings them", async () => {
    await seed(
      aFourYear({
        firstTermId: "202508",
        entries: [
          aFourYearEntry({
            id: "entry_math140",
            term: "202701",
            code: "MATH140",
          }),
        ],
      }),
    );
    const { math, bucket } = holdMath(true);
    // Its retries don't wait.
    const user = renderPlan("/plan", createTestQueryClient(), bucket);
    const panel = await screen.findByText(
      /so we can't total your credits or check the whole plan/,
      undefined,
      { timeout: 3_000 },
    );
    expect(panel).toBeVisible();
    expect(screen.queryByText(/No problems|^None\./)).toBeNull();
    expect(
      screen.getByRole("button", { name: "Problems not checked" }),
    ).toBeVisible();
    const summary = screen.getByRole("region", { name: "Plan summary" });
    expect(summary).toHaveTextContent(/so we can't total your credits/);
    expect(summary).not.toHaveTextContent(/120/);

    math.down = false;
    await user.click(
      within(summary).getByRole("button", { name: /^Try again/ }),
    );
    await waitFor(() => expect(screen.queryByText(/didn't load/)).toBeNull());
    expect(
      screen.getByRole("region", { name: "Plan summary" }),
    ).toHaveTextContent(/4.*120/);
    expect(
      screen.queryByRole("button", { name: "Problems not checked" }),
    ).toBeNull();
  });

  it("checks each plan before it says anything of it", async () => {
    await seed(
      aFourYear({
        id: "four_year_first",
        name: "First plan",
        firstTermId: "202508",
        entries: [
          aFourYearEntry({
            id: "entry_cmsc351",
            term: "202701",
            code: "CMSC351",
          }),
        ],
      }),
    );
    await seed({ ...WITH_MATH, id: "four_year_second", name: "Second plan" });
    const { math, bucket } = holdMath();
    renderPlan("/plan", undefined, bucket);
    // In its semester: the problem listed beside it opens with its code too.
    await waitFor(() =>
      expect(
        within(courseList("Spring 2027")).getByRole("button", {
          name: /^CMSC351(?! options)/,
        }),
      ).toBeVisible(),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("status", { name: "Checking your plan" }),
      ).toBeNull(),
    );
    act(() => useFourYear.getState().setActive("four_year_second"));
    expect(
      await screen.findByRole("status", { name: "Checking your plan" }),
    ).toBeVisible();
    act(() => math.arrive());
    expect(
      await screen.findByRole("button", { name: "CMSC999 isn't in Testudo" }),
    ).toBeVisible();
  });
});

describe("the semesters, grouped by year", () => {
  /**
   * Fall 2025 and Spring 2026 are done on 2026-09-26, Spring 2027 planned.
   * Invented grades: an A and a B done, and a what-if A planned.
   */
  const GRADED = aFourYear({
    firstTermId: "202508",
    entries: [
      aFourYearEntry({ id: "entry_351", term: "202508", code: "CMSC351" }),
      aFourYearEntry({ id: "entry_420", term: "202601", code: "CMSC420" }),
      aFourYearEntry({ id: "entry_330", term: "202701", code: "CMSC330" }),
    ],
    grades: { entry_351: "A", entry_420: "B", entry_330: "A" },
  });

  it("sums up the plan at the head of Overview, with the projected GPA beside its key", async () => {
    await seed(GRADED);
    renderPlan();
    const summary = await screen.findByRole("region", { name: "Plan summary" });
    const gpa = await within(summary).findByTestId("plan-gpa");
    await waitFor(() => expect(gpa).toHaveTextContent("3.50"));
    expect(gpa).toHaveAttribute("data-private", "");
    expect(summary).toHaveTextContent(/of 120 credits/);
    const projected = screen.getByTestId("projected-gpa");
    expect(projected).toHaveTextContent("3.67");
    expect(projected).toHaveAttribute("data-private", "");
  });

  it("folds the GenEds the plan meets to one line, open on a press", async () => {
    // No category needs more than two courses, and a course's own details
    // hold up to eight GenEds: two courses for each half of them.
    const codes = GEN_ED_REQUIREMENTS.flatMap((r) => r.codes);
    const halves = [codes.slice(0, 7), codes.slice(7)];
    await seed(
      aFourYear({
        firstTermId: "202508",
        entries: ["HIST296", "HIST297", "HIST298", "HIST299"].map((code, i) =>
          aFourYearEntry({
            id: `entry_29${i}`,
            term: "202701",
            code,
            details: {
              title: "A bit of everything",
              genEds: halves[i % 2] ?? [],
            },
          }),
        ),
      }),
    );
    const user = renderPlan();
    const line = await screen.findByRole("button", { name: "All 11 planned" });
    expect(
      screen.queryByRole("list", { name: "GenEds you still need" }),
    ).toBeNull();
    expect(line).toHaveAttribute("aria-expanded", "false");
    await user.click(line);
    expect(
      within(
        screen.getByRole("list", { name: "GenEds your plan meets" }),
      ).getAllByRole("listitem"),
    ).toHaveLength(11);
  });

  it("says nothing of a GPA in a plan with no grades", async () => {
    await seed(PLAN);
    renderPlan();
    const credits = await screen.findByTestId("plan-credits");
    await waitFor(() => expect(credits).toHaveTextContent("6 of 120"));
    expect(screen.queryByTestId("plan-gpa")).toBeNull();
    expect(screen.queryByTestId("projected-gpa")).toBeNull();
  });

  it("gives each graded semester its own GPA beside its credits, and its grades on their lines", async () => {
    await seed(GRADED);
    renderPlan();
    const summary = await screen.findByRole("region", { name: "Plan summary" });
    await waitFor(() =>
      expect(within(summary).getByTestId("plan-gpa")).toHaveTextContent("3.50"),
    );
    /** The semester GPA its header gives, or null for none. */
    const termGpa = (term: string) => {
      const gpa = within(column(term)).queryByTestId("term-gpa");
      if (gpa) expect(gpa).toHaveAttribute("data-private", "");
      return gpa?.textContent ?? null;
    };
    await waitFor(() => expect(termGpa("Fall 2025")).toBe("4.00"));
    expect(column("Fall 2025")).toHaveTextContent(/3 credits(cr)? · 4\.00 GPA/);
    expect(termGpa("Spring 2026")).toBe("3.00");
    // A planned semester's what-if grade gives it one, muted as that grade is.
    expect(termGpa("Spring 2027")).toBe("4.00");
    const ink = (term: string) =>
      within(column(term))
        .getByTestId("term-gpa")
        .classList.contains("text-fg");
    expect(ink("Fall 2025")).toBe(true);
    expect(ink("Spring 2027")).toBe(false);
    // A semester with no grades has none.
    expect(termGpa("Fall 2026")).toBeNull();
    const cell = (term: string, name: string) =>
      within(courseList(term)).getByRole("button", { name });
    expect(cell("Fall 2025", "Grade for CMSC351: A")).toHaveAttribute(
      "data-private",
      "",
    );
    // A what-if grade is on its line too, muted.
    expect(cell("Fall 2025", "Grade for CMSC351: A")).not.toHaveClass(
      "text-muted",
    );
    expect(cell("Spring 2027", "Grade for CMSC330: A")).toHaveClass(
      "text-muted",
    );
  });

  it("asks for a grade where there can be one, and sets it from the row", async () => {
    await seed({ ...GRADED, grades: {} });
    const user = renderPlan();
    const done = await screen.findByRole("button", {
      name: "Set a grade for CMSC351",
    });
    expect(done).toHaveTextContent("—");
    // A semester still to come has no column of dashes.
    expect(
      screen.queryByRole("button", { name: "Set a grade for CMSC330" }),
    ).toBeNull();
    await user.click(done);
    await user.click(await screen.findByRole("radio", { name: "B+" }));
    // At the press: the cell, its semester's GPA and the plan's.
    const cell = screen.getByRole("button", { name: "Grade for CMSC351: B+" });
    expect(
      within(column("Fall 2025")).getByTestId("term-gpa"),
    ).toHaveTextContent("3.30");
    await waitFor(() => expect(cell).toHaveFocus());
    await user.click(toastButton("Changed CMSC351's grade", "Undo"));
    expect(
      screen.getByRole("button", { name: "Set a grade for CMSC351" }),
    ).toBeVisible();
    expect(screen.queryByTestId("term-gpa")).toBeNull();
  });

  it("keeps focus in a picker reopened right after a pick", async () => {
    await seed({ ...GRADED, grades: {} });
    const user = renderPlan();
    await user.click(
      await screen.findByRole("button", { name: "Set a grade for CMSC351" }),
    );
    const picked = await screen.findByRole("radio", { name: "B+" });
    // At once, as a quick second press is: the pick still owes its row the
    // focus for a few frames.
    fireEvent.click(picked);
    fireEvent.click(
      screen.getByRole("button", { name: "Grade for CMSC351: B+" }),
    );
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: "B+" })).toHaveFocus(),
    );
    for (let frame = 0; frame < 10; frame++) {
      await act(() => new Promise((done) => requestAnimationFrame(done)));
      expect(screen.getByRole("radio", { name: "B+" })).toHaveFocus();
    }
  });

  it("puts each year in a group of its own", async () => {
    await seed(PLAN);
    renderPlan();
    const year = await screen.findByRole("region", {
      name: "Year 2, 2026–27",
    });
    expect(
      within(year)
        .getAllByRole("region")
        .map((r) => r.getAttribute("data-term")),
    ).toEqual(["202608", "202701"]);
  });

  it("shows a winter or summer only with a course, and adds one from its button beside the year (the owner, Dec 9)", async () => {
    await seed(PLAN);
    const user = renderPlan();
    const year = await screen.findByRole("region", {
      name: "Year 2, 2026–27",
    });
    expect(within(year).queryByRole("region", { name: /^Winter/ })).toBeNull();
    // Small real buttons beside the year's name, one per term it can add.
    expect(
      within(year).getByRole("button", { name: "Add Summer 2027" }),
    ).toHaveTextContent("Summer");
    await user.click(
      within(year).getByRole("button", { name: "Add Winter 2027" }),
    );
    // Search adds to it, and the card stands in its place meanwhile.
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/plan/search"),
    );
    expect(String(router.state.location.search.semester)).toBe("202612");
    expect(
      within(year)
        .getAllByRole("region")
        .map((r) => r.getAttribute("data-term")),
    ).toEqual(["202608", "202612", "202701"]);
  });

  it("shows Before UMD first, as a group like a year's, with its credit and an Add", async () => {
    await seed(
      aFourYear({
        firstTermId: "202508",
        entries: [
          aFourYearCreditEntry({
            id: "entry_ap",
            title: "AP CHEMISTRY",
            credits: 4,
          }),
        ],
      }),
    );
    const user = renderPlan();
    const before = await screen.findByRole("region", { name: "Before UMD" });
    const year = screen.getByRole("region", { name: "Year 1, 2025–26" });
    expect(
      before.compareDocumentPosition(year) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(within(before).getByText("AP Chemistry")).toBeVisible();
    expect(within(before).getByText("4 credits")).toBeVisible();
    await user.click(
      within(before).getByRole("button", {
        name: "Add credit from before UMD",
      }),
    );
    await waitFor(() =>
      expect(String(router.state.location.search.semester)).toBe("before"),
    );
  });

  it("marks the semester Search adds to", async () => {
    await seed(PLAN);
    renderPlan("/plan/search?semester=before");
    const before = await screen.findByRole("region", { name: "Before UMD" });
    expect(
      within(before).getByRole("button", {
        name: "Add credit from before UMD",
      }),
    ).toHaveAttribute("data-state", "current");
  });
});

describe("View schedule", () => {
  const NEXT = aFourYear({
    firstTermId: "202508",
    entries: [
      aFourYearEntry({ id: "entry_cmsc351", term: "202701", code: "CMSC351" }),
      aFourYearEntry({ id: "entry_math141", term: "202701", code: "MATH141" }),
    ],
  });

  it("sits on each semester Testudo lists, and hands it to the scheduler", async () => {
    await seed(NEXT);
    renderPlan();
    const spring = await screen.findByRole("region", { name: /^Spring 2027$/ });
    const link = await within(spring).findByRole("link", {
      name: /^View schedule for /,
    });
    expect(link).toHaveAttribute(
      "href",
      "/schedule/courses?term=202701&from=plan",
    );
    // The mock's term list has Spring 2027 alone: the others have no link.
    await waitFor(() =>
      expect(
        within(column("Fall 2026")).queryByRole("link", {
          name: /^View schedule for /,
        }),
      ).toBeNull(),
    );
    expect(
      within(column("Fall 2027")).queryByRole("link", {
        name: /^View schedule for /,
      }),
    ).toBeNull();
  });

  it("counts what the term's plan has placed, and follows it as the scheduler changes it", async () => {
    await seed(NEXT);
    const db = new TerpsicleDb();
    await db.plans.put(
      aPlan({
        id: "plan_linked_a",
        termId: "202701",
        courses: [aPlanCourse({ courseCode: "CMSC351" })],
      }),
    );
    const user = renderPlan();
    await user.click(
      await screen.findByRole("button", { name: "Spring 2027 options" }),
    );
    const menu = await screen.findByRole("menu");
    expect(
      await within(menu).findByTestId("linked-plan-count"),
    ).toHaveTextContent("1 of 2 have sections in Schedule A");
    // The scheduler, in another tab, places MATH141.
    await db.plans.update("plan_linked_a", {
      courses: [
        aPlanCourse({ courseCode: "CMSC351" }),
        aPlanCourse({ courseCode: "MATH141" }),
      ],
    });
    // Once every course has a section, the count goes: nothing's short.
    await waitFor(() =>
      expect(within(menu).queryByTestId("linked-plan-count")).toBeNull(),
    );
    db.close();
  });

  it("counts the main schedule's, once the term has drafts", async () => {
    await seed(NEXT);
    const db = new TerpsicleDb();
    await db.plans.bulkPut([
      aPlan({
        id: "plan_main_aa",
        termId: "202701",
        courses: [aPlanCourse({ courseCode: "CMSC351" })],
      }),
      aPlan({
        id: "plan_main_bb",
        name: "Schedule B",
        order: 1,
        termId: "202701",
        courses: [],
      }),
    ]);
    await db.settings.put({
      key: "mainPlans",
      value: { "202701": "plan_main_bb" },
    });
    renderPlan();
    const spring = await screen.findByRole("region", { name: /^Spring 2027$/ });
    // Short of sections, the header's link says so too.
    await waitFor(() =>
      expect(
        within(spring).getByRole("link", { name: /^View schedule for / }),
      ).toHaveAccessibleDescription("0 of 2 have sections in Schedule B"),
    );
    db.close();
  });

  it("says what the schedule has that the semester doesn't, and adds it in one step Undo takes back", async () => {
    await seed(NEXT);
    const db = new TerpsicleDb();
    await db.plans.put(
      aPlan({
        id: "plan_linked_a",
        termId: "202701",
        courses: [
          aPlanCourse({ courseCode: "CMSC351" }),
          aPlanCourse({ courseCode: "CMSC330" }),
          aPlanCourse({ courseCode: "MATH240" }),
          aSavedCourse("STAT400"),
        ],
      }),
    );
    const user = renderPlan();
    const spring = await screen.findByRole("region", { name: /^Spring 2027$/ });
    // There as the semesters are first drawn, so nothing moves for it.
    expect(within(spring).getByTestId("schedule-line")).toHaveTextContent(
      "From Schedule A: CMSC330 and MATH240 aren't here. Add them",
    );
    expect(screen.getAllByTestId("schedule-line")).toHaveLength(1);

    await user.click(within(spring).getByRole("button", { name: "Add them" }));
    expect(within(spring).queryByTestId("schedule-line")).toBeNull();
    expect(
      within(spring).getByRole("button", {
        name: "Add a course to Spring 2027",
      }),
    ).toHaveFocus();
    const inSpring = async () =>
      (await saved())[0]?.entries.map((e) => e.kind === "course" && e.code);
    expect(await inSpring()).toEqual([
      "CMSC351",
      "MATH141",
      "CMSC330",
      "MATH240",
    ]);

    await user.click(
      toastButton("Added CMSC330 and MATH240 from Schedule A", "Undo"),
    );
    expect(await inSpring()).toEqual(["CMSC351", "MATH141"]);
    expect(within(spring).getByTestId("schedule-line")).toBeVisible();

    // The scheduler, in another tab, drops one of them.
    await db.plans.update("plan_linked_a", {
      courses: [aPlanCourse({ courseCode: "MATH240" })],
    });
    await waitFor(() =>
      expect(within(spring).getByTestId("schedule-line")).toHaveTextContent(
        "From Schedule A: MATH240 isn't here. Add it",
      ),
    );
    db.close();
  });

  it("adds none of a schedule's courses when the plan can't hold them all", async () => {
    await seed(
      aFourYear({
        firstTermId: "202608",
        entries: Array.from({ length: 149 }, (_, i) =>
          aFourYearEntry({
            id: `entry_full_${i}`,
            term: "202708",
            code: `CMSC${100 + i}`,
          }),
        ),
      }),
    );
    const db = new TerpsicleDb();
    await db.plans.put(
      aPlan({
        id: "plan_linked_a",
        termId: "202701",
        courses: [
          aPlanCourse({ courseCode: "CMSC330" }),
          aPlanCourse({ courseCode: "MATH240" }),
        ],
      }),
    );
    const user = renderPlan();
    const spring = await screen.findByRole(
      "region",
      { name: /^Spring 2027$/ },
      { timeout: 10_000 },
    );
    await user.click(within(spring).getByRole("button", { name: "Add them" }));
    expect(
      await screen.findByText(
        "A four-year plan holds up to 150 courses. Remove one to add another.",
      ),
    ).toBeVisible();
    expect((await saved())[0]?.entries).toHaveLength(149);
    expect(within(spring).getByTestId("schedule-line")).toBeVisible();
    db.close();
  });

  it("draws its semesters at once on a return, so they're where they were scrolled to", async () => {
    await seed(NEXT);
    // The app's one cache, as a page kept through a trip to another product.
    const client = createTestQueryClient();
    renderPlan("/plan", client);
    await screen.findByRole("region", { name: /^Spring 2027$/ });
    cleanup();
    // Every frame of the second visit, from its first with anything in it.
    const drawn: boolean[] = [];
    const watch = new MutationObserver(() => {
      if (document.querySelector("[data-slot='semesters-skeleton']"))
        drawn.push(false);
      else if (document.querySelector("[data-term]")) drawn.push(true);
    });
    watch.observe(document.body, { childList: true, subtree: true });
    renderPlan("/plan", client);
    await screen.findByRole("region", { name: /^Spring 2027$/ });
    watch.disconnect();
    expect(drawn).not.toContain(false);
    expect(drawn).toContain(true);
  });

  it("has no link while Testudo doesn't list the term", async () => {
    await seed(NEXT);
    // The term list the page reads, the one Schedule reads: Fall 2026 is
    // the newest term on it.
    const client = createTestQueryClient();
    client.setQueryData(
      termsQuery(createBucketDataSource(mockDataSource)).queryKey,
      aTermsFile({
        terms: [
          aTerm({
            id: "202608",
            name: "Fall 2026",
            season: "fall",
            year: 2026,
          }),
        ],
      }),
    );
    renderPlan("/plan", client);
    const spring = await screen.findByRole("region", { name: /^Spring 2027$/ });
    expect(
      within(spring).queryByRole("link", { name: /^View schedule/ }),
    ).toBeNull();
    // Fall 2026 is listed: it has the way in.
    expect(
      within(column("Fall 2026")).getByRole("link", {
        name: /^View schedule for /,
      }),
    ).toHaveAttribute("href", "/schedule/courses?term=202608&from=plan");
  });
});

describe("links to the other products", () => {
  afterEach(() => useAccount.setState({ flags: FLAGS_OFF }));

  it("View todos sits on the semester in progress, while Todo is on", async () => {
    useAccount.setState({ flags: { ...FLAGS_OFF, todo: true } });
    await seed(PLAN);
    renderPlan();
    const fall = await screen.findByRole("region", { name: /^Fall 2026$/ });
    expect(
      within(fall).getByRole("link", { name: /^View todos for / }),
    ).toHaveAttribute("href", "/todo");
    expect(
      within(column("Spring 2027")).queryByRole("link", {
        name: /^View todos/,
      }),
    ).toBeNull();
    await userEvent
      .setup()
      .click(within(fall).getByRole("link", { name: /^View todos for / }));
    expect(track).toHaveBeenCalledWith("cross_link_clicked", {
      from: "plan",
      to: "todo",
    });
  });

  it("has no View todos while Todo is off", async () => {
    await seed(PLAN);
    renderPlan();
    const fall = await screen.findByRole("region", { name: /^Fall 2026$/ });
    expect(
      within(fall).queryByRole("link", { name: /^View todos/ }),
    ).toBeNull();
  });

  it("a course block's menu has Reviews on PlanetTerp while our Reviews pages are off", async () => {
    useAccount.setState({ flags: { ...FLAGS_OFF, reviews: "on" } });
    await seed(PLAN);
    const user = renderPlan();
    await user.click(
      await screen.findByRole("button", { name: "CMSC351 options" }),
    );
    const item = await screen.findByRole("menuitem", {
      name: /Reviews on PlanetTerp/,
    });
    expect(item).toHaveAttribute(
      "href",
      "https://planetterp.com/course/CMSC351",
    );
    expect(item).toHaveAttribute("target", "_blank");
    expect(screen.queryByRole("menuitem", { name: "View reviews" })).toBeNull();
  });

  it("a course block's menu has View reviews, while our Reviews is on", async () => {
    useAccount.setState({
      flags: { ...FLAGS_OFF, reviews: "on", reviewsPages: true },
    });
    await seed(PLAN);
    const user = renderPlan();
    await user.click(
      await screen.findByRole("button", { name: "CMSC351 options" }),
    );
    expect(
      await screen.findByRole("menuitem", { name: "View reviews" }),
    ).toHaveAttribute("href", "/reviews/cmsc351");
    await user.click(screen.getByRole("menuitem", { name: "View reviews" }));
    expect(track).toHaveBeenCalledWith("cross_link_clicked", {
      from: "plan",
      to: "reviews",
    });
  });

  it("a placeholder's menu has no View reviews", async () => {
    useAccount.setState({ flags: { ...FLAGS_OFF, reviews: "on" } });
    await seed(PLAN);
    const user = renderPlan();
    await user.click(
      await screen.findByRole("button", { name: "CMSC4XX options" }),
    );
    await screen.findByRole("menuitem", { name: "Pick a course" });
    expect(screen.queryByRole("menuitem", { name: "View reviews" })).toBeNull();
  });
});

describe("reordering", () => {
  it("moves a block up within its semester from the menu", async () => {
    await seed(
      aFourYear({
        firstTermId: "202508",
        entries: [
          aFourYearEntry({
            id: "entry_cmsc351",
            term: "202701",
            code: "CMSC351",
          }),
          aFourYearEntry({
            id: "entry_cmsc420",
            term: "202701",
            code: "CMSC420",
          }),
        ],
      }),
    );
    const user = renderPlan();
    await user.click(
      await screen.findByRole("button", { name: "CMSC420 options" }),
    );
    expect(screen.queryByRole("menuitem", { name: "Move down" })).toBeNull();
    await user.click(await screen.findByRole("menuitem", { name: "Move up" }));
    const codes = within(courseList("Spring 2027"))
      .getAllByRole("button", { name: /options$/ })
      .map((b) => b.getAttribute("aria-label"));
    expect(codes).toEqual(["CMSC420 options", "CMSC351 options"]);
  });
});

describe("dragging", () => {
  /** What a browser's drag carries: one object from lift to drop. */
  function aDrag() {
    const data = new Map<string, string>();
    return {
      setData: (type: string, value: string) => void data.set(type, value),
      getData: (type: string) => data.get(type) ?? "",
      setDragImage: () => {},
      get types() {
        return [...data.keys()];
      },
      effectAllowed: "none",
      dropEffect: "none",
    };
  }
  async function lift(id: string) {
    const row = document.querySelector(`[data-entry-id=${id}]`);
    if (!row) throw new Error(`No row ${id}`);
    const dataTransfer = aDrag();
    fireEvent.dragStart(row, { dataTransfer });
    // The row says it's dragged once the browser has its picture.
    await act(() => new Promise((resolve) => setTimeout(resolve)));
    return { row, dataTransfer };
  }

  it("draws a line where the course would land, and drops it there", async () => {
    await seed(PLAN);
    renderPlan();
    await screen.findByRole("region", { name: "Spring 2027" });
    const { dataTransfer } = await lift("entry_cmsc351");
    expect(screen.queryByTestId("drop-line")).toBeNull();
    const fall = column("Fall 2027");
    // False: the semester takes it, so the browser lets it drop.
    expect(fireEvent.dragOver(fall, { dataTransfer })).toBe(false);
    expect(within(fall).getByTestId("drop-line")).toBeInTheDocument();
    fireEvent.dragLeave(fall, { dataTransfer, relatedTarget: document.body });
    expect(screen.queryByTestId("drop-line")).toBeNull();

    fireEvent.dragOver(fall, { dataTransfer });
    fireEvent.drop(fall, { dataTransfer });
    expect(screen.queryByTestId("drop-line")).toBeNull();
    expect(within(courseList("Fall 2027")).getByText("CMSC351")).toBeVisible();
    expect(within(courseList("Spring 2027")).queryByText("CMSC351")).toBeNull();
  });

  it("won't take credit from before UMD into a semester, and says why there", async () => {
    await seed(
      aFourYear({
        firstTermId: "202508",
        entries: [
          aFourYearCreditEntry({ id: "entry_ap", title: "AP Psychology" }),
        ],
      }),
    );
    renderPlan();
    await screen.findByRole("region", { name: "Spring 2027" });
    const { row, dataTransfer } = await lift("entry_ap");
    const spring = column("Spring 2027");
    // True: nothing accepted it, so the browser shows its "no drop" cursor.
    expect(fireEvent.dragOver(spring, { dataTransfer })).toBe(true);
    expect(
      within(spring).getByText("This credit stays in Before UMD"),
    ).toBeVisible();
    expect(screen.queryByTestId("drop-line")).toBeNull();
    fireEvent.dragEnd(row, { dataTransfer });
    expect(screen.queryByText("This credit stays in Before UMD")).toBeNull();
    expect(
      within(courseList("Before UMD")).getByText("AP Psychology"),
    ).toBeVisible();
  });
});

describe("the URL", () => {
  it("keeps the search in it, and Back from a course lands on the same results", async () => {
    await seed(PLAN);
    const user = renderPlan("/plan/search");
    const box = await screen.findByRole("searchbox", {
      name: "Search courses",
    });
    await user.type(box, "cmsc42");
    await waitFor(() =>
      expect(router.state.location.search).toMatchObject({ q: "cmsc42" }),
    );
    await user.click(
      await screen.findByRole("button", {
        name: /^CMSC420 Advanced Data Structures/,
      }),
    );
    // The course's head, as Schedule's course details: its title.
    expect(
      await screen.findByRole("heading", { name: "Advanced Data Structures" }),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Back to Search" }));
    await waitFor(() =>
      expect(router.state.location.search).toMatchObject({ q: "cmsc42" }),
    );
    expect(router.state.location.search).not.toHaveProperty("course");
    expect(
      await screen.findByRole("searchbox", { name: "Search courses" }),
    ).toHaveValue("cmsc42");
    // The in-app Back went back: Forward reopens the course.
    router.history.forward();
    expect(
      await screen.findByRole("heading", { name: "Advanced Data Structures" }),
    ).toBeVisible();
  });

  it("one course for another takes its place: Back goes to the view, not through each course (the owner, Dec 9)", async () => {
    await seed(PLAN);
    const user = renderPlan("/plan/search?q=cmsc42");
    await user.click(
      await screen.findByRole("button", {
        name: /^CMSC420 Advanced Data Structures/,
      }),
    );
    expect(
      await screen.findByRole("heading", { name: "Advanced Data Structures" }),
    ).toBeVisible();
    const spring = await screen.findByRole("region", { name: "Spring 2027" });
    await user.click(
      within(spring).getAllByRole("button", {
        name: /^CMSC351/,
      })[0] as HTMLElement,
    );
    expect(
      await screen.findByRole("heading", { name: "Algorithms" }),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Back to Search" }));
    expect(
      await screen.findByRole("searchbox", { name: "Search courses" }),
    ).toHaveValue("cmsc42");
    expect(router.state.location.search).not.toHaveProperty("course");
  });

  it("opens the view a link names, with its search", async () => {
    await seed(PLAN);
    renderPlan("/plan/search?q=cmsc42");
    expect(
      await screen.findByRole("searchbox", { name: "Search courses" }),
    ).toHaveValue("cmsc42");
    const rail = screen.getByRole("navigation", { name: "Plan views" });
    expect(
      within(rail).getByRole("button", { name: "Search" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("makes each view on the rail a route, and Back returns to the last", async () => {
    await seed(PLAN);
    const user = renderPlan();
    const rail = await screen.findByRole("navigation", { name: "Plan views" });
    // Two tools: the plan's checks are Overview's, and Import is a page.
    expect(
      within(rail)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Overview", "Search"]);
    await user.click(within(rail).getByRole("button", { name: "Search" }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/plan/search"),
    );
    expect(
      within(rail).getByRole("button", { name: "Search" }),
    ).toHaveAttribute("aria-pressed", "true");
    router.history.back();
    await waitFor(() => expect(router.state.location.pathname).toBe("/plan"));
    expect(
      await screen.findByRole("region", { name: "Where your plan stands" }),
    ).toBeVisible();
  });

  it("opens Overview from a link to the Problems view it took in", async () => {
    await seed(PLAN);
    renderPlan("/plan/problems?semester=202701");
    await waitFor(() => expect(router.state.location.pathname).toBe("/plan"));
    expect(String(router.state.location.search.semester)).toBe("202701");
    expect(
      await screen.findByRole("region", { name: "Problems" }),
    ).toBeVisible();
  });

  it("hides the sidebar when the open view is clicked again, and any view brings it back", async () => {
    await seed(PLAN);
    const user = renderPlan();
    const rail = await screen.findByRole("navigation", { name: "Plan views" });
    const overview = within(rail).getByRole("button", { name: "Overview" });
    await user.click(overview);
    expect(
      screen.getByRole("complementary", { hidden: true }),
    ).not.toBeVisible();
    expect(overview).toHaveAttribute("aria-pressed", "false");
    await user.keyboard("2");
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/plan/search"),
    );
    expect(
      screen.getByRole("complementary", { name: "Sidebar" }),
    ).toBeVisible();
  });

  it("focuses Search once for each ask, not again on coming back to it", async () => {
    await seed(PLAN);
    const user = renderPlan();
    await user.click(
      await screen.findByRole("button", { name: "Add a course to Fall 2026" }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("searchbox", { name: "Search courses" }),
      ).toHaveFocus(),
    );
    const rail = screen.getByRole("navigation", { name: "Plan views" });
    await user.click(within(rail).getByRole("button", { name: "Overview" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/plan"));
    router.history.back();
    // A phone's keyboard, and the drawer with it, stay down.
    expect(
      await screen.findByRole("searchbox", { name: "Search courses" }),
    ).not.toHaveFocus();
  });

  it("closes a course opened by a link in place", async () => {
    await seed(PLAN);
    const user = renderPlan("/plan/course/CMSC351");
    await user.click(
      await screen.findByRole("button", { name: "Back to Overview" }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe("/plan"));
    expect(router.state.location.search).not.toHaveProperty("course");
  });

  it("moves a link from before the course's route to it, in place", async () => {
    await seed(PLAN);
    renderPlan("/plan/search?semester=202701&course=CMSC351");
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/plan/course/CMSC351"),
    );
    // The semester stays; the course is the path now.
    const { semester, ...rest } = router.state.location.search as Record<
      string,
      unknown
    >;
    expect(String(semester)).toBe("202701");
    expect(rest).toEqual({ tab: "search" });
    expect(
      await screen.findByRole("heading", { name: "Algorithms" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Back to Search" }),
    ).toBeVisible();
  });

  it("opens a course from a block over the view, and Back returns to it", async () => {
    await seed(PLAN);
    const user = renderPlan("/plan/search");
    const spring = await screen.findByRole("region", { name: "Spring 2027" });
    const row = (await within(spring).findByText("CMSC351")).closest("li");
    if (!row) throw new Error("CMSC351 has no row");
    fireEvent.contextMenu(row);
    const menu = await screen.findByRole("menu", { name: "CMSC351" });
    await user.click(
      within(menu).getByRole("menuitem", { name: "About CMSC351" }),
    );
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/plan/course/CMSC351"),
    );
    expect(router.state.location.search).toMatchObject({ tab: "search" });
    expect(
      await screen.findByRole("heading", { name: "Algorithms" }),
    ).toBeVisible();
    // PlanetTerp's page for it, and no page of its own.
    expect(
      await screen.findByRole("link", { name: /^PlanetTerp/ }),
    ).toBeVisible();
    expect(screen.queryByRole("link", { name: /Course page/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Back to Search" }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/plan/search"),
    );
  });
});

describe("the rail", () => {
  it("closes a course open over the view before it hides the sidebar", async () => {
    await seed(PLAN);
    const user = renderPlan("/plan/course/CMSC351?tab=search");
    const rail = await screen.findByRole("navigation", { name: "Plan views" });
    const search = within(rail).getByRole("button", { name: "Search" });
    await user.click(search);
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/plan/search"),
    );
    expect(router.state.location.search).not.toHaveProperty("tab");
    expect(
      screen.getByRole("complementary", { name: "Sidebar" }),
    ).toBeVisible();
    await user.click(search);
    expect(
      screen.getByRole("complementary", { hidden: true }),
    ).not.toBeVisible();
  });
});

describe("on a phone", () => {
  beforeEach(() => {
    window.matchMedia = ((query: string) => ({
      matches: query === MOBILE_QUERY,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
  });

  const drawer = async () => ({
    content: await screen.findByRole("dialog", { name: "Sidebar" }),
  });
  /** The drawer's tool strip, there once it's raised. */
  const strip = () => screen.findByRole("navigation", { name: "Plan views" });

  it("says where the plan is saved in the plan sheet, which the bar can't fit", async () => {
    await seed(PLAN);
    const user = renderPlan();
    await user.click(await screen.findByRole("button", { name: /^My plan/ }));
    // The save dot's long form: signed out, with the way to keep it.
    expect(await screen.findByText(/^Saved in this browser\./)).toBeVisible();
  });

  it("keeps Undo and Redo in the plan sheet, past the toast", async () => {
    await seed(PLAN);
    const user = renderPlan();
    const sheet = async () => {
      // The plan's name: "My plan", or its copy while that's the one open.
      await user.click(
        await screen.findByRole("button", { name: /^(Copy of )?My plan/ }),
      );
      return {
        undo: await screen.findByRole("menuitem", { name: "Undo" }),
        redo: screen.getByRole("menuitem", { name: "Redo" }),
      };
    };
    let items = await sheet();
    expect(items.undo).toHaveAttribute("aria-disabled", "true");
    await user.click(
      await screen.findByRole("menuitem", { name: "Duplicate" }),
    );
    // At rest, the drawer's own row says it.
    expect(
      await screen.findByRole("button", {
        name: "Made a copy of My plan. Raise the panel",
      }),
    ).toBeVisible();
    items = await sheet();
    await user.click(items.undo);
    // The one change is undone: nothing left to undo, and Redo brings it back.
    items = await sheet();
    expect(items.undo).toHaveAttribute("aria-disabled", "true");
    expect(items.redo).not.toHaveAttribute("aria-disabled", "true");
  });

  it("offers Sync now in the plan sheet while signed in", async () => {
    const syncNow = vi.fn();
    useSyncStatus.setState({ status: "saved", syncNow });
    try {
      await seed(PLAN);
      const user = renderPlan();
      await user.click(await screen.findByRole("button", { name: /^My plan/ }));
      await user.click(
        await screen.findByRole("menuitem", { name: "Sync now" }),
      );
      expect(syncNow).toHaveBeenCalledOnce();
    } finally {
      useSyncStatus.setState({ status: "off", syncNow: null });
    }
  });

  it("rests the drawer at peek, naming the view; the strip moves between views where the drawer is", async () => {
    await seed(PLAN);
    const user = renderPlan();
    const { content } = await drawer();
    expect(content).toHaveAttribute("data-snap", "peek");
    expect(screen.queryByRole("navigation", { name: "Plan views" })).toBeNull();
    // Where the plan stands is said at rest, with Overview closed.
    await user.click(
      await screen.findByRole("button", {
        name: "Overview, 6 of 120 credits. Raise the panel",
      }),
    );
    expect(content).toHaveAttribute("data-snap", "half");
    const tools = await strip();
    expect(
      within(tools)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Overview", "Search"]);
    expect(
      within(tools).getByRole("button", { name: "Overview" }),
    ).toHaveAttribute("aria-pressed", "true");
    await user.click(within(tools).getByRole("button", { name: "Search" }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/plan/search"),
    );
    // A view is a tab, not a pushed page: the drawer stays where it is.
    expect(content).toHaveAttribute("data-snap", "half");
    expect(
      within(await strip()).getByRole("button", { name: "Search" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("gives a course over a view one header row: Back and its code", async () => {
    await seed(PLAN);
    const user = renderPlan("/plan/course/CMSC351?tab=search");
    const { content } = await drawer();
    expect(content).toHaveAttribute("data-snap", "peek");
    await user.click(
      screen.getByRole("button", { name: "CMSC351. Raise the panel" }),
    );
    expect(content).toHaveAttribute("data-snap", "half");
    expect(
      screen.getByRole("button", { name: "Back to Search" }),
    ).toBeVisible();
    // In place of the strip, not under it.
    expect(screen.queryByRole("navigation", { name: "Plan views" })).toBeNull();
  });

  it("puts the drawer back when a course opened from the semesters is closed", async () => {
    await seed(PLAN);
    const user = renderPlan();
    const { content } = await drawer();
    const open = async () => {
      const [card] = await screen.findAllByRole("button", { name: /^CMSC351/ });
      if (!card) throw new Error("no CMSC351 in the semesters");
      await user.click(card);
      await waitFor(() => expect(content).toHaveAttribute("data-snap", "half"));
    };
    await open();
    await user.click(screen.getByRole("button", { name: "Back to Overview" }));
    await waitFor(() => expect(content).toHaveAttribute("data-snap", "peek"));
    // Raised by hand meanwhile: that was the course's height, and the
    // semesters come back at theirs.
    await open();
    await user.click(screen.getByRole("button", { name: "Raise the panel" }));
    await waitFor(() => expect(content).toHaveAttribute("data-snap", "full"));
    await user.click(screen.getByRole("button", { name: "Back to Overview" }));
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Back to Overview" }),
      ).toBeNull(),
    );
    expect(content).toHaveAttribute("data-snap", "peek");
  });

  it("shows every semester at once on a phone, each with its own Add", async () => {
    await seed(PLAN);
    renderPlan();
    await drawer();
    const terms = await screen.findAllByRole("region", {
      name: /^(Fall|Spring) \d{4}$/,
    });
    expect(terms.length).toBeGreaterThan(1);
    for (const term of terms) {
      const name = term.getAttribute("aria-labelledby")
        ? document.getElementById(term.getAttribute("aria-labelledby") ?? "")
            ?.textContent
        : null;
      expect(
        within(term).getByRole("button", { name: `Add a course to ${name}` }),
      ).toBeInTheDocument();
    }
    expect(screen.queryByRole("navigation", { name: "Semesters" })).toBeNull();
  });

  it("arrives at peek on a link to a view, so the semesters show", async () => {
    await seed(PLAN);
    renderPlan("/plan/search");
    const { content } = await drawer();
    expect(content).toHaveAttribute("data-snap", "peek");
    expect(
      await screen.findByRole("button", {
        name: "Search, 6 of 120 credits. Raise the panel",
      }),
    ).toBeVisible();
  });

  it("opens the first visit's import as a page of its own, with no drawer", async () => {
    const user = renderPlan();
    await user.click(
      await screen.findByRole("button", { name: "Import your transcript" }),
    );
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Import your transcript",
      }),
    ).toBeVisible();
    expect(document.querySelector("[data-workbench-drawer]")).toBeNull();
  });
});

describe("the sidebar", () => {
  it("has the plan's credits once, by kind, under its view's one header, and the degree audit at its foot", async () => {
    await seed(PLAN);
    renderPlan("/plan");
    const heading = await screen.findByRole("heading", {
      level: 2,
      name: "Overview",
    });
    const sidebar = document.getElementById(PLAN_SIDEBAR_ID);
    if (!sidebar) throw new Error("No sidebar");
    expect(within(sidebar).getAllByRole("heading", { level: 2 })).toEqual([
      heading,
    ]);
    // Once the course list says what CMSC351 is worth. Only the kinds there
    // are: nothing's complete or in progress.
    const kinds = await within(sidebar).findByRole("list", {
      name: "Credits by kind",
    });
    expect(kinds).toHaveTextContent(/^6 planned$/);
    expect(screen.getAllByText(/of 120/)).toHaveLength(1);
    expect(within(sidebar).getByTestId("plan-credits")).toHaveTextContent(
      "6 of 120",
    );
    expect(
      within(sidebar).getByText(
        /^Terpsicle doesn't check your major's requirements\./,
      ),
    ).toBeVisible();
  });

  it("starts Search from the GenEds still needed, till something's typed", async () => {
    await seed(PLAN);
    const user = renderPlan("/plan/search");
    const needed = { name: "GenEds you still need" };
    expect(await screen.findByRole("list", needed)).toBeVisible();
    await user.type(
      screen.getByRole("searchbox", { name: "Search courses" }),
      "cmsc42",
    );
    expect(await screen.findByRole("list", { name: "Courses" })).toBeVisible();
    expect(screen.queryByRole("list", needed)).toBeNull();
  });
});

describe("validDocs", () => {
  it("skips rows that don't validate, oldest first", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const older = aFourYear({
      id: "fouryear_old",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    const newer = aFourYear({ id: "fouryear_new" });
    expect(validDocs([newer, { id: "x" }, older]).map((d) => d.id)).toEqual([
      "fouryear_old",
      "fouryear_new",
    ]);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
