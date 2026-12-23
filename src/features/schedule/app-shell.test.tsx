import { lazyRouteComponent } from "@tanstack/react-router";
import { act, screen, waitFor, within } from "@testing-library/react";
import type { ComponentType } from "react";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { buildSearch } from "~/core/search/search";
import { aBlock, archivedFixtureTermId } from "~/fixtures";
import { useCatalog } from "~/state/catalog-store";
import { plansInTerm } from "~/state/plan-ops";
import { TEST_TERM_ID } from "~/state/testing";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import { switchSection, undo } from "./actions";
import { useDrillEntry } from "./drill-entry";
import { useFocusRequest } from "./focus-request";
import { currentView, goTo, openDrill } from "./schedule-nav";
import { type ScheduleView, useInView } from "./schedule-view";
import {
  currentPath,
  renderShell,
  type ShellRoutes,
  settle,
} from "./test-utils";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));
// What the search engine does as soon as it's loaded, and all it's loaded for.
vi.mock("~/core/search/search", async (original) => {
  const real = await original<typeof import("~/core/search/search")>();
  return { ...real, buildSearch: vi.fn(real.buildSearch) };
});

const rail = () => screen.getByRole("navigation", { name: "Sidebar tabs" });
const railTab = (name: string) => within(rail()).getByRole("button", { name });

/** A stand-in Search panel: a field, a long list, and a way to drill in. */
function FakeSearch() {
  const ref = useFocusRequest("search");
  return (
    <div>
      <h2>Search</h2>
      <input ref={ref} aria-label="Search courses" />
      <div data-testid="results" style={{ height: 100, overflow: "auto" }}>
        <button
          type="button"
          onClick={() => openDrill({ kind: "course", courseCode: "CMSC351" })}
        >
          CMSC351
        </button>
      </div>
    </div>
  );
}

function FakeDetails() {
  const entry = useDrillEntry("course");
  return <p>Details for {entry.courseCode}</p>;
}

const fakeRoutes: ShellRoutes = {
  tabs: { search: FakeSearch },
  drills: { course: FakeDetails },
};

