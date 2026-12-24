import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { useLayoutEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildCatalogIndex } from "~/core/catalog";
import { MANY_SECTIONS } from "~/core/catalog/section-groups";
import { encodeShare } from "~/core/share";
import {
  fakeSeatWatchesClient,
  resetSeatWatches,
  seatAlertsAccount,
  watching,
} from "~/features/alerts/testing";
import { FLAGS_OFF, useAccount } from "~/features/auth/account-store";
import { openCourse, openSections } from "~/features/courses/actions";
import { openPlanNow, renderPlanTab } from "~/features/courses/testing";
import { forgetReads } from "~/features/notifications/read-here";
import { openDrill } from "~/features/schedule/schedule-nav";
import { renderShell, type ShellRoutes } from "~/features/schedule/test-utils";
import { SearchPanel } from "~/features/search/search-panel";
import {
  aCourse,
  aMeUser,
  aPlanetTerpReview,
  aSeatWatch,
  aSharePayload,
  mockDataSource,
} from "~/fixtures";
import { track } from "~/lib/analytics";
import { api } from "~/server/fns/api";
import { notificationsApi } from "~/server/fns/notifications";
import { useCatalog } from "~/state/catalog-store";
import {
  createBucketDataSource,
  DataError,
  type DataSource,
} from "~/state/data-source";
import { connectPublished } from "~/state/query/published";
import { TEST_TERM_ID } from "~/state/testing";
import { useUi } from "~/state/ui-store";
import { CourseDetails as DetailsPanel } from "./course-details";
import { ScheduleCourseDetails as CourseDetails } from "./schedule-course";

const panels: ShellRoutes = { drills: { course: CourseDetails } };
const searchPanels: ShellRoutes = { tabs: { search: SearchPanel } };

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("~/server/fns/notifications", () => ({
  notificationsApi: { read: vi.fn(async () => ({ unread: 0 })) },
}));
vi.mock("~/server/fns/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("~/server/fns/api")>();
  return {
    ...actual,
    api: {
      ...actual.api,
      reviews: { ...actual.api.reviews, page: vi.fn(), planetTerp: vi.fn() },
    },
  };
});

async function renderDetails(
  courseCode = "CMSC351",
  tab?: "instructors" | "grades" | "about",
  before?: () => void,
) {
  const view = await renderPlanTab([searchPanels, panels], "search");
  if (before) act(before);
  act(() =>
    tab
      ? openDrill({ kind: "course", courseCode, tab })
      : openCourse(courseCode),
  );
  await screen.findByTestId("sections");
  // PlanetTerp's file is in once the course's grades show, or say
  // PlanetTerp has none.
  await within(screen.getByTestId("grades")).findByText(
    /of letter grades were A or B|PlanetTerp has no grades/,
    {},
    { timeout: 5_000 },
  );
  return view;
}

/**
 * ENGL101 with its first 21 sections only, the fewest that are "many", for
 * what such a list does. Every click draws them all again, and it has 92.
 */
function fewerSections() {
  useCatalog.setState(({ byTerm }) => {
    const term = byTerm[TEST_TERM_ID];
    if (!term) throw new Error("No term yet");
    const courses = [...term.index.courses.values()].map((course) =>
      course.code === "ENGL101"
        ? { ...course, sections: course.sections.slice(0, MANY_SECTIONS + 1) }
        : course,
    );
    return {
      byTerm: {
        ...byTerm,
        [TEST_TERM_ID]: {
          ...term,
          index: buildCatalogIndex(TEST_TERM_ID, courses),
        },
      },
    };
  });
}

const renderMany = () => renderDetails("ENGL101", undefined, fewerSections);

const row = (code: string) => {
  const found = document.querySelector<HTMLElement>(`[data-section="${code}"]`);
  if (!found) throw new Error(`No row for section ${code}`);
  return found;
};
const rowCodes = () =>
  [...screen.getByTestId("sections").querySelectorAll("[data-section]")].map(
    (r) => r.getAttribute("data-section"),
  );
const sectionsBar = () =>
  within(screen.getByTestId("sections")).getByText("Sections").parentElement;

/** The toast that says `text`, to press its own Undo. */
const toastSaying = async (text: string) => {
  const found = (await screen.findByText(text)).closest<HTMLElement>(
    "[data-sonner-toast]",
  );
  if (!found) throw new Error(`No toast says ${text}`);
  return found;
};

const findReviews = (name: string) =>
  waitFor(() => {
    const block = document.querySelector<HTMLElement>(
      `[data-instructor="${name}"]`,
    );
    if (!block) throw new Error(`No reviews for ${name}`);
    return block;
  });

