import { act, screen, within } from "@testing-library/react";
import { useEffect, useRef } from "react";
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
import { useInView } from "./schedule-view";
import { renderShell, settle, showTab } from "./test-utils";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

// The phone's tool strip (docs/PRODUCT-MODEL.md §2.3): the drawer's header
// is the rail turned sideways, every tool a button and the one you're on a
// named pill. Choosing a tool is a tab, not a push: the drawer stays where
// it is, or rises from peek to show it. A drill-in's Back row takes the
// strip's place, and Back puts the drawer back where opening it moved it from.

// The shell loads the drawer when a phone needs it: here it's in by then.
beforeAll(() => import("./mobile-drawer"));

let media: ReturnType<typeof vi.spyOn>;
/** A finger's phone, not a phone-sized window with a mouse. */
let coarse = false;
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  coarse = false;
  media = vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches:
          query === MOBILE_QUERY || (coarse && query === "(pointer: coarse)"),
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
});
afterEach(() => media.mockRestore());

/**
 * Search's field, focused in the commit that opens its tool: the order a
 * slow phone sees when the real panel answers the card's focus request.
 */
function FieldThatFocusesAsItOpens() {
  const tab = useInView((view) => view.tab);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (tab === "search") ref.current?.focus();
  }, [tab]);
  return <input ref={ref} type="search" aria-label="Search courses" />;
}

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

  it("arrives with the results showing on a link to a search", async () => {
    await renderShell({ path: "/schedule/search?q=cmsc" });
    await settle();
    expect(snap()).toBe("half");
  });

  it("arrives with the results showing on a link to a filter", async () => {
    await renderShell({ path: "/schedule/search?gened=DSHU" });
    await settle();
    expect(snap()).toBe("half");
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

  it("says at rest that a linked course isn't in the term", async () => {
    await renderShell({ path: "/schedule/course/HNUH278A" });
    await settle();
    expect(snap()).toBe("peek");
    expect(
      await screen.findByText(/Not offered this term/),
    ).toBeInTheDocument();
  });

  it("says at rest that a linked course has no sections", async () => {
    // An empty week and the course's code would be all the link shows.
    await renderShell({ path: "/schedule/course/ANTH358A" });
    await settle();
    expect(snap()).toBe("peek");
    expect(
      await screen.findByText(/No sections this term/),
    ).toBeInTheDocument();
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

  it("lands where it says when Search's field raises it as the tool opens", async () => {
    // The empty card's "Search for a course" opens the tab and asks for its
    // field. On a slow phone the field takes focus in the commit that opens
    // the tab, before the drawer's own effect sees the move: the focus
    // raises it to full at once (a finger's keyboard is coming), and the
    // move mustn't then bring it back to half under that raise. Its
    // position, its snap and the store agree, at full.
    coarse = true;
    await renderShell({
      path: "/schedule/search",
      routes: { tabs: { search: FieldThatFocusesAsItOpens } },
    });
    await settle();
    showTab("courses");
    await settle();
    act(() => {
      (document.activeElement as HTMLElement | null)?.blur();
      useUi.getState().setDrawerSnap("peek");
    });
    await settle();
    const button = await screen.findByRole("button", {
      name: "Search for a course",
    });
    act(() => button.click());
    await settle();
    await act(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    const popup = document.querySelector<HTMLElement>(
      "[data-workbench-drawer]",
    );
    expect(screen.getByRole("searchbox")).toHaveFocus();
    expect(snap()).toBe("full");
    expect(popup).toHaveAttribute("data-snap", "full");
    // A raise's inline position is gone once the snap has landed.
    expect(popup?.style.transform).toBe("");
  });
});
