import { act, screen, within } from "@testing-library/react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { CoursesPanel } from "~/features/courses/courses-panel";
import { MOBILE_QUERY } from "~/hooks/use-media-query";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import { openTab, switchSection } from "./actions";
import { closeToTab, currentView, goBack, openDrill } from "./schedule-nav";
import { renderShell, settle } from "./test-utils";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

// The phone's tool strip (docs/PRODUCT-MODEL.md §2.3): the drawer's header
// is the rail turned sideways, every tool a button and the one you're on a
// named pill. Choosing a tool is a tab, not a push: the drawer stays where
// it is, or rises from peek to show it. A drill-in's Back row takes the
// strip's place, and Back puts the drawer back where opening it moved it from.

// The shell loads the drawer when a phone needs it: here it's in by then.
beforeAll(() => import("./mobile-drawer"));

let media: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  media = vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches: query === MOBILE_QUERY,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
});
afterEach(() => media.mockRestore());

const tools = () => screen.findByRole("navigation", { name: "Tools" });
const snap = () => useUi.getState().drawerSnap;

describe("a phone's schedule strip", () => {
  it("rests at peek on a first visit, its way in on the canvas", async () => {
    await renderShell({ path: "/schedule" });
    expect(await screen.findByTestId("first-visit")).toBeInTheDocument();
    await settle();
    expect(snap()).toBe("peek");
  });

  it("arrives at peek, wherever the drawer was", async () => {
    act(() => useUi.getState().setDrawerSnap("full"));
    await renderShell({ path: "/schedule/search" });
    await settle();
    expect(snap()).toBe("peek");
    expect(screen.queryByRole("navigation", { name: "Tools" })).toBeNull();
    expect(
      screen.getByRole("button", { name: /^Search\. Raise the panel$/ }),
    ).toBeVisible();
  });

  it("arrives at peek on a plain /schedule that reopens the saved course", async () => {
    const { router } = await renderShell({ path: "/schedule" });
    await settle();
    expect(snap()).toBe("peek");
    // The saved course comes once local state has loaded, after the drawer.
    act(() =>
      useUi.setState({
        restored: true,
        lastTab: "search",
        lastDrill: { kind: "course", courseCode: "CMSC351" },
      }),
    );
    await settle();
    expect(currentView().drill).toMatchObject({ courseCode: "CMSC351" });
    expect(snap()).toBe("peek");
    // A move from there still raises it, and Back puts it back.
    act(() => openTab("generate", "shortcut"));
    await settle();
    expect(snap()).toBe("half");
    act(() => router.history.back());
    await settle();
    expect(currentView().drill).toMatchObject({ courseCode: "CMSC351" });
    expect(snap()).toBe("peek");
  });

  it("arrives at peek on a link straight to a course", async () => {
    act(() => useUi.getState().setDrawerSnap("full"));
    await renderShell({ path: "/schedule/course/CMSC351" });
    await settle();
    expect(currentView().drill).toMatchObject({ courseCode: "CMSC351" });
    expect(snap()).toBe("peek");
  });

  it("shows the tools, the one you're on pressed", async () => {
    await renderShell();
    // The first visit rests at peek: raise it to see the strip.
    act(() => useUi.getState().setDrawerSnap("half"));
    const strip = await tools();
    const buttons = within(strip).getAllByRole("button");
    expect(
      buttons.map((b) => b.getAttribute("aria-label") ?? b.textContent),
    ).toMatchInlineSnapshot(`
      [
        "Courses",
        "Search",
        "Generate",
        "Problems",
        "Register",
      ]
    `);
    expect(
      within(strip).getByRole("button", { name: "Courses" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      within(strip).getByRole("button", { name: "Search" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("moves between tools where the drawer is, and raises it from peek", async () => {
    const { user } = await renderShell();
    act(() => useUi.getState().setDrawerSnap("full"));
    await user.click(
      within(await tools()).getByRole("button", { name: "Search" }),
    );
    expect(currentView().tab).toBe("search");
    expect(snap()).toBe("full");
    act(() => useUi.getState().setDrawerSnap("half"));
    await user.click(
      within(await tools()).getByRole("button", { name: /^Problems/ }),
    );
    expect(currentView().tab).toBe("problems");
    expect(snap()).toBe("half");
    act(() => useUi.getState().setDrawerSnap("peek"));
    act(() => openTab("generate", "shortcut"));
    await settle();
    expect(currentView().tab).toBe("generate");
    expect(snap()).toBe("half");
    // The one it's on already, too.
    act(() => useUi.getState().setDrawerSnap("peek"));
    act(() => openTab("generate", "shortcut"));
    expect(snap()).toBe("half");
  });

  it("gives a drill-in one header row, and brings a course down to half", async () => {
    await renderShell();
    act(() => useUi.getState().setDrawerSnap("full"));
    act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
    await settle();
    expect(currentView().drill?.kind).toBe("course");
    // Read on the calendar: the drawer comes down so the week shows.
    expect(snap()).toBe("half");
    // Back and the course's name, in place of the strip, not under it.
    expect(screen.queryByRole("navigation", { name: "Tools" })).toBeNull();
    act(() => closeToTab());
    await settle();
    expect(currentView()).toMatchObject({ tab: "courses", drill: null });
    expect(await tools()).toBeVisible();
    expect(snap()).toBe("half");
  });

  it("puts a resting drawer back when what raised it is closed", async () => {
    const { user } = await renderShell();
    const open = async (courseCode: string) => {
      act(() => openDrill({ kind: "course", courseCode }));
      await settle();
      expect(snap()).toBe("half");
    };
    // By its own Back.
    await open("CMSC351");
    await user.click(screen.getByRole("button", { name: "Back to Courses" }));
    await settle();
    expect(currentView().drill).toBeNull();
    expect(snap()).toBe("peek");
    // Esc's, and the browser's.
    await open("CMSC351");
    act(() => {
      goBack();
    });
    await settle();
    expect(snap()).toBe("peek");
    // Raised by hand meanwhile: that was the course's height, and the
    // week comes back at its own.
    await open("CMSC351");
    await user.click(screen.getByRole("button", { name: "Raise the panel" }));
    expect(snap()).toBe("full");
    act(() => {
      goBack();
    });
    await settle();
    expect(currentView().drill).toBeNull();
    expect(snap()).toBe("peek");
  });

  it("keeps Undo and Redo in the schedule's menu, naming the change", async () => {
    const { user } = await renderShell({
      routes: { tabs: { courses: CoursesPanel } },
    });
    // The first visit rests at peek: raise it to see the panel.
    act(() => useUi.getState().setDrawerSnap("half"));
    const menu = async () => {
      await user.click(
        await screen.findByRole("button", { name: /^Actions for / }),
      );
      return screen.findByRole("menu");
    };
    // Nothing yet: both there, and neither does anything.
    let open = await menu();
    expect(
      within(open).getByRole("menuitem", { name: /^Undo/ }),
    ).toHaveAttribute("aria-disabled", "true");
    await user.keyboard("{Escape}");

    await act(async () => {
      await switchSection("CMSC131", "0101", "list");
    });
    const placed = () =>
      useWorkspace
        .getState()
        .plans.flatMap((p) => p.courses)
        .find((c) => c.courseCode === "CMSC131")?.sectionCode ?? null;
    expect(placed()).toBe("0101");
    open = await menu();
    const undoItem = within(open).getByRole("menuitem", { name: /^Undo/ });
    expect(undoItem).not.toHaveAttribute("aria-disabled", "true");
    await user.click(undoItem);
    expect(placed()).toBeNull();

    open = await menu();
    await user.click(within(open).getByRole("menuitem", { name: /^Redo/ }));
    expect(placed()).toBe("0101");
  });
});