describe("Course details", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(track).mockClear();
    vi.mocked(api.reviews.page).mockReset();
    vi.mocked(api.reviews.page).mockResolvedValue({
      terpsicle: null,
      planetTerp: [],
      next: null,
    });
    vi.mocked(api.reviews.planetTerp).mockReset();
    vi.mocked(api.reviews.planetTerp).mockResolvedValue({
      reviews: [],
      next: null,
    });
    resetSeatWatches();
    seatAlertsAccount(aMeUser());
    fakeSeatWatchesClient();
    forgetReads();
    vi.mocked(notificationsApi.read).mockClear();
  });

  it("reads the course's seat openings while it's open, signed in only (V2.md §6.7)", async () => {
    await renderDetails("CMSC351");
    await waitFor(() =>
      expect(notificationsApi.read).toHaveBeenCalledWith({
        course: { termId: TEST_TERM_ID, courseCode: "CMSC351" },
      }),
    );
    expect(notificationsApi.read).toHaveBeenCalledTimes(1);
  });

  it("reads nothing signed out", async () => {
    seatAlertsAccount(null);
    await renderDetails("CMSC351");
    expect(notificationsApi.read).not.toHaveBeenCalled();
  });

  it("says so plainly when Testudo lists no sections", async () => {
    // ANTH358A: an independent-study course with no sections listed.
    await renderPlanTab([searchPanels, panels], "search");
    act(() => openCourse("ANTH358A"));
    expect(
      await screen.findByText(/Testudo lists no sections of ANTH358A/),
    ).toBeVisible();
    expect(screen.queryByTestId("sections")).toBeNull();
    expect(screen.queryByText(/fit$/)).toBeNull();
    // Nothing on the calendar to pick from, and no keys that do nothing.
    expect(
      screen.getByText(/has no sections listed this term/),
    ).toHaveTextContent("ANTH358A has no sections listed this term.");
    expect(screen.queryByText("preview")).toBeNull();
  });

  describe("header", () => {
    it("heads with the code, credits and title, then the prerequisite, before any section", async () => {
      await renderDetails();
      expect(screen.getByRole("heading", { name: "Algorithms" })).toBeVisible();
      expect(screen.getByText("3 credits")).toBeInTheDocument();
      const prereq = screen.getByText("Prerequisite").parentElement;
      expect(prereq).toHaveTextContent(
        "PrerequisiteMinimum grade of C- in CMSC250 and CMSC216.",
      );
      expect(
        (prereq as HTMLElement).compareDocumentPosition(
          screen.getByTestId("sections"),
        ) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        screen.getByRole("button", { name: "Remove from Schedule A" }),
      ).toBeInTheDocument();
    });

    it("clamps a long description, and opens and closes it in place", async () => {
      // jsdom lays nothing out: say the clamp cuts it.
      const tall = vi
        .spyOn(HTMLElement.prototype, "scrollHeight", "get")
        .mockReturnValue(200);
      try {
        const { user } = await renderDetails();
        const text = screen.getByText(/^A systematic study/);
        expect(text).toHaveClass("line-clamp-4");
        const more = screen.getByRole("button", { name: "Show more" });
        expect(more).toHaveAttribute("aria-expanded", "false");
        // The button is the one way in: a click on the words, or a drag
        // to copy some, leaves them where they are.
        await user.click(text);
        expect(text).toHaveClass("line-clamp-4");
        const look = text.className.replace(/ ?line-clamp-4/, "");
        await user.click(more);
        // Only the clamp goes: its size and line height stay.
        expect(text.className).toBe(look);
        expect(track).toHaveBeenCalledWith("course_details_tab", {
          tab: "about",
        });
        const less = screen.getByRole("button", { name: "Show less" });
        expect(less).toHaveAttribute("aria-expanded", "true");
        await user.click(less);
        expect(text).toHaveClass("line-clamp-4");
      } finally {
        tall.mockRestore();
      }
    });

    it("opens the description on arrival when a link points there", async () => {
      // `/courses/CMSC351?view=about` lands with this jump.
      await renderDetails("CMSC351", "about");
      expect(
        within(screen.getByTestId("about-course")).getByRole("button", {
          name: "Show less",
        }),
      ).toBeInTheDocument();
    });

    it("scrolls to Grades on arrival when a link points there", async () => {
      const scrolled = vi.fn();
      Element.prototype.scrollIntoView = scrolled;
      await renderDetails("CMSC351", "grades");
      expect(scrolled).toHaveBeenCalled();
    });

    describe("the Sections action", () => {
      /** Where the panel was scrolled to since the last call: the list, each time. */
      const scrolls = () => {
        const scrolled = vi.fn();
        Element.prototype.scrollIntoView = scrolled;
        return () => {
          const parts = [...scrolled.mock.contexts];
          for (const part of parts) {
            expect(part).toContainElement(screen.getByTestId("sections"));
            expect(part).not.toContainElement(
              screen.getByTestId("course-facts"),
            );
          }
          scrolled.mockClear();
          return parts.length;
        };
      };

      it("goes to the list on every press, with nothing added for Back", async () => {
        const jumps = scrolls();
        const { router } = await renderDetails("CMSC351");
        // Opened any other way, a course starts at its title.
        expect(jumps()).toBe(0);
        const entries = router.history.length;
        act(() => openSections("CMSC351"));
        expect(jumps()).toBe(1);
        act(() => openSections("CMSC351"));
        expect(jumps()).toBe(1);
        expect(router.history.length).toBe(entries);
      });

      it("raises a phone's resting drawer when the course is already open", async () => {
        await renderDetails("CMSC351");
        act(() => useUi.getState().setDrawerSnap("peek"));
        act(() => openSections("CMSC351"));
        expect(useUi.getState().drawerSnap).toBe("half");
      });

      it("goes there from a course a link opened at its grades", async () => {
        await renderDetails("CMSC351", "grades");
        const jumps = scrolls();
        act(() => openSections("CMSC351"));
        expect(jumps()).toBe(1);
      });

      it("isn't repeated by Back, Forward or a reload", async () => {
        const jumps = scrolls();
        const { router } = await renderDetails("CMSC351", undefined, () =>
          openSections("CMSC351"),
        );
        expect(jumps()).toBe(1);
        act(() => router.history.back());
        await waitFor(() =>
          expect(screen.queryByTestId("sections")).toBeNull(),
        );
        act(() => router.history.forward());
        await screen.findByTestId("sections");
        expect(jumps()).toBe(0);
        // What a reload would read: a course, and nowhere in it.
        expect(router.history.location.state).not.toHaveProperty(
          "detailsTab",
          expect.anything(),
        );
        expect(useUi.getState().sectionsRequest).toBeNull();
      });
    });

    it("jumps to its sections from how many there are, in the facts", async () => {
      const { user } = await renderDetails("CMSC351");
      const scrolled = vi.fn();
      Element.prototype.scrollIntoView = scrolled;
      await user.click(
        within(screen.getByTestId("open-seats")).getByRole("button", {
          name: "Jump to 4 sections",
        }),
      );
      expect(scrolled).toHaveBeenCalledOnce();
      expect(scrolled.mock.contexts[0]).toContainElement(
        screen.getByTestId("sections"),
      );
      expect(track).toHaveBeenCalledWith("course_details_tab", {
        tab: "sections",
      });
    });

    it("leaves Testudo and PlanetTerp as its ways out, and no page of its own", async () => {
      await renderDetails();
      expect(
        screen.getByRole("link", { name: /Check Testudo/ }),
      ).toHaveAttribute(
        "href",
        "https://app.testudo.umd.edu/soc/202701/CMSC/CMSC351",
      );
      expect(
        within(screen.getByTestId("grades")).getByRole("link", {
          name: /PlanetTerp/,
        }),
      ).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /Course page/ })).toBeNull();
    });

    it("has no tabs", async () => {
      await renderDetails();
      const sidebar = screen.getByRole("complementary", { name: "Sidebar" });
      expect(within(sidebar).queryByRole("tab")).toBeNull();
      expect(within(sidebar).queryByRole("tablist")).toBeNull();
    });
  });

  describe("a few sections", () => {
    it("says how many fit in the sticky Sections bar, and groups by instructor in section order", async () => {
      await renderDetails();
      expect(sectionsBar()).toHaveTextContent("Sections1 of 4 fit");
      expect(screen.queryByRole("button", { name: "Only fits" })).toBeNull();
      // Under the facts, the last line before the sections.
      const facts = screen.getByTestId("course-facts");
      expect(facts).toHaveTextContent(
        /Details Sep 25.*, seats Sep 24·Check Testudo$/,
      );
      expect(
        facts.compareDocumentPosition(screen.getByTestId("sections")) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      const sections = screen.getByTestId("sections");
      const names = within(sections).getAllByRole("button", {
        expanded: true,
        name: /^(Jada|Keiko)/,
      });
      expect(names.map((n) => n.textContent)).toEqual([
        "Jada Abernathy",
        "Keiko Ashdown",
      ]);
      const metas = [
        ...sections.querySelectorAll("[data-instructor-meta]"),
      ].map((m) => m.textContent);
      expect(metas[0]).toMatch(/^rated 4\.6 of 54\.6 · 88 reviews$/);
      expect(metas[1]).toMatch(
        /^rated 3\.1 of 53\.1 · 142 reviews · GPA 3\.26$/,
      );
      expect(rowCodes()).toEqual(["0101", "0201", "0301", "0401"]);
    });

    it("shows PlanetTerp's rating alone, as the preview does, even with our Reviews open", async () => {
      // One source (QA: 4.5 (97) here, 4.6 (88) on Reviews): ours, the
      // mock's 9 at 3.33, are never mixed in.
      connectPublished(createBucketDataSource(mockDataSource));
      useAccount.setState({
        flags: { ...FLAGS_OFF, reviews: "read", reviewsPages: true },
      });
      try {
        const { user } = await renderDetails();
        const meta = () => {
          const found = screen
            .getByTestId("sections")
            .querySelector<HTMLElement>("[data-instructor-meta]");
          if (!found) throw new Error("No line under the instructor's name");
          return found;
        };
        await waitFor(() =>
          expect(meta()).toHaveTextContent(/4\.6 · 88 reviews$/),
        );
        // And says whose they are. The line re-renders as the numbers
        // settle, so hover the count on screen now, and again if it was
        // replaced.
        await waitFor(async () => {
          await user.hover(within(meta()).getByRole("button"));
          expect(
            screen.getByRole("tooltip", { name: "From PlanetTerp" }),
          ).toBeInTheDocument();
        });
      } finally {
        useAccount.setState({ flags: FLAGS_OFF });
        connectPublished(null);
      }
    });

    it("collapses a group, and remembers it", async () => {
      const { user } = await renderDetails();
      const header = screen.getByRole("button", { name: /^Jada Abernathy/ });
      await user.click(header);
      expect(header).toHaveAttribute("aria-expanded", "false");
      // The rows fold away, then go (ui/collapse.tsx).
      await waitFor(() =>
        expect(document.querySelector('[data-section="0101"]')).toBeNull(),
      );
      expect(row("0301")).toBeInTheDocument();
      expect(useUi.getState().collapsedGroups).toHaveLength(1);

      await user.click(header);
      expect(header).toHaveAttribute("aria-expanded", "true");
      expect(row("0101")).toBeInTheDocument();
      expect(useUi.getState().collapsedGroups).toHaveLength(0);
    });

    it("labels each section's fit in words; the plan's own says it's in the plan", async () => {
      await renderDetails();
      expect(row("0101")).toHaveTextContent("Overlaps STAT400");
      expect(row("0101")).toHaveTextContent(/Open 0\b/);
      expect(row("0201")).toHaveTextContent("Overlaps Work");
      expect(row("0301")).toHaveTextContent("In Schedule A");
      expect(row("0301")).toHaveAttribute("aria-current", "true");
      expect(row("0401")).toHaveTextContent("Overlaps CMSC330");
    });

    it("says the plan's own section with medium weight on its code, every other row's regular (review round 17: selected looked only hovered)", async () => {
      await renderDetails();
      const code = (r: HTMLElement) =>
        r.querySelector("[data-section-code]")?.className ?? "";
      expect(code(row("0301"))).toMatch(/\bfont-medium\b/);
      for (const other of ["0101", "0201", "0401"]) {
        expect(code(row(other))).toMatch(/\bfont-normal\b/);
        expect(code(row(other))).not.toMatch(/\bfont-(medium|semibold)\b/);
      }
    });

    it("draws the plan's own section's code in ink and every other row's muted, so a hovered row never reads as placed (review round 20)", async () => {
      await renderDetails();
      const code = (r: HTMLElement) =>
        r.querySelector("[data-section-code]")?.className ?? "";
      expect(code(row("0301"))).toMatch(/\btext-fg\b/);
      expect(code(row("0301"))).not.toMatch(/\btext-muted\b/);
      for (const other of ["0101", "0201", "0401"])
        expect(code(row(other))).toMatch(/\btext-muted\b/);
    });

    it("gives every row one icon button: add, switch, or take the plan's own back out", async () => {
      const { user } = await renderDetails();
      expect(
        within(row("0401")).getByRole("button", { name: "Switch to 0401" }),
      ).toHaveAttribute("data-row-action", "switch");
      const own = within(row("0301")).getByRole("button", {
        name: "Remove 0301 from Schedule A",
      });
      expect(own).toHaveAttribute("data-row-action", "remove");
      await user.click(own);
      expect(
        openPlanNow()?.courses.some((c) => c.courseCode === "CMSC351"),
      ).toBe(false);
      expect(
        await within(row("0301")).findByRole("button", { name: "Add 0301" }),
      ).toHaveAttribute("data-row-action", "add");
    });

    it("adds a section, never a course: no button of the header's adds one or is filled", async () => {
      await renderDetails("CMSC401");
      const header = screen
        .getByRole("heading", { level: 2 })
        .closest("header");
      if (!header) throw new Error("no header");
      expect(within(header).queryByRole("button", { name: /add/i })).toBeNull();
      expect(header.querySelector(".bg-primary")).toBeNull();
      const add = within(row("0101")).getByRole("button", { name: "Add 0101" });
      expect(add).toHaveAttribute("data-row-action", "add");
    });

    it("says ↵ with the button that adds or switches, as the row takes it", async () => {
      await renderDetails();
      // To the keyboard only: it covers the row, whose words a pointer reads.
      act(() =>
        within(row("0401"))
          .getByRole("button", { name: "Switch to 0401" })
          .focus(),
      );
      expect(await screen.findByRole("tooltip")).toHaveTextContent(
        /^Switch to 0401 \(replaces 0301\)\s*↵$/,
      );
    });

    it("keeps one button on a touch screen's row, and the rest where a tap on it opens", async () => {
      // The first tap here loads the menu's code, past a busy machine's wait.
      await import("./section-sheet");
      const desktop = window.matchMedia;
      window.matchMedia = ((query: string) => ({
        // A tablet: the kit's menu on the row. A phone's sheet of the same
        // rows is e2e/phone-menus.spec.ts.
        matches: query === "(pointer: coarse)",
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      })) as unknown as typeof window.matchMedia;
      try {
        const { user } = await renderDetails();
        const names = (code: string) =>
          within(row(code))
            .getAllByRole("button")
            .map((b) => b.getAttribute("aria-label"));
        // 0101 is full, so its seats can be watched.
        expect(names("0101")).toEqual(["Actions for 0101", "Switch to 0101"]);
        await user.click(
          within(row("0101")).getByRole("button", { name: "Actions for 0101" }),
        );
        const menu = await screen.findByRole("menu", {
          name: "CMSC351 0101",
        });
        // The kit's rows, the one that changes the schedule first.
        expect(
          within(menu)
            .getAllByRole("menuitem")
            .map((item) => item.textContent),
        ).toEqual([
          "Switch to 0101",
          "Copy section number",
          "Watch for a seatWe'll let you know when one opens",
        ]);
        const writeText = vi.fn().mockResolvedValue(undefined);
        Object.defineProperty(window.navigator, "clipboard", {
          configurable: true,
          value: { writeText },
        });
        const before = openPlanNow()?.courses;
        await user.click(
          within(menu).getByRole("menuitem", { name: "Copy section number" }),
        );
        expect(writeText).toHaveBeenCalledWith("0101");
        expect(openPlanNow()?.courses).toEqual(before);
      } finally {
        window.matchMedia = desktop;
      }
    });

    describe("on a touch screen, the seat watch in what a tap on the row opens", () => {
      const desktop = window.matchMedia;
      beforeEach(() => {
        window.matchMedia = ((query: string) => ({
          matches: query === "(pointer: coarse)",
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        })) as unknown as typeof window.matchMedia;
      });
      afterEach(() => {
        window.matchMedia = desktop;
      });

      it("says what a term's first watch does, then starts it", async () => {
        const client = fakeSeatWatchesClient();
        const { user } = await renderDetails();
        await user.click(
          within(row("0101")).getByRole("button", { name: "Actions for 0101" }),
        );
        await user.click(
          await screen.findByRole("menuitem", { name: /^Watch for a seat/ }),
        );
        const how = await screen.findByTestId("watch-explainer-how");
        expect(how).toHaveTextContent(`We'll email ${aMeUser().email}`);
        // The menu and its row have said what this is: no third title.
        expect(screen.queryByText(/^Find out when/)).toBeNull();
        expect(
          screen.getByRole("menuitem", { name: "Change how we let you know" }),
        ).toHaveAttribute("href", "/settings/notifications");
        // Nothing starts until its own row.
        expect(client.watch).not.toHaveBeenCalled();
        // By its key: jsdom leaves a submenu's row without pointer events.
        act(() =>
          screen.getByRole("menuitem", { name: "Start watching" }).focus(),
        );
        await user.keyboard("{Enter}");
        expect(client.watch).toHaveBeenCalledWith({
          termId: TEST_TERM_ID,
          sectionKey: "CMSC351-0101",
        });
      });

      it("stops one, and says what stopping does", async () => {
        const client = fakeSeatWatchesClient([aSeatWatch()]);
        const { user, queryClient } = await renderDetails();
        act(() => watching(queryClient, aMeUser(), aSeatWatch()));
        await user.click(
          within(row("0101")).getByRole("button", { name: "Actions for 0101" }),
        );
        const stop = await screen.findByRole("menuitem", {
          name: /^Stop watching for a seat/,
        });
        act(() => stop.focus());
        expect(await screen.findByRole("tooltip")).toHaveTextContent(
          "You won't hear when a seat opens",
        );
        await user.click(stop);
        expect(client.unwatch).toHaveBeenCalledWith({
          termId: TEST_TERM_ID,
          sectionKey: "CMSC351-0101",
        });
      });
    });

    it("shows every meeting on its section's row, labelled, with no shared line", async () => {
      await renderDetails("CMSC330");
      const sections = screen.getByTestId("sections");
      expect(within(sections).queryByText(/^All meet/)).toBeNull();
      expect(row("0101")).toHaveTextContent(
        // Each kind its whole word, never "Lec" or "Dis".
        /TuTh 9:30–10:45am\s*IRB 0324\s*Lecture\s*F 9–9:50am\s*CSI 1122\s*Discussion/,
      );
      // One level of grouping: professors, and no lecture layer under them.
      expect(
        within(sections).getAllByRole("button", { expanded: true }).length,
      ).toBe(2);
      // 14 sections: enough to offer "Only fits".
      expect(
        screen.getByRole("button", { name: "Only fits" }),
      ).toBeInTheDocument();
    });

    it("hovering a row previews it on the calendar", async () => {
      const { user } = await renderDetails();
      await user.hover(row("0401"));
      expect(useUi.getState().previewSection).toBe("CMSC351-0401");
      await user.unhover(row("0401"));
      expect(useUi.getState().previewSection).toBeNull();
    });

    it("scrolls a row into view for the calendar's keys, not for a pointer on it or on the week", async () => {
      const { user } = await renderDetails();
      const original = Element.prototype.scrollIntoView;
      const scrolled = vi.fn();
      Element.prototype.scrollIntoView = scrolled;
      try {
        // Under the pointer the row is already in view, and a scroll call
        // here would stop a smooth scroll running under it ("Grades ↓").
        await user.hover(row("0401"));
        expect(useUi.getState().previewSection).toBe("CMSC351-0401");
        expect(scrolled).not.toHaveBeenCalled();
        await user.unhover(row("0401"));
        // A pointer passing over the week's sections keeps the list's place.
        act(() => useUi.getState().setPreviewSection("CMSC351-0401", true));
        expect(scrolled).not.toHaveBeenCalled();
        act(() => useUi.getState().setPreviewSection(null));
        // ↑/↓ on the calendar preview a row the list may have scrolled past.
        act(() => useUi.getState().setPreviewSection("CMSC351-0401"));
        expect(scrolled).toHaveBeenCalledTimes(1);
        expect(scrolled.mock.contexts[0]).toBe(row("0401"));
      } finally {
        Element.prototype.scrollIntoView = original;
      }
    });

    it("switches to a section from the list", async () => {
      const { user } = await renderDetails();
      await user.click(
        within(row("0401")).getByRole("button", { name: "Switch to 0401" }),
      );
      expect(
        openPlanNow()?.courses.find((c) => c.courseCode === "CMSC351")
          ?.sectionCode,
      ).toBe("0401");
      await waitFor(() =>
        expect(row("0401")).toHaveTextContent("In Schedule A"),
      );
    });

    it("copies a section's number without switching to it", async () => {
      const { user } = await renderDetails();
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(window.navigator, "clipboard", {
        configurable: true,
        value: { writeText },
      });
      const before = openPlanNow()?.courses;
      await user.click(
        within(row("0401")).getByRole("button", {
          name: "Copy section number 0401",
        }),
      );
      expect(writeText).toHaveBeenCalledWith("0401");
      expect(openPlanNow()?.courses).toEqual(before);
    });
  });

  describe("as Testudo says it", () => {
    it("shows each section's notes whole, where they tell sections apart", async () => {
      await renderDetails("CMSC436");
      expect(
        screen.getByTestId("section-notes-CMSC436-0101"),
      ).toHaveTextContent(
        "Course will be based on the cross-platform Flutter development kit.",
      );
      expect(
        screen.getByTestId("section-notes-CMSC436-0201"),
      ).toHaveTextContent(
        "Course will be based on the Android platform. (No Android hardware is required -- students can use simulators.)",
      );
    });

    it("says who can register in amber, before the rest of the notes", async () => {
      await renderDetails("CMSC624");
      const notes = screen.getByTestId("section-notes-CMSC624-PJ01");
      expect(notes).toHaveTextContent(
        "Must be in the Computer Science (M.S.) program. Golden ID students are not eligible for this section.",
      );
      expect(notes.querySelector(".text-warn")).not.toBeNull();
    });

    it("joins a gen-ed's choices as Testudo does, and says its condition", async () => {
      await renderDetails("GEOL100");
      const header = screen
        .getByRole("heading", { level: 2 })
        .closest("header");
      if (!header) throw new Error("no header");
      // One value, never two that read as both.
      expect(header).toHaveTextContent(
        "Gen-edsDSNL (if taken with GEOL110) or DSNS",
      );
    });

    it("never cuts a requirement short", async () => {
      await renderDetails("CMSC351");
      const restriction = screen.getByText(/^Must be in a major within/);
      expect(restriction.className).not.toMatch(/line-clamp|truncate/);
    });
  });

  describe("one section", () => {
    it("reads like any other course: one row with its meetings, fit, seats and a plus", async () => {
      await renderDetails("CMSC401");
      const one = screen.getByTestId("sections");
      expect(sectionsBar()).toHaveTextContent("Sections1 of 1 fit");
      // One professor: no group header, just who teaches.
      expect(within(one).queryByRole("button", { expanded: true })).toBeNull();
      expect(one).toHaveTextContent("Xavier Beaumont");
      expect(rowCodes()).toEqual(["0101"]);
      // Lectures alone: no "Lec" before every time.
      expect(row("0101")).toHaveTextContent(
        /^0101TuTh 12:30–1:45pm\s*ESJ 1309/,
      );
      // Nothing is wrong with it, so no line says so.
      expect(row("0101").querySelector("[data-section-status]")).toBeNull();
      expect(row("0101")).toHaveTextContent("Seats 33 · Open 29");
      expect(
        within(one).queryByRole("button", { name: "Only fits" }),
      ).toBeNull();
      expect(
        within(row("0101")).getByRole("button", { name: "Add 0101" }),
      ).toBeInTheDocument();
    });

    it("keeps the row's lines the same, placed or not", async () => {
      const { user } = await renderDetails("CMSC401");
      // What a sighted reader sees of it: placing it moves nothing.
      const lines = () => {
        const copy = row("0101").cloneNode(true) as HTMLElement;
        for (const unseen of copy.querySelectorAll(".sr-only")) unseen.remove();
        return copy.textContent;
      };
      const before = lines();
      await user.click(
        within(row("0101")).getByRole("button", { name: "Add 0101" }),
      );
      await within(row("0101")).findByRole("button", {
        name: "Remove 0101 from Schedule A",
      });
      expect(lines()).toBe(before);
    });

    it("adds its section from the row, and says it's in the plan", async () => {
      const { user } = await renderDetails("CMSC401");
      await user.click(
        within(row("0101")).getByRole("button", { name: "Add 0101" }),
      );
      expect(track).toHaveBeenCalledWith("course_added", { via: "details" });
      await waitFor(() =>
        expect(row("0101")).toHaveTextContent("In Schedule A"),
      );
      expect(
        within(row("0101")).getByRole("button", {
          name: "Remove 0101 from Schedule A",
        }),
      ).toBeInTheDocument();
    });
  });

  describe("bookmarks", () => {
    it("bookmarks a course from the header, and picks a section from a row", async () => {
      const { user } = await renderDetails("CMSC401");
      expect(
        screen.queryByRole("button", { name: /^Add to Schedule A/ }),
      ).toBeNull();
      await user.click(screen.getByRole("button", { name: "Bookmark" }));
      expect(
        openPlanNow()?.courses.find((c) => c.courseCode === "CMSC401"),
      ).toMatchObject({ sectionCode: null });
      const bookmarked = await screen.findByRole("button", {
        name: "Bookmarked",
      });
      expect(bookmarked).toHaveAttribute("aria-pressed", "true");
      await user.click(
        within(row("0101")).getByRole("button", { name: "Add 0101" }),
      );
      expect(
        openPlanNow()?.courses.find((c) => c.courseCode === "CMSC401")
          ?.sectionCode,
      ).toBe("0101");
    });

    it("takes a placed course off the calendar and keeps it bookmarked", async () => {
      const { user } = await renderDetails();
      await user.click(
        screen.getByRole("button", { name: "Bookmark instead" }),
      );
      expect(
        openPlanNow()?.courses.find((c) => c.courseCode === "CMSC351"),
      ).toMatchObject({ sectionCode: null });
      expect(
        await screen.findByRole("button", { name: "Bookmarked" }),
      ).toBeInTheDocument();
    });
  });

  describe("full sections", () => {
    it("can be added like any other, and watched for a seat from the row", async () => {
      const { user } = await renderDetails();
      // CMSC351 0101 is full.
      expect(row("0101")).toHaveTextContent(/Open 0\b/);
      await user.click(
        within(row("0101")).getByRole("button", { name: "Switch to 0101" }),
      );
      expect(
        openPlanNow()?.courses.find((c) => c.courseCode === "CMSC351")
          ?.sectionCode,
      ).toBe("0101");
      expect(
        within(row("0101")).getByRole("button", {
          name: "Watch for a seat: we'll let you know when one opens, CMSC351 0101",
        }),
      ).toBeInTheDocument();
    });
  });

  describe("many sections", () => {
    it("lists many TBA sections as one list, with every meeting on each row", async () => {
      await renderMany();
      expect(sectionsBar()).toHaveTextContent(/\d+ of 21 fit/);
      expect(rowCodes()).toHaveLength(21);
      expect(
        screen.getByText(
          "Testudo hasn't named a professor for these sections yet.",
        ),
      ).toBeInTheDocument();
      // No grouping by time, and no group header.
      expect(
        within(screen.getByTestId("sections")).queryByRole("button", {
          expanded: true,
        }),
      ).toBeNull();
      expect(row("0101")).toHaveTextContent(
        /^0101\S+ [\d:–]+[ap]m\s*[A-Z]+ \d+/,
      );
      expect(rowCodes()).toEqual([...rowCodes()].sort());
      expect(screen.queryByTestId("your-section")).toBeNull();
    });

    it("pins your section at the top", async () => {
      const { user } = await renderMany();
      const when = row("0101").textContent?.match(/^0101(\S+ \S+)/)?.[1];
      await user.click(
        within(row("0101")).getByRole("button", { name: "Add 0101" }),
      );
      const pinned = await screen.findByTestId("your-section");
      expect(
        pinned
          .querySelector("[data-pinned-section]")
          ?.getAttribute("data-pinned-section"),
      ).toBe("0101");
      expect(pinned).toHaveTextContent("In Schedule A");
      expect(pinned).toHaveTextContent(when ?? "no time");
    });

    it("Only fits hides what doesn't fit", async () => {
      const { user } = await renderMany();
      const before = rowCodes().length;
      expect(rowCodes()).toContain("0202");
      await user.click(screen.getByRole("button", { name: "Only fits" }));
      expect(screen.getByRole("button", { name: "Only fits" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(rowCodes().length).toBeLessThan(before);
      expect(rowCodes()).toContain("0101");
      expect(document.querySelector('[data-section="0202"]')).toBeNull();
    });
  });

  it("Only fits keeps the plan's own section, even when it doesn't fit", async () => {
    const { user } = await renderDetails("CMSC330");
    await user.click(screen.getByRole("button", { name: "Only fits" }));
    // 0 of 14 fit: the plan's 0103 is all that's left, in its group.
    expect(rowCodes()).toEqual(["0103"]);
    expect(screen.queryByText(/fits your schedule\.$/)).toBeNull();
  });

  describe("seat-watch bell", () => {
    it("hides while seat alerts are off", async () => {
      await renderDetails();
      expect(document.querySelector("[data-alert]")).not.toBeNull();
      act(() => resetSeatWatches());
      expect(document.querySelector("[data-alert]")).toBeNull();
    });

    it("rings only on low or full sections; the term's first watch explains itself, with Undo", async () => {
      const client = fakeSeatWatchesClient();
      const { user } = await renderDetails();
      expect(within(row("0401")).queryByLabelText(/seat opens/)).toBeNull();
      const bell = within(row("0101")).getByRole("button", {
        name: "Watch for a seat: we'll let you know when one opens, CMSC351 0101",
      });
      expect(bell).toHaveAttribute("data-alert", "none");
      await user.click(bell);
      // Nothing starts until the explainer's own button.
      expect(client.watch).not.toHaveBeenCalled();
      const how = await screen.findByTestId("watch-explainer-how");
      expect(how).toHaveTextContent(`We'll email ${aMeUser().email}`);
      expect(screen.getByRole("link", { name: "Change how" })).toHaveAttribute(
        "href",
        "/settings/notifications",
      );
      await user.click(
        screen.getByRole("button", { name: "Watch for a seat" }),
      );
      expect(client.watch).toHaveBeenCalledWith({
        termId: TEST_TERM_ID,
        sectionKey: "CMSC351-0101",
      });
      const on = await within(row("0101")).findByRole("button", {
        name: /^Watching CMSC351 0101/,
      });
      expect(on).toHaveAttribute("data-alert", "watching");
      expect(on).toHaveAttribute("aria-pressed", "true");
      expect(row("0101")).toHaveTextContent("Watching");
      const shown = await toastSaying("Watching CMSC351 0101");
      expect(shown).toHaveTextContent("We'll let you know when a seat opens.");
      expect(track).toHaveBeenCalledWith("seat_watch_started", {
        signedInFirst: false,
      });

      // Undo in the toast stops it again.
      await user.click(within(shown).getByRole("button", { name: "Undo" }));
      await waitFor(() =>
        expect(client.unwatch).toHaveBeenCalledWith({
          termId: TEST_TERM_ID,
          sectionKey: "CMSC351-0101",
        }),
      );
      expect(
        await within(row("0101")).findByRole("button", {
          name: /^Watch for a seat/,
        }),
      ).toHaveAttribute("data-alert", "none");
    });

    it("after the term's first watch, one click watches", async () => {
      const other = aSeatWatch({ sectionKey: "CMSC351-0201" });
      const client = fakeSeatWatchesClient([other]);
      const { user, queryClient } = await renderDetails();
      act(() => watching(queryClient, aMeUser(), other));
      await user.click(
        within(row("0101")).getByRole("button", {
          name: "Watch for a seat: we'll let you know when one opens, CMSC351 0101",
        }),
      );
      expect(client.watch).toHaveBeenCalledWith({
        termId: TEST_TERM_ID,
        sectionKey: "CMSC351-0101",
      });
      expect(screen.queryByTestId("watch-explainer-how")).toBeNull();
    });

    it("shows watching, and one click stops it, with Undo", async () => {
      const client = fakeSeatWatchesClient([aSeatWatch()]);
      const { user, queryClient } = await renderDetails();
      act(() => watching(queryClient, aMeUser(), aSeatWatch()));
      const bell = within(row("0101")).getByRole("button", {
        name: /^Watching CMSC351 0101/,
      });
      expect(bell).toHaveAttribute("data-alert", "watching");
      await user.click(bell);
      expect(client.unwatch).toHaveBeenCalled();
      const stopped = await toastSaying("Stopped watching CMSC351 0101");
      await user.click(within(stopped).getByRole("button", { name: "Undo" }));
      expect(
        await within(row("0101")).findByRole("button", {
          name: /^Watching CMSC351 0101/,
        }),
      ).toBeInTheDocument();
    });

    it("signed out, offers sign-in and remembers the section for after", async () => {
      seatAlertsAccount(null);
      const client = fakeSeatWatchesClient();
      const { user } = await renderDetails();
      await user.click(
        within(row("0101")).getByRole("button", {
          name: /^Watch for a seat.*CMSC351 0101$/,
        }),
      );
      expect(
        await screen.findByText(
          "Sign in and we'll let you know when one opens.",
        ),
      ).toBeVisible();
      // The frame's own Sign in sits in the app bar: this one is the watch's.
      const signIn = within(
        screen.getByRole("dialog", { name: "Watch CMSC351 0101 for a seat" }),
      ).getByRole("link", { name: /Sign in/ });
      expect(signIn.getAttribute("href")).toMatch(
        /^\/api\/auth\/google\?return=/,
      );
      signIn.addEventListener("click", (e) => e.preventDefault());
      await user.click(signIn);
      expect(
        JSON.parse(sessionStorage.getItem("terpsicle:pending-watch") ?? "{}"),
      ).toMatchObject({
        termId: TEST_TERM_ID,
        sectionKey: "CMSC351-0101",
      });
      expect(client.watch).not.toHaveBeenCalled();
    });
  });

  describe("reviews", () => {
    it("open a preview over the list, with Reviews' mark, asked for only then", async () => {
      vi.mocked(api.reviews.planetTerp).mockResolvedValue({
        reviews: [
          aPlanetTerpReview({
            id: "0123456789abcdef",
            instructorId: "ashdown_keiko",
            body: "The problem sets were long, and the exams followed them closely.",
            createdMonth: "2026-04",
            rating: 4,
          }),
        ],
        next: null,
      });
      const { user } = await renderDetails();
      expect(api.reviews.planetTerp).not.toHaveBeenCalled();
      const button = screen.getByRole("button", {
        name: "142 reviews of Keiko Ashdown",
      });
      // Reviews' mark before its words, as every product's part inside
      // another wears.
      const words = within(button).getByText("142 reviews");
      expect(words.firstElementChild).toHaveAttribute("data-mark", "reviews");
      await user.click(button);
      const keiko = await findReviews("Keiko Ashdown");
      await waitFor(() =>
        expect(keiko).toHaveTextContent(
          "The problem sets were long, and the exams followed them closely.",
        ),
      );
      // PlanetTerp's alone, never ours: the server reads what the nightly
      // crawl stored and never asks PlanetTerp on a visit.
      expect(api.reviews.planetTerp).toHaveBeenCalledWith({
        instructorId: "ashdown_keiko",
        course: "CMSC351",
        cursor: null,
        limit: 3,
      });
      expect(api.reviews.page).not.toHaveBeenCalled();
      expect(keiko).toHaveTextContent("3.1");
      expect(keiko).toHaveTextContent(
        /In CMSC351, \d+% of letter grades were A or B/,
      );
      expect(
        within(keiko).getByRole("img", { name: "4 out of 5 stars" }),
      ).toBeVisible();
      // Our pages are off: the rest is on PlanetTerp, in a new tab, and the
      // preview says whose it all is.
      const all = within(keiko).getByRole("link", {
        name: /^Read all \d+ on PlanetTerp$/,
      });
      expect(all).toHaveAttribute(
        "href",
        "https://planetterp.com/professor/ashdown_keiko",
      );
      expect(all).toHaveAttribute("target", "_blank");
      expect(
        within(keiko).getByRole("link", { name: "Review on PlanetTerp" }),
      ).toHaveAttribute(
        "href",
        "https://planetterp.com/professor/ashdown_keiko",
      );
      expect(within(keiko).getByTestId("pt-credit")).toHaveTextContent(
        "From PlanetTerp: ratings, reviews and grades.",
      );
      expect(track).toHaveBeenCalledWith("course_details_tab", {
        tab: "instructors",
      });
      // Nothing students see is marked as a model's.
      expect(document.querySelector(".lucide-sparkles")).toBeNull();
    });

    it("link to Reviews while our pages are open here", async () => {
      useAccount.setState({
        flags: { ...FLAGS_OFF, reviews: "read", reviewsPages: true },
      });
      try {
        await renderDetails("CMSC351", "instructors");
        const jada = await findReviews("Jada Abernathy");
        await waitFor(() =>
          expect(
            within(jada).getByRole("link", { name: "View reviews" }),
          ).toHaveAttribute("href", "/reviews/abernathy-jada?course=CMSC351"),
        );
        expect(
          within(jada).queryByRole("link", { name: /on PlanetTerp/ }),
        ).toBeNull();
        // A View link on its own line, so it can't read as PlanetTerp's
        // (QA S3), and it counts as a cross-link.
        const link = within(jada).getByRole("link", { name: "View reviews" });
        expect(link.closest("p")).toHaveTextContent(/^View reviews$/);
        fireEvent.click(link);
        expect(track).toHaveBeenCalledWith("cross_link_clicked", {
          from: "schedule",
          to: "reviews",
        });
      } finally {
        useAccount.setState({ flags: FLAGS_OFF });
      }
    });

    it("say how many reviews PlanetTerp has when none are about the course", async () => {
      await renderDetails("CMSC351", "instructors");
      // A link to "instructors" opens the first instructor's reviews.
      const jada = await findReviews("Jada Abernathy");
      await waitFor(() =>
        expect(jada).toHaveTextContent("88 reviews on PlanetTerp"),
      );
      // Once, in the rating's line: the note under it doesn't repeat it.
      expect(jada).toHaveTextContent("None of them are about CMSC351.");
      expect(jada.textContent?.match(/88 reviews/g)).toHaveLength(1);
      // The rating has its stars, as on an instructor's page.
      expect(
        within(jada).getByRole("img", { name: "4.6 out of 5 stars" }),
      ).toBeInTheDocument();
    });

    it("say quietly when PlanetTerp has stopped updating", async () => {
      await renderDetails("CMSC351", "instructors");
      const jada = await findReviews("Jada Abernathy");
      await waitFor(() =>
        expect(within(jada).getByTestId("pt-freshness")).toHaveTextContent(
          "No new PlanetTerp reviews since May 2026",
        ),
      );
      // A plain line, not an alert or a banner (DESIGN §5).
      expect(within(jada).queryByRole("alert")).toBeNull();
      expect(within(jada).getByTestId("pt-freshness")).toHaveClass(
        "text-faint",
      );
    });

    it("say the file didn't load, rather than that PlanetTerp has nothing", async () => {
      const { user, queryClient } = await renderDetails(
        "CMSC351",
        "instructors",
      );
      await findReviews("Jada Abernathy");
      // CMSC's PlanetTerp file, out of reach: the connection dropped.
      const bucket = createBucketDataSource(mockDataSource);
      let down = true;
      const reads: string[] = [];
      act(() =>
        connectPublished({
          ...bucket,
          readJson: async (key, options) => {
            if (key.startsWith("planetterp/dept/CMSC.")) {
              reads.push(key);
              if (down) throw new DataError(key, "network", "offline");
            }
            return bucket.readJson(key, options);
          },
        }),
      );
      await act(() =>
        queryClient.resetQueries({
          predicate: (q) =>
            String(q.queryKey[2]).startsWith("planetterp/dept/CMSC."),
        }),
      );
      const jada = await findReviews("Jada Abernathy");
      await waitFor(() =>
        expect(jada).toHaveTextContent("Couldn't load reviews from PlanetTerp"),
      );
      expect(jada).not.toHaveTextContent("nothing on this instructor");
      expect(screen.getByTestId("grades")).toHaveTextContent(
        "Couldn't load grades from PlanetTerp",
      );
      // Nor the fact above them, where "None yet" would be a claim.
      const gpa = screen.getByTestId("average-gpa");
      expect(gpa).toHaveTextContent("Avg GPACouldn't load");
      expect(gpa).toHaveAttribute(
        "data-tooltip",
        "PlanetTerp's grades didn't load",
      );
      // Try again asks for the department's file again, in place.
      down = false;
      const before = reads.length;
      await user.click(within(jada).getByRole("button", { name: "Try again" }));
      await waitFor(() =>
        expect(jada).not.toHaveTextContent("Couldn't load reviews"),
      );
      expect(reads.length).toBeGreaterThan(before);
      await waitFor(() => expect(gpa).toHaveTextContent(/^Avg GPA\d\.\d\d/));
    });

    it("offer Reload when PlanetTerp's file is in a newer format than this tab reads", async () => {
      const { queryClient } = await renderDetails("CMSC351", "instructors");
      await findReviews("Jada Abernathy");
      const bucket = createBucketDataSource(mockDataSource);
      act(() =>
        connectPublished({
          ...bucket,
          readJson: async (key, options) => {
            const raw = await bucket.readJson(key, options);
            return key.startsWith("planetterp/dept/CMSC.")
              ? { ...(raw as object), schemaVersion: 99 }
              : raw;
          },
        }),
      );
      await act(() =>
        queryClient.resetQueries({
          predicate: (q) =>
            String(q.queryKey[2]).startsWith("planetterp/dept/CMSC."),
        }),
      );
      const jada = await findReviews("Jada Abernathy");
      await waitFor(() =>
        expect(jada).toHaveTextContent(
          "Terpsicle has been updated since this page opened. Reload to see PlanetTerp's reviews.",
        ),
      );
      expect(
        within(jada).getByRole("button", { name: "Reload" }),
      ).toBeVisible();
      expect(
        within(jada).queryByRole("button", { name: "Try again" }),
      ).toBeNull();
      expect(screen.getByTestId("grades")).toHaveTextContent(
        "Reload to see PlanetTerp's grades.",
      );
      // The scheduler's catalog signal: the page reloads when next shown.
      expect(useCatalog.getState().appStale).toBe(true);
    });
  });

  it("keeps Chat's way in on a shared schedule, where nothing can be added", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // In the term's session, so it's Chat's.
    vi.setSystemTime(new Date("2027-02-10T17:00:00Z"));
    useAccount.setState({ flags: { ...FLAGS_OFF, chat: "on" } });
    try {
      await renderShell({
        routes: [panels],
        sharedParam: encodeShare(aSharePayload({ sections: ["CMSC351-0101"] })),
      });
      await act(() => useCatalog.getState().ensureTerm(TEST_TERM_ID));
      act(() => openCourse("CMSC351"));
      await screen.findByTestId("sections");
      expect(
        await screen.findByRole("link", { name: /CMSC351 chat/ }),
      ).toHaveAttribute("href", expect.stringContaining("/chat"));
      expect(screen.queryByRole("button", { name: /^Bookmark/ })).toBeNull();
      expect(document.querySelector("[data-row-action]")).toBeNull();
    } finally {
      useAccount.setState({ flags: FLAGS_OFF });
      vi.useRealTimers();
    }
  });

  describe("grades", () => {
    it("come last, one click from the Sections bar", async () => {
      const scrolled = vi.fn();
      Element.prototype.scrollIntoView = scrolled;
      const { user } = await renderDetails();
      const grades = screen.getByTestId("grades");
      expect(
        screen.getByTestId("sections").compareDocumentPosition(grades) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(await within(grades).findByTestId("grade-bars")).toBeVisible();
      expect(grades).toHaveTextContent(/of letter grades were A or B/);
      // Honest about coverage: PlanetTerp's grades stop at a semester.
      expect(
        within(grades).getByText(/through Spring 2025/),
      ).toBeInTheDocument();
      expect(grades).not.toHaveTextContent("every past semester");
      await user.click(screen.getByRole("button", { name: "Grades ↓" }));
      expect(scrolled).toHaveBeenCalled();
      expect(track).toHaveBeenCalledWith("course_details_tab", {
        tab: "grades",
      });
    });

    it("are drawn, with every row over them, by the click that asks for them", () => {
      const scrolled = vi.fn();
      Element.prototype.scrollIntoView = scrolled;
      const frames: number[] = [];
      render(
        <DetailsPanel
          course={aCourse({ code: "CMSC351" })}
          offering={null}
          planetTerp={{
            data: null,
            state: "ready",
            source: null,
            retry: () => {},
          }}
          seats={null}
          rows={92}
          onOpenCourse={() => {}}
        >
          {({ jumpToGrades, drawn }) => {
            frames.push(drawn);
            return (
              <button type="button" onClick={jumpToGrades}>
                Grades
              </button>
            );
          }}
        </DetailsPanel>,
      );
      // The first frame, with Grades still to come.
      expect(frames[0]).toBe(5);
      fireEvent.click(screen.getByRole("button", { name: "Grades" }));
      expect(frames.at(-1)).toBe(92);
      expect(scrolled).toHaveBeenCalledOnce();
      expect(scrolled.mock.contexts[0]).toBe(screen.getByTestId("grades"));
    });
  });

  it("a long course's Grades come with its last rows, never pushed down by them", () => {
    const frames: { drawn: number; grades: boolean }[] = [];
    function Rows({ drawn }: { drawn: number }) {
      useLayoutEffect(() => {
        const grades = document.querySelector("[data-testid=grades]") !== null;
        frames.push({ drawn, grades });
      });
      return null;
    }
    render(
      <DetailsPanel
        course={aCourse({ code: "ENGL101" })}
        offering={null}
        planetTerp={{
          data: null,
          state: "ready",
          source: null,
          retry: () => {},
        }}
        seats={null}
        rows={50}
        onOpenCourse={() => {}}
      >
        {({ drawn }) => <Rows drawn={drawn} />}
      </DetailsPanel>,
    );
    expect(frames).toEqual([
      { drawn: 5, grades: false },
      { drawn: 21, grades: false },
      { drawn: 37, grades: false },
      { drawn: 50, grades: true },
    ]);
  });

  it("says when a course isn't offered this term", async () => {
    await renderPlanTab([searchPanels, panels], "search");
    act(() => openCourse("ZZZZ999"));
    expect(await screen.findByText(/isn't offered in/)).toBeInTheDocument();
    // No term on record has it: a mistyped code, most likely, and not a
    // course with "Not enough history to tell".
    expect(await screen.findByTestId("unknown-course")).toHaveTextContent(
      "No term in the last 8 years had it either.",
    );
    expect(screen.queryByTestId("usually-offered")).toBeNull();
  });

  it("always says when a course is usually offered, as one of its facts", async () => {
    // The mock history (fixtures/mock/history.ts): CMSC351 every fall and
    // spring, CMSC452 spring only, CMSC498A twice, CMSC498E only now.
    // The strip only where it shows a pattern: filled squares alone would
    // repeat "Fall and spring", and under "Not enough history to tell"
    // squares only look like one.
    // On the facts card: the label, the words, then the next term.
    const cases: [string, string, boolean][] = [
      ["CMSC351", "OfferedFall and spring", false],
      ["CMSC452", "OfferedSpring only Next likely Spring 2028", true],
      ["CMSC498A", "OfferedRarely", true],
      ["CMSC498E", "OfferedNot enough history to tell", false],
    ];
    await renderPlanTab([searchPanels, panels], "search");
    for (const [code, words, strip] of cases) {
      act(() => openCourse(code));
      // Drills stay mounted under the newest: the newest is last.
      const newest = () => screen.getAllByTestId("usually-offered").at(-1);
      await waitFor(() => expect(newest()).toHaveTextContent(words));
      const row = newest();
      if (!row) throw new Error(`no Usually offered for ${code}`);
      if (strip) expect(within(row).getByRole("img")).toBeInTheDocument();
      else expect(within(row).queryByRole("img")).toBeNull();
    }
  });

  it("shows a course as soon as its department loads, while the rest of the term waits", async () => {
    const { queryClient } = await renderShell({
      routes: [searchPanels, panels],
    });
    // Every other department's file waits until the course is on screen.
    const bucket = createBucketDataSource(mockDataSource);
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const source: DataSource = {
      ...bucket,
      readJson: async (key, options) => {
        if (key.includes("/dept/") && !key.includes("/dept/CMSC.")) await held;
        return bucket.readJson(key, options);
      },
    };
    await act(async () => {
      // A new page: nothing loaded yet.
      queryClient.clear();
      useCatalog.getState().connect(queryClient, source);
      await useCatalog.getState().loadTerms();
    });
    act(() => openCourse("CMSC351"));

    await screen.findByTestId("sections");
    expect(useCatalog.getState().byTerm[TEST_TERM_ID]?.complete).toBe(false);
    await act(async () => release());
    await waitFor(() =>
      expect(useCatalog.getState().byTerm[TEST_TERM_ID]?.complete).toBe(true),
    );
  });

  it("says a course's department didn't load, and loads it again when asked", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { user, queryClient } = await renderShell({
      routes: [searchPanels, panels],
    });
    const bucket = createBucketDataSource(mockDataSource);
    let down = true;
    const source: DataSource = {
      ...bucket,
      readJson: async (key, options) => {
        if (down && key.includes("/dept/CMSC."))
          throw new DataError(key, "missing", "not there");
        return bucket.readJson(key, options);
      },
    };
    await act(async () => {
      queryClient.clear();
      useCatalog.getState().connect(queryClient, source);
      await useCatalog.getState().loadTerms();
    });
    act(() => openCourse("CMSC351"));

    expect(
      await screen.findByText(
        "Couldn't load CMSC351. Check your connection and try again.",
      ),
    ).toBeVisible();
    expect(screen.queryByTestId("details-loading")).toBeNull();
    down = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByTestId("sections");
  });

  it("says a course isn't offered once its department loads, before the rest", async () => {
    await renderPlanTab([searchPanels, panels], "search");
    // A seat-alert link to a cancelled course: waiting on every department
    // left a skeleton for ~10 seconds on production.
    act(() =>
      useCatalog.setState((s) => {
        const t = s.byTerm[TEST_TERM_ID];
        if (!t) throw new Error("term not loaded");
        return {
          byTerm: { ...s.byTerm, [TEST_TERM_ID]: { ...t, complete: false } },
        };
      }),
    );
    const sidebar = screen.getByRole("complementary", { name: "Sidebar" });
    // Its department has loaded.
    act(() => openCourse("CMSC999"));
    await waitFor(() =>
      expect(sidebar).toHaveTextContent("CMSC999 isn't offered in"),
    );
    // The term has no such department.
    act(() => openCourse("ZZZZ999"));
    await waitFor(() =>
      expect(sidebar).toHaveTextContent("ZZZZ999 isn't offered in"),
    );
  });

  it("counts the sections with no problem, the placed one included", async () => {
    await renderDetails("CMSC351");
    const clear = [
      ...screen.getByTestId("sections").querySelectorAll("[data-section]"),
    ].filter((r) => !r.querySelector("[data-section-status]"));
    expect(sectionsBar()).toHaveTextContent(`Sections${clear.length} of 4 fit`);
    expect(clear.map((r) => r.getAttribute("data-section"))).toEqual(["0301"]);
  });

  it("counts sections with no set times as fitting", async () => {
    // IDEA201's four sections are all online with no set times.
    await renderDetails("IDEA201");
    expect(sectionsBar()).toHaveTextContent("Sections4 of 4 fit");
  });
});
