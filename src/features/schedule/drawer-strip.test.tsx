import { act, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOBILE_QUERY } from "~/hooks/use-media-query";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import { switchSection } from "./actions";
import { closeToTab, currentView, openDrill } from "./schedule-nav";
import { renderShell, settle } from "./test-utils";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

// The phone's courses sheet (docs/design/hybrid.md §2): the drawer's strip
// names the tool you're in and opens the Tools menu; a tool is a pushed
// page (full, the tab bar stepped aside), Courses rests at half, and a
// course read over a tool comes down to half, over the calendar.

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
  it("names the tool and lists every one in the Tools menu", async () => {
    const { user } = await renderShell();
    const strip = await tools();
    await user.click(
      within(strip).getByRole("button", { name: "Courses. Choose a tool" }),
    );
    const menu = await screen.findByRole("menu");
    const items = within(menu).getAllByRole("menuitemradio");
    expect(items.map((i) => i.textContent)).toEqual([
      "Courses",
      "Search",
      "Problems",
      "Travel",
      "Blocks",
      "Generate",
      "Register",
    ]);
    expect(
      within(menu).getByRole("menuitemradio", { name: "Courses" }),
    ).toHaveAttribute("aria-checked", "true");
  });

  it("opens a tool as a pushed page, and Back returns to Courses at half", async () => {
    const { user } = await renderShell();
    const strip = await tools();
    await user.click(within(strip).getByRole("button", { name: "Search" }));
    expect(currentView().tab).toBe("search");
    expect(snap()).toBe("full");
    await user.click(
      within(await tools()).getByRole("button", { name: "Back to Courses" }),
    );
    expect(currentView().tab).toBe("courses");
    expect(snap()).toBe("half");
  });

  it("brings a course read over a tool down to half, and back to the tool's page", async () => {
    const { user } = await renderShell();
    await user.click(
      within(await tools()).getByRole("button", { name: "Search" }),
    );
    expect(snap()).toBe("full");
    act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
    await settle();
    expect(currentView().drill?.kind).toBe("course");
    expect(snap()).toBe("half");
    act(() => closeToTab());
    await settle();
    expect(currentView()).toMatchObject({ tab: "search", drill: null });
    expect(snap()).toBe("full");
  });

  it("keeps Undo and Redo in the Tools menu, naming the change", async () => {
    const { user } = await renderShell();
    const menu = async () => {
      await user.click(
        within(await tools()).getByRole("button", { name: /Choose a tool$/ }),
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