describe("AppShell", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("labels every rail tab, in spec order", async () => {
    await renderShell();
    expect(
      within(rail())
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Courses", "Search", "Generate", "Problems", "Register"]);
  });

  it("shows a neutral skeleton for tabs without a panel yet", async () => {
    await renderShell();
    expect(screen.getByRole("heading", { name: "Courses" })).toBeVisible();
    // The open one's: a tool not opened yet is drawn ahead, unseen.
    const shown = screen
      .getAllByTestId("panel-skeleton")
      .filter((skeleton) => skeleton.checkVisibility());
    expect(shown).toHaveLength(1);
    expect(shown[0]).toBeVisible();
    expect(screen.queryByText(/coming soon/i)).toBeNull();
  });

  it("a hover on the week asks nothing about the view", async () => {
    const select = vi.fn((view: ScheduleView) => view.tab);
    function Asks() {
      return <p>On {useInView(select)}</p>;
    }
    await renderShell({ routes: { tabs: { courses: Asks } } });
    expect(await screen.findByText("On courses")).toBeVisible();
    select.mockClear();
    act(() => useUi.getState().setHoverCourse("CMSC351"));
    expect(select).not.toHaveBeenCalled();
  });

  it("switches tabs by click and by number key", async () => {
    const { user } = await renderShell();
    await user.click(railTab("Search"));
    expect(screen.getByRole("heading", { name: "Search" })).toBeVisible();

    await user.keyboard("5");
    expect(screen.getByRole("heading", { name: "Register" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Search" })).toBeNull();
  });

  it("collapses the sidebar when the open tab is clicked again", async () => {
    const { user } = await renderShell();
    const courses = railTab("Courses");
    expect(courses).toHaveAttribute("aria-pressed", "true");
    await user.click(courses);
    expect(
      screen.getByRole("complementary", { hidden: true }),
    ).not.toBeVisible();
    expect(courses).toHaveAttribute("aria-pressed", "false");

    await user.click(railTab("Generate"));
    expect(screen.getByRole("heading", { name: "Generate" })).toBeVisible();
    expect(screen.getByRole("complementary")).toBeVisible();
  });

  it("shows the shortcut in a rail tab's tooltip on focus, never on hover", async () => {
    const { user } = await renderShell();
    // Hovering the rail would cover the panel's title, so it shows nothing.
    await user.hover(railTab("Problems"));
    expect(screen.queryByRole("tooltip")).toBeNull();
    await user.unhover(railTab("Problems"));
    act(() => railTab("Problems").focus());
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip).toHaveTextContent("Problems4");
  });

  it("drills in under one Back, and Esc returns to exactly where you were", async () => {
    const { user } = await renderShell({ routes: fakeRoutes });
    await user.click(railTab("Search"));
    const field = screen.getByRole("textbox", { name: "Search courses" });
    await user.type(field, "algo");
    const results = screen.getByTestId("results");
    results.scrollTop = 40;

    await user.click(screen.getByRole("button", { name: "CMSC351" }));
    expect(
      screen.getByRole("button", { name: "Back to Search" }),
    ).toBeVisible();
    expect(
      screen.getByText("CMSC351", { selector: "[aria-current=page]" }),
    ).toBeVisible();
    expect(screen.getByText("Details for CMSC351")).toBeVisible();
    expect(
      screen.queryByRole("textbox", { name: "Search courses" }),
    ).toBeNull();

    await user.keyboard("{Escape}");
    expect(screen.queryByText("Details for CMSC351")).toBeNull();
    // The same panel, not a fresh one: text and scroll position survive.
    expect(screen.getByRole("textbox", { name: "Search courses" })).toBe(field);
    expect(field).toHaveValue("algo");
    expect(screen.getByTestId("results")).toBe(results);
    expect(results.scrollTop).toBe(40);
  });

  it("Back returns to the tab", async () => {
    const { user } = await renderShell({ routes: fakeRoutes });
    await user.click(railTab("Search"));
    await user.click(screen.getByRole("button", { name: "CMSC351" }));
    await user.click(screen.getByRole("button", { name: "Back to Search" }));
    expect(screen.getByRole("heading", { name: "Search" })).toBeVisible();
  });

  it("course to course keeps one Back, to the tab, and leaves no trail (the owner, Dec 9)", async () => {
    const { user } = await renderShell({ routes: fakeRoutes });
    await user.click(railTab("Search"));
    await user.click(screen.getByRole("button", { name: "CMSC351" }));
    act(() => openDrill({ kind: "course", courseCode: "CMSC330" }));
    expect(screen.getByText("Details for CMSC330")).toBeVisible();
    // CMSC330 took CMSC351's place: Back goes where you came from.
    expect(
      screen.queryByRole("button", { name: "Back to CMSC351" }),
    ).toBeNull();
    await user.click(screen.getByRole("button", { name: "Back to Search" }));
    expect(screen.getByRole("heading", { name: "Search" })).toBeVisible();
  });

  it("labels Back with the view history returns to, when there's one", async () => {
    const { user } = await renderShell({ routes: fakeRoutes });
    act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
    expect(
      screen.getByRole("button", { name: "Back to Courses" }),
    ).toBeVisible();
    // Back to the same view (another plan's CMSC351) just says Back.
    act(() => goTo(currentView(), { shared: { planId: "plan-b-0001" } }));
    await user.hover(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("BackEsc");
    // It's the browser's Back: the entry before, the other plan's CMSC351.
    await user.click(screen.getByRole("button", { name: "Back" }));
    await settle();
    expect(currentPath()).not.toContain("plan-b-0001");
    expect(
      screen.getByRole("button", { name: "Back to Courses" }),
    ).toBeVisible();
  });

  it("clicking the open tab while drilled in goes back before collapsing", async () => {
    const { user } = await renderShell({ routes: fakeRoutes });
    await user.click(railTab("Search"));
    await user.click(screen.getByRole("button", { name: "CMSC351" }));
    await user.click(railTab("Search"));
    expect(screen.getByRole("heading", { name: "Search" })).toBeVisible();
    await user.click(railTab("Search"));
    expect(useUi.getState().sidebarOpen).toBe(false);
  });

  it("`/` opens Search and focuses its field", async () => {
    const { user } = await renderShell({ routes: fakeRoutes });
    await user.keyboard("/");
    await waitFor(() =>
      expect(
        screen.getByRole("textbox", { name: "Search courses" }),
      ).toHaveFocus(),
    );
  });

  it("⌘K (Ctrl K off a Mac) opens Search from another tab and focuses its field", async () => {
    const { user } = await renderShell({ routes: fakeRoutes });
    await user.keyboard("4");
    expect(currentView().tab).toBe("problems");
    await user.keyboard("{Control>}k{/Control}");
    expect(currentView().tab).toBe("search");
    await waitFor(() =>
      expect(
        screen.getByRole("textbox", { name: "Search courses" }),
      ).toHaveFocus(),
    );
  });

  it("the search keys select what's in the field, so typing replaces it; a click doesn't", async () => {
    const { user } = await renderShell({ routes: fakeRoutes });
    await user.click(railTab("Search"));
    const field = screen.getByRole<HTMLInputElement>("textbox", {
      name: "Search courses",
    });
    await user.type(field, "cmsc351");
    // From the field itself, where ⌘K types nothing.
    await user.keyboard("{Control>}k{/Control}");
    await user.keyboard("stat4");
    expect(field).toHaveValue("stat4");
    // `/`, from outside it.
    await user.keyboard("{Escape}");
    expect(field).not.toHaveFocus();
    await user.keyboard("/");
    await waitFor(() => expect(field).toHaveFocus());
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 5]);
    await user.keyboard("math");
    expect(field).toHaveValue("math");
    // The rail's button focuses it too, with nothing selected.
    await user.click(railTab("Courses"));
    await user.click(railTab("Search"));
    await waitFor(() => expect(field).toHaveFocus());
    expect(field.selectionStart).toBe(field.selectionEnd);
  });

  describe("Esc in Search's empty field, opened by its key", () => {
    const FakeCourses = () => <button type="button">Row STAT400</button>;
    const routes: ShellRoutes = {
      tabs: { ...fakeRoutes.tabs, courses: FakeCourses },
      drills: fakeRoutes.drills,
    };
    const field = () =>
      screen.findByRole("textbox", { name: "Search courses" });
    async function search(user: { keyboard: (keys: string) => Promise<void> }) {
      await user.keyboard("{Control>}k{/Control}");
      const box = await field();
      await waitFor(() => expect(box).toHaveFocus());
      return box;
    }

    it("goes back to the row it was pressed on, in its own panel", async () => {
      const { user } = await renderShell({ routes });
      const row = screen.getByRole("button", { name: "Row STAT400" });
      act(() => row.focus());
      await search(user);
      expect(row.closest("[inert]")).not.toBeNull();
      await user.keyboard("{Escape}");
      await waitFor(() => expect(row).toHaveFocus());
      expect(currentView().tab).toBe("courses");
      // It was the browser's Back: Search is ahead, not behind.
      await settle();
      expect(currentPath()).toBe("/schedule/courses");
    });

    it("goes back to a result it was pressed on, and Search stays", async () => {
      const { user } = await renderShell({ routes });
      await user.click(railTab("Search"));
      const result = screen.getByRole("button", { name: "CMSC351" });
      act(() => result.focus());
      await search(user);
      await user.keyboard("{Escape}");
      expect(result).toHaveFocus();
      expect(currentView().tab).toBe("search");
    });

    it("goes back to a course's details", async () => {
      const { user } = await renderShell({ routes });
      // Search is already drawn: its field takes focus as the details close.
      await user.click(railTab("Search"));
      await user.click(railTab("Courses"));
      act(() => screen.getByRole("button", { name: "Row STAT400" }).focus());
      act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
      await settle();
      const details = screen.getByRole("region", { name: "CMSC351" });
      expect(details).toHaveFocus();
      await search(user);
      await user.keyboard("{Escape}");
      await waitFor(() =>
        expect(screen.getByRole("region", { name: "CMSC351" })).toHaveFocus(),
      );
      expect(screen.getByText("Details for CMSC351")).toBeVisible();
    });

    it("closes the sidebar again if it was closed", async () => {
      const { user } = await renderShell({ routes });
      await user.click(railTab("Courses"));
      expect(useUi.getState().sidebarOpen).toBe(false);
      await search(user);
      await user.keyboard("{Escape}");
      await waitFor(() => expect(railTab("Courses")).toHaveFocus());
      expect(useUi.getState().sidebarOpen).toBe(false);
      expect(currentView().tab).toBe("courses");
    });

    it("closes the sidebar again when Search was the tab it was closed on", async () => {
      const { user } = await renderShell({ routes });
      await user.click(railTab("Search"));
      await user.click(railTab("Search"));
      expect(useUi.getState().sidebarOpen).toBe(false);
      act(() => railTab("Courses").focus());
      await search(user);
      expect(useUi.getState().sidebarOpen).toBe(true);
      await user.keyboard("{Escape}");
      expect(railTab("Courses")).toHaveFocus();
      expect(useUi.getState().sidebarOpen).toBe(false);
      expect(currentView().tab).toBe("search");
    });

    it("tries again when the way back never landed", async () => {
      const { user, router } = await renderShell({ routes });
      const row = screen.getByRole("button", { name: "Row STAT400" });
      act(() => row.focus());
      const box = await search(user);
      const back = vi.spyOn(router.history, "back");
      back.mockImplementationOnce(() => {});
      await user.keyboard("{Escape}{Escape}");
      expect(back).toHaveBeenCalledOnce();
      expect(box).toHaveFocus();
      const later = performance.now() + 1_001;
      vi.spyOn(performance, "now").mockReturnValue(later);
      await user.keyboard("{Escape}");
      vi.mocked(performance.now).mockRestore();
      await waitFor(() => expect(row).toHaveFocus());
      expect(currentView().tab).toBe("courses");
    });

    it("goes to Search's tab when nothing had focus, or you've been elsewhere since", async () => {
      const { user } = await renderShell({ routes });
      await search(user);
      await user.keyboard("{Escape}");
      expect(railTab("Search")).toHaveFocus();
      expect(currentView().tab).toBe("search");

      await user.click(railTab("Courses"));
      act(() => screen.getByRole("button", { name: "Row STAT400" }).focus());
      await search(user);
      await user.click(railTab("Generate"));
      await user.click(railTab("Search"));
      expect(await field()).toHaveFocus();
      await user.keyboard("{Escape}");
      expect(railTab("Search")).toHaveFocus();
    });

    it("stays in Search, on its tab, with something typed", async () => {
      const { user } = await renderShell({ routes });
      act(() => screen.getByRole("button", { name: "Row STAT400" }).focus());
      await search(user);
      await user.keyboard("algo{Escape}");
      expect(railTab("Search")).toHaveFocus();
      expect(currentView().tab).toBe("search");
    });
  });

  it("a term keeps a schedule to show after undoing an edit made before it was opened", async () => {
    await renderShell();
    const store = useWorkspace.getState;
    const named = () => screen.findByRole("button", { name: "Schedule A" });
    await named();
    act(() =>
      store().commit("Added Gym", (w) => ({
        ...w,
        blocks: [...w.blocks, aBlock({ termId: TEST_TERM_ID })],
      })),
    );
    // A first visit gives the term its empty schedule, outside history.
    act(() => useUi.getState().setLastTermId(archivedFixtureTermId));
    await waitFor(() =>
      expect(plansInTerm(store().plans, archivedFixtureTermId)).toHaveLength(1),
    );

    act(() => void undo("shortcut"));

    expect(store().blocks).toEqual([]);
    expect(plansInTerm(store().plans, archivedFixtureTermId)).toHaveLength(1);
    expect(await named()).toBeVisible();
  });

  it("shortcuts don't fire while typing in a field", async () => {
    const { user } = await renderShell({ routes: fakeRoutes });
    await user.click(railTab("Search"));
    const field = screen.getByRole("textbox", { name: "Search courses" });
    await user.type(field, "3/5");
    expect(field).toHaveValue("3/5");
    expect(currentView().tab).toBe("search");

    // Esc leaves the field first, then shortcuts work again.
    await user.keyboard("{Escape}");
    expect(field).not.toHaveFocus();
    await user.keyboard("4");
    expect(currentView().tab).toBe("problems");
  });

  it("the problem count opens Problems", async () => {
    const { user } = await renderShell();
    // An empty plan's slot is never blank: its quiet check, which opens
    // Problems too (the owner, review round 14).
    expect(
      await screen.findByRole("button", { name: "No problems" }),
    ).toBeVisible();
    await act(async () => {
      await switchSection("CMSC131", "0101", "list");
    });
    await user.click(await screen.findByRole("button", { name: /problems?$/ }));
    expect(screen.getByRole("heading", { name: "Problems" })).toBeVisible();
  });

  it("the problem count says its words from 1280px and its number below, by CSS alone", async () => {
    await renderShell();
    await act(async () => {
      await switchSection("CMSC131", "0101", "list");
    });
    const count = await screen.findByRole("button", { name: /problems?$/ });
    // By the window's width, so the first paint has it. The words are its
    // name at every width. The button can be named before its words draw.
    const words = await waitFor(() => {
      const span = Array.from(count.querySelectorAll("span")).find((s) =>
        /problem/.test(s.textContent ?? ""),
      );
      expect(span).toBeDefined();
      return span as HTMLSpanElement;
    });
    expect(words).toHaveClass("max-xl:hidden");
    for (const span of count.querySelectorAll("span"))
      if (/^\d+$/.test(span.textContent ?? ""))
        expect(span).toHaveClass("xl:hidden");
  });
});

describe("Tabs whose route loads on first use", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  type PanelModule = { Panel: ComponentType };

  it("starts loading its route on hover and shows the skeleton until the panel arrives", async () => {
    let arrive: (m: PanelModule) => void = () => {};
    const importer = vi.fn(
      () => new Promise<PanelModule>((resolve) => (arrive = resolve)),
    );
    const { user } = await renderShell({
      routes: { tabs: { register: lazyRouteComponent(importer, "Panel") } },
      termLoading: true,
    });
    // The week's own data comes first.
    expect(importer).not.toHaveBeenCalled();

    await user.hover(railTab("Register"));
    expect(importer).toHaveBeenCalledTimes(1);
    await user.click(railTab("Register"));
    // The skeleton, under the tab's name.
    const skeleton = screen.getByRole("heading", { name: "Register" });
    expect(skeleton.closest("[data-testid=panel-skeleton]")).toBeVisible();

    await act(async () => arrive({ Panel: () => <h2>Register panel</h2> }));
    expect(
      await screen.findByRole("heading", { name: "Register panel" }),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Register" })).toBeNull();
    expect(importer).toHaveBeenCalledTimes(1);
  });

  it("loads every tool's route by itself once the term is in, and shows none of it", async () => {
    const importer = vi.fn(async () => ({ Panel: () => <h2>Registering</h2> }));
    const { user } = await renderShell({
      routes: { tabs: { register: lazyRouteComponent(importer, "Panel") } },
    });
    await waitFor(() => expect(importer).toHaveBeenCalledTimes(1));
    // And Search's index, for its first letter.
    await waitFor(() => expect(buildSearch).toHaveBeenCalled());
    await settle();
    expect(screen.queryByRole("heading", { name: "Registering" })).toBeNull();
    await user.click(railTab("Register"));
    expect(screen.getByRole("heading", { name: "Registering" })).toBeVisible();
    expect(importer).toHaveBeenCalledTimes(1);
  });

  it("waits for a tap where the browser saves data", async () => {
    const connection = { configurable: true, value: { saveData: true } };
    Object.defineProperty(navigator, "connection", connection);
    onTestFinished(() => {
      Reflect.deleteProperty(navigator, "connection");
    });
    vi.mocked(buildSearch).mockClear();
    const importer = vi.fn(async () => ({ Panel: () => <h2>Registering</h2> }));
    const { user } = await renderShell({
      routes: { tabs: { register: lazyRouteComponent(importer, "Panel") } },
    });
    await waitFor(() =>
      expect(useCatalog.getState().byTerm[TEST_TERM_ID]?.settled).toBe(true),
    );
    await settle();
    expect(importer).not.toHaveBeenCalled();
    expect(buildSearch).not.toHaveBeenCalled();
    await user.click(railTab("Register"));
    expect(
      await screen.findByRole("heading", { name: "Registering" }),
    ).toBeVisible();
  });

  for (const [how, importer] of [
    [
      "the import fails",
      () =>
        Promise.reject(
          new TypeError(
            "Failed to fetch dynamically imported module: /assets/schedule.register.js",
          ),
        ),
    ],
    [
      // What Vite's loader does once load-recovery has taken the error.
      "the import resolves to nothing",
      () => Promise.resolve(undefined as unknown as PanelModule),
    ],
  ] as const)
    it(`says so in the panel, not the whole page, when one can't load (${how})`, async () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      const { user } = await renderShell({
        routes: {
          tabs: {
            register: lazyRouteComponent<PanelModule, "Panel">(
              importer,
              "Panel",
            ),
          },
        },
      });
      await user.click(railTab("Register"));
      // The kit's inline error: a quiet status in the panel, never an alert.
      const words = await screen.findByText(
        "Couldn't load Register. Check your connection, then reload. Your schedules and plans are saved.",
      );
      expect(words.closest("[role=status]")).not.toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.getByRole("button", { name: "Reload" })).toBeVisible();
      expect(rail()).toBeVisible();
      error.mockRestore();
    });
});
