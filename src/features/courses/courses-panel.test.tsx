import { act, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { encodeShare } from "~/core/share";
import { resetSeatWatches, watching } from "~/features/alerts/testing";
import { currentView, goTo } from "~/features/schedule/schedule-nav";
import type { ShellRoutes } from "~/features/schedule/test-utils";
import { renderShell } from "~/features/schedule/test-utils";
import { aMeUser, aSeatWatch, aSharePayload } from "~/fixtures";
import { track } from "~/lib/analytics";
import { TEST_TERM_ID } from "~/state/testing";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import { CoursesPanel } from "./courses-panel";
import { openPlanNow, renderPlanTab } from "./testing";

const panels: ShellRoutes = { tabs: { courses: CoursesPanel } };

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

describe("Courses tab", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(track).mockClear();
    resetSeatWatches();
  });

  it("lists the plan's courses with section, title, instructor, days and seats", async () => {
    await renderPlanTab([panels], "courses");
    expect(
      await screen.findByRole("heading", { name: /^Schedule A/ }),
    ).toBeInTheDocument();
    expect(await screen.findByText("5 courses")).toBeVisible();
    expect(screen.getByText("16 credits")).toBeVisible();
    // Credits first, the fact that's never cut: this is the schedule's only
    // total.
    expect(
      screen.getByText("16 credits").closest("[data-header-facts=kept]"),
    ).not.toBeNull();
    expect(
      screen.getByRole("heading", { name: /^Schedule A/ }).parentElement,
    ).toHaveTextContent(/16 credits · 5 courses$/);
    // Its seat counts say when Testudo gave them.
    expect(await screen.findByText(/^Seats as of /)).toBeInTheDocument();
    const row = await screen.findByTestId("course-row-CMSC351");
    expect(row).toHaveTextContent("CMSC351");
    expect(row).toHaveTextContent("0301");
    expect(row).toHaveTextContent("Algorithms");
    expect(row).toHaveTextContent("Keiko Ashdown · MWF 11–11:50am");
    expect(row).toHaveTextContent(/Seats \d+ · Open 3\b/);
    // CMSC351 is low on seats and tight after STAT400: flagged calmly, and
    // the row says what's wrong in words, not just an icon. "Open 3" is the
    // seat words' job, so it isn't repeated.
    expect(
      await within(row).findByText(/^Tight connection from/),
    ).toHaveTextContent("Tight connection from STAT400");
    expect(row).not.toHaveTextContent(/seats left/);
    expect(within(row).getByText(/^Tight connection from/)).toHaveClass(
      "text-warn",
    );
    // Color dot opens the palette.
    expect(
      screen.getByRole("button", { name: "CMSC351 color: Violet" }),
    ).toBeInTheDocument();
  });

  it("says which plan is main, and on a draft offers to make it main", async () => {
    const { user } = await renderPlanTab([panels], "courses");
    // Schedule A, the first tab, is main: its title says so, and no line.
    expect(
      await screen.findByRole("heading", { name: "Schedule A Main schedule" }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("draft-line")).toBeNull();

    const planB = useWorkspace
      .getState()
      .plans.find((p) => p.termId === TEST_TERM_ID && p.name !== "Schedule A");
    if (!planB) throw new Error("no second plan");
    act(() => useWorkspace.getState().activatePlan(TEST_TERM_ID, planB.id));
    expect(
      await screen.findByRole("heading", { name: `${planB.name} Draft` }),
    ).toBeInTheDocument();
    const line = screen.getByTestId("draft-line");
    expect(line).toHaveTextContent(
      /^Your main schedule for Spring 2027 is Schedule A\. Make main schedule$/,
    );
    await user.click(
      within(line).getByRole("button", { name: "Make main schedule" }),
    );
    expect(useWorkspace.getState().mainPlans).toEqual({
      [TEST_TERM_ID]: planB.id,
    });
    expect(track).toHaveBeenCalledWith("plan_made_main", { via: "panel" });
    expect(
      await screen.findByRole("heading", {
        name: `${planB.name} Main schedule`,
      }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("draft-line")).toBeNull();

    // The line's link opens the main schedule.
    act(() => useWorkspace.getState().undo());
    await user.click(
      within(await screen.findByTestId("draft-line")).getByRole("button", {
        name: "Schedule A",
      }),
    );
    expect(openPlanNow()?.name).toBe("Schedule A");
  });

  it("colors a row's problem words by severity: not enough time is an error", async () => {
    await renderPlanTab([panels], "courses");
    // Five extra minutes turn STAT400 → CMSC351's tight 8-minute walk in a
    // 10-minute gap into not enough time, which the top bar counts as an error.
    act(() => useWorkspace.getState().setTravel({ extraMinutes: 5 }));
    const row = await screen.findByTestId("course-row-CMSC351");
    const words = await within(row).findByText(/^Not enough time after/);
    expect(words).toHaveClass("text-error");
    expect(words).not.toHaveClass("text-warn");
  });

  it("says a row's problems in whole phrases on one line, with no tooltip to cover the next one", async () => {
    await renderPlanTab([panels], "courses");
    const row = await screen.findByTestId("course-row-STAT400");
    const words = await within(row).findByText(/^Tight connection to/);
    // A phrase is whole or out of sight, never cut short by an ellipsis
    // (review round 6: a tooltip saying the rest hid the row under it),
    // and never broken across lines (review round 10).
    const phrase = words.closest("[data-phrase]");
    expect(phrase).toHaveClass("whitespace-nowrap");
    const line = words.closest("[data-problem-line]");
    expect(line).not.toBeNull();
    expect(line).not.toHaveClass("truncate");
    expect(line?.className).not.toMatch(/line-clamp/);
    expect(row.closest("[data-tooltip]")).toBeNull();
    expect(row).not.toHaveAttribute("data-tooltip");
  });

  it("gives only a row with a problem the line for it", async () => {
    await renderPlanTab([panels], "courses");
    const list = await screen.findByRole("list", { name: /^Courses in/ });
    await within(list).findByText(/^Tight connection to/);
    const withLine = within(list)
      .getAllByRole("listitem")
      .filter((row) => row.querySelector("[data-problem-line]"))
      .map((row) => row.querySelector(".ident")?.textContent);
    expect(withLine).toEqual(["CMSC351", "CMSC330", "STAT400", "ENGL393"]);
  });

  it("keeps the keyboard in the list when a row's menu removes or bookmarks it", async () => {
    const { user } = await renderPlanTab([panels], "courses");
    await screen.findByTestId("course-row-CMSC351");
    const more = (code: string) =>
      screen.findByRole("button", { name: `Actions for ${code}` });
    const choose = async (code: string, name: string) => {
      (await more(code)).focus();
      await user.keyboard("{Enter}");
      (await screen.findByRole("menuitem", { name })).focus();
      await user.keyboard("{Enter}");
      // The few frames it holds focus for, unless something's pressed.
      await new Promise((done) => setTimeout(done, 150));
    };
    // The next row's, not the top of the page.
    await choose("STAT400", "Remove");
    await waitFor(async () => expect(await more("ENGL393")).toHaveFocus());
    // Its own, where it went.
    await choose("CMSC330", "Bookmark instead");
    await waitFor(async () => expect(await more("CMSC330")).toHaveFocus());
    // Nothing after the last one: the one before.
    await choose("PHIL140", "Remove");
    await waitFor(async () => expect(await more("MUSC130")).toHaveFocus());
    for (const code of ["CMSC351", "ENGL393", "ECON200", "CMSC330", "MUSC130"])
      await choose(code, "Remove");
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Add a course" }),
      ).toHaveFocus(),
    );
  });

  it("lists bookmarked courses; clicking one opens its details", async () => {
    const { user } = await renderPlanTab([panels], "courses");
    const saved = await screen.findByRole("list", { name: "Bookmarked" });
    const musc = within(saved).getByRole("button", { name: /^MUSC130/ });
    expect(musc).toHaveTextContent("Survey of Western Music Literature");
    await user.click(musc);
    expect(currentView().drill).toEqual({
      kind: "course",
      courseCode: "MUSC130",
    });
  });

  it("opens a bookmarked course to pick a section, and never picks one", async () => {
    const { user } = await renderPlanTab([panels], "courses");
    const saved = await screen.findByRole("list", { name: "Bookmarked" });
    // Its row and its ⋯: nothing on it adds a section for you.
    expect(within(saved).queryByRole("button", { name: /^Add/ })).toBeNull();
    await user.click(
      await within(saved).findByRole("button", { name: /^MUSC130/ }),
    );
    expect(currentView().drill).toEqual({
      kind: "course",
      courseCode: "MUSC130",
    });
    expect(
      openPlanNow()?.courses.find((c) => c.courseCode === "MUSC130")
        ?.sectionCode,
    ).toBeNull();
  });

  it("renames the schedule in its heading, from the header's menu", async () => {
    const { user, sidebar } = await renderPlanTab([panels], "courses");
    await user.click(
      await screen.findByRole("button", { name: "Actions for Schedule A" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Rename" }));
    const field = await within(sidebar).findByRole("textbox");
    await waitFor(() => expect(field).toHaveFocus());
    await user.clear(field);
    await user.type(field, "Light week{Enter}");
    expect(openPlanNow()?.name).toBe("Light week");
    expect(
      await within(sidebar).findByRole("heading", { name: /^Light week/ }),
    ).toBeVisible();
    // The field is gone: focus goes back to the menu it came from.
    expect(
      screen.getByRole("button", { name: "Actions for Light week" }),
    ).toHaveFocus();
  });

  it("says Watching, with a filled bell, on a section with a seat watch", async () => {
    const { queryClient } = await renderPlanTab([panels], "courses");
    const row = await screen.findByTestId("course-row-CMSC351");
    expect(within(row).queryByText("Watching")).toBeNull();
    act(() =>
      watching(
        queryClient,
        aMeUser(),
        aSeatWatch({ termId: TEST_TERM_ID, sectionKey: "CMSC351-0301" }),
      ),
    );
    expect(
      await within(row).findByTestId("watching-CMSC351-0301"),
    ).toHaveTextContent("Watching");
  });

  it("clicking a course opens its details", async () => {
    const { user } = await renderPlanTab([panels], "courses");
    await user.click(await screen.findByTestId("course-row-ECON200"));
    expect(currentView().drill).toEqual({
      kind: "course",
      courseCode: "ECON200",
    });
  });

  it("removes a course from its menu, and undo brings it back", async () => {
    const { user } = await renderPlanTab([panels], "courses");
    await user.click(
      await screen.findByRole("button", { name: "Actions for ENGL393" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Remove" }));
    expect(openPlanNow()?.courses.some((c) => c.courseCode === "ENGL393")).toBe(
      false,
    );
    expect(
      await screen.findByText("Removed ENGL393 from Schedule A"),
    ).toBeVisible();
    expect(track).toHaveBeenCalledWith("course_removed", { via: "menu" });

    await user.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() =>
      expect(screen.getByTestId("course-row-ENGL393")).toBeInTheDocument(),
    );
  });

  it("removes a course where the browser has no checkVisibility", async () => {
    const { user } = await renderPlanTab([panels], "courses");
    const { checkVisibility } = Element.prototype;
    // Safari before 17.4.
    Reflect.deleteProperty(Element.prototype, "checkVisibility");
    try {
      await user.click(
        await screen.findByRole("button", { name: "Actions for STAT400" }),
      );
      await user.click(await screen.findByRole("menuitem", { name: "Remove" }));
      await waitFor(() =>
        expect(screen.queryByTestId("course-row-STAT400")).toBeNull(),
      );
    } finally {
      Element.prototype.checkVisibility = checkVisibility;
    }
  });

  it("goes to the course's sections from its menu", async () => {
    const { user } = await renderPlanTab([panels], "courses");
    await user.click(
      await screen.findByRole("button", { name: "Actions for STAT400" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Sections" }));
    expect(currentView().drill).toEqual({
      kind: "course",
      courseCode: "STAT400",
    });
    expect(useUi.getState().sectionsRequest).toBe("STAT400");
  });

  it("titles a placed course's menu with its section, and changes its color there", async () => {
    const { user } = await renderPlanTab([panels], "courses");
    await user.click(
      await screen.findByRole("button", { name: "Actions for STAT400" }),
    );
    const menu = await screen.findByRole("menu");
    const section = openPlanNow()?.courses.find(
      (c) => c.courseCode === "STAT400",
    )?.sectionCode;
    expect(menu).toHaveAccessibleName(`STAT400 ${section}`);
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual([
      "Sections",
      "Color",
      "Bookmark instead",
      "Copy section number",
      "Remove",
    ]);
    // From the keyboard, as a submenu goes: right to open it.
    const change = within(menu).getByRole("menuitem", { name: "Color" });
    await user.keyboard("{ArrowDown}{ArrowDown}");
    await waitFor(() => expect(change).toHaveFocus());
    await user.keyboard("{ArrowRight}");
    const orange = await screen.findByRole("menuitemradio", {
      name: "Orange",
    });
    await waitFor(() =>
      expect(screen.getAllByRole("menuitemradio")[0]).toHaveFocus(),
    );
    orange.focus();
    await user.keyboard("{Enter}");
    expect(useWorkspace.getState().colors.STAT400).toBe("orange");
  });

  it("bookmarks a placed course instead, off the calendar", async () => {
    const { user } = await renderPlanTab([panels], "courses");
    await user.click(
      await screen.findByRole("button", { name: "Actions for STAT400" }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: "Bookmark instead" }),
    );
    const entry = openPlanNow()?.courses.find(
      (c) => c.courseCode === "STAT400",
    );
    expect(entry?.sectionCode).toBeNull();
    const saved = screen.getByRole("list", { name: "Bookmarked" });
    expect(within(saved).getByText("STAT400")).toBeInTheDocument();
    expect(await screen.findByText("Bookmarked STAT400")).toBeVisible();
    expect(track).toHaveBeenCalledWith("course_saved_for_later", {
      via: "menu",
    });
  });

  it("offers no bookmark hint in a shared plan, which can't bookmark", async () => {
    await renderShell({
      routes: [panels],
      sharedParam: encodeShare(aSharePayload({ sections: ["CMSC351-0101"] })),
    });
    expect(await screen.findByTestId("course-row-CMSC351")).toBeInTheDocument();
    expect(screen.queryByText("Bookmarked")).toBeNull();
    expect(screen.queryByText(/Bookmark one from its details/)).toBeNull();
  });

  describe("first visit", () => {
    it("puts the empty plan's two ways in on the canvas, and each opens its tab", async () => {
      const { user, sidebar } = await renderPlanTab([panels], "courses", {
        demo: false,
      });
      const calendar = screen.getByRole("region", { name: "Week calendar" });
      const guide = await within(calendar).findByTestId("first-visit");
      expect(
        within(guide).getByRole("heading", { name: "Schedule A is empty" }),
      ).toBeInTheDocument();
      // On the kit's card, so the week's rules don't run through its words
      // (review round 16).
      expect(guide).toHaveAttribute("data-slot", "card");
      expect(
        within(guide).getByText(
          "Search for a course, or tell Generate what you need.",
        ),
      ).toBeInTheDocument();
      // The panel says only that, in words, not "0 courses · 0 credits".
      expect(within(sidebar).getByText("No courses yet")).toBeInTheDocument();
      expect(within(sidebar).queryByTestId("first-visit")).toBeNull();
      // Neither way in twice, as a button that looks like one: the panel has
      // its quiet rows for adding, and none of the canvas's words.
      for (const name of ["Search for a course", "Generate schedules"])
        expect(within(sidebar).queryByRole("button", { name })).toBeNull();
      expect(
        within(sidebar).getByRole("button", { name: "Add a course" }),
      ).toBeVisible();
      // One filled, one outline: equally reachable, not equally loud.
      const searchButton = within(guide).getByRole("button", {
        name: "Search for a course",
      });
      const generateButton = within(guide).getByRole("button", {
        name: "Generate schedules",
      });
      expect(searchButton).toHaveAttribute("data-variant", "default");
      expect(generateButton).toHaveAttribute("data-variant", "outline");

      await user.click(searchButton);
      expect(currentView().tab).toBe("search");
      expect(useUi.getState().focusRequest?.tab).toBe("search");
      expect(track).toHaveBeenCalledWith("first_visit_path_chosen", {
        path: "build",
      });

      act(() => goTo({ tab: "courses", drill: null }));
      await user.click(
        within(await screen.findByTestId("first-visit")).getByRole("button", {
          name: "Generate schedules",
        }),
      );
      expect(currentView().tab).toBe("generate");
      expect(track).toHaveBeenCalledWith("first_visit_path_chosen", {
        path: "generate",
      });
    });

    it("steps aside while a course or a new block is open", async () => {
      await renderPlanTab([panels], "courses", { demo: false });
      await screen.findByTestId("first-visit");
      // A course with no set times: nothing of it is on the week to clear it.
      for (const drill of [
        { kind: "course", courseCode: "AGNR388" },
        { kind: "block", blockId: null },
      ] as const) {
        act(() => goTo({ tab: "courses", drill }));
        await waitFor(() =>
          expect(screen.queryByTestId("first-visit")).toBeNull(),
        );
        act(() => goTo({ tab: "courses", drill: null }));
        expect(await screen.findByTestId("first-visit")).toBeInTheDocument();
      }
    });

    it("comes back whenever the plan is empty", async () => {
      await renderPlanTab([panels], "courses");
      await screen.findByTestId("course-row-CMSC351");
      expect(screen.queryByTestId("first-visit")).toBeNull();
      act(() => {
        const plan = openPlanNow();
        if (!plan) throw new Error("no plan");
        useWorkspace.setState({
          blocks: [],
          plans: useWorkspace
            .getState()
            .plans.map((p) => (p.id === plan.id ? { ...p, courses: [] } : p)),
        });
      });
      expect(await screen.findByTestId("first-visit")).toBeInTheDocument();
    });
  });
});
