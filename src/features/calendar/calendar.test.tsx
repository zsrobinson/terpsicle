import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildCatalogIndex } from "~/core/catalog/catalog-index";
import { plansInTerm } from "~/core/plans";
import { switchSection } from "~/features/schedule/actions";
import {
  closeDrill,
  currentView,
  goTo,
  openDrill,
} from "~/features/schedule/schedule-nav";
import { renderShell } from "~/features/schedule/test-utils";
import { useSearchStore } from "~/features/search/search-store";
import {
  aCourse,
  aSection,
  demoBlocks,
  demoCourseColors,
  demoPlan,
  demoPlanB,
  demoPlans,
  fixtureTermId,
} from "~/fixtures";
import { MOBILE_QUERY } from "~/hooks/use-media-query";
import { useCatalog } from "~/state/catalog-store";
import { loadCampus } from "~/state/testing";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import { useRemovedInPlace } from "./removed-in-place";
// A phone fetches it on arrival; here it's in before the first test.
import "~/features/schedule/mobile-drawer";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

/** The shell with the fixtures' demo plan open and its term loaded. */
async function renderDemo() {
  const view = await renderShell();
  await loadDemo(view);
  const calendar = screen.getByRole("region", { name: "Week calendar" });
  await within(calendar).findAllByRole("button", { name: /^CMSC351 0301/ });
  return { ...view, calendar };
}

async function loadDemo(view: Awaited<ReturnType<typeof renderShell>>) {
  await act(async () => {
    useWorkspace.setState({
      plans: [...demoPlans],
      blocks: [...demoBlocks],
      colors: Object.fromEntries(
        demoCourseColors.map((c) => [c.courseCode, c.color]),
      ),
      activePlanByTerm: { [fixtureTermId]: demoPlan.id },
    });
    await useCatalog.getState().ensureTerm(fixtureTermId);
    await loadCampus(view.queryClient);
  });
}

const placedSection = (courseCode: string) =>
  plansInTerm(useWorkspace.getState(), fixtureTermId)
    .find((p) => p.id === demoPlan.id)
    ?.courses.find((c) => c.courseCode === courseCode)?.sectionCode;

describe("calendar", () => {
  beforeEach(() => {
    localStorage.clear();
    useRemovedInPlace.setState({ removed: null });
  });

  it("draws the plan's classes with code, time and room, and blocks", async () => {
    const { calendar } = await renderDemo();
    const cmsc351 = within(calendar).getAllByRole("button", {
      name: /^CMSC351 0301, \w+day 11am to 11:50am, CSI 1115$/,
    });
    expect(cmsc351).toHaveLength(3);
    expect(
      within(calendar).getByRole("button", {
        name: /^Work, \w+day 1pm to 4pm$/,
      }),
    ).toBeInTheDocument();
    // Discussions and labs are labeled.
    expect(
      within(calendar).getByRole("button", {
        name: /^CMSC330 \d{4} discussion/,
      }),
    ).toBeInTheDocument();
  });

  it("marks today with a dot while its term is in session, and keeps it right past midnight", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    // A Wednesday, a moment before midnight on this device.
    vi.setSystemTime(new Date(2027, 1, 10, 23, 59, 50));
    const marked = () =>
      [...document.querySelectorAll("[data-today]")].map((d) => d.textContent);
    try {
      const { calendar } = await renderDemo();
      await waitFor(() => expect(marked()).toEqual(["Wed"]));
      // The dot alone tells it apart: its name looks like the other days'.
      const names = [
        ...(within(calendar).getByText("Mon").parentElement?.children ?? []),
      ].filter((d) => d.textContent);
      expect(names.map((d) => d.textContent)).toEqual([
        "Mon",
        "Tue",
        "Wed",
        "Thu",
        "Fri",
      ]);
      expect(new Set(names.map((d) => d.className)).size).toBe(1);
      expect(names[0]).toHaveClass("emph-label");
      expect(names.map((d) => d.childElementCount)).toEqual([0, 0, 1, 0, 0]);
      // Left open into Thursday, with nothing pressed.
      act(() => void vi.advanceTimersByTime(60_000));
      expect(marked()).toEqual(["Thu"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("marks no day today while the term isn't in session", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // The summer after it.
    vi.setSystemTime(new Date(2027, 6, 14, 12));
    try {
      const { calendar } = await renderDemo();
      expect(within(calendar).getByText("Wed")).toBeInTheDocument();
      expect(document.querySelector("[data-today]")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows a tight travel pill for the demo's STAT400 → CMSC351 connection", async () => {
    const { calendar } = await renderDemo();
    await waitFor(() =>
      expect(
        calendar.querySelectorAll('[data-verdict="tight"]').length,
      ).toBeGreaterThan(0),
    );
    const pill = calendar.querySelector('[data-verdict="tight"]');
    expect(pill).toHaveTextContent("8 min");
    expect(pill).toHaveAccessibleName(/^8 min walk, tight\. ESJ to CSI/);
  });

  it("draws a previewed plan's own travel pills", async () => {
    const { calendar } = await renderDemo();
    const tight = () => calendar.querySelectorAll('[data-verdict="tight"]');
    await waitFor(() => expect(tight().length).toBeGreaterThan(0));

    // Generate's preview of the same week keeps the pill its details list.
    act(() =>
      useUi
        .getState()
        .setPreviewPlan({ plan: { ...demoPlan }, label: "Option 1" }),
    );
    expect(screen.getByText("Previewing Option 1.")).toBeVisible();
    expect(tight().length).toBeGreaterThan(0);

    // A preview without STAT400 has no STAT400 → CMSC351 walk to show.
    act(() =>
      useUi.getState().setPreviewPlan({
        plan: {
          ...demoPlan,
          courses: demoPlan.courses.filter((c) => c.courseCode !== "STAT400"),
        },
        label: "Option 2",
      }),
    );
    expect(tight()).toHaveLength(0);
    act(() => useUi.getState().setPreviewPlan(null));
  });

  it("a double click on a class goes to its sections, open already or not", async () => {
    const { calendar, user } = await renderDemo();
    const [block] = within(calendar).getAllByRole("button", {
      name: /^CMSC351 0301/,
    });
    if (!block) throw new Error("no CMSC351 block");
    for (const _ of ["opens it", "open already"]) {
      act(() => useUi.getState().requestSections(null));
      await user.dblClick(block);
      expect(currentView().drill).toMatchObject({ courseCode: "CMSC351" });
      expect(useUi.getState().sectionsRequest).toBe("CMSC351");
    }
  });

  it("opening a course shows its other sections; clicking one switches", async () => {
    const { calendar, user } = await renderDemo();
    const [block] = within(calendar).getAllByRole("button", {
      name: /^CMSC351 0301/,
    });
    if (!block) throw new Error("no CMSC351 block");
    // On a computer a click pops the block's tools; Sections opens the course.
    await user.click(block);
    await user.click(
      within(screen.getByRole("toolbar", { name: "CMSC351 tools" })).getByRole(
        "button",
        { name: /Sections/ },
      ),
    );
    expect(screen.getByText(/Showing every section of/)).toHaveTextContent(
      "Showing every section of CMSC351. Click one to switch.",
    );
    const ghosts = within(calendar).getAllByRole("button", {
      name: /^Switch to 0201/,
    });
    expect(ghosts.length).toBeGreaterThan(0);
    const [ghost] = ghosts;
    if (!ghost) throw new Error("no ghost");
    await user.click(ghost);
    expect(placedSection("CMSC351")).toBe("0201");
    expect(await screen.findByText("Switched CMSC351 to 0201")).toBeVisible();
  });

  it("rings the class whose tools are open, and only that one", async () => {
    const { calendar, user } = await renderDemo();
    const ringed = () =>
      [...calendar.querySelectorAll("[data-selected]")].map((el) =>
        el.getAttribute("data-at"),
      );
    const [block, another] = within(calendar).getAllByRole("button", {
      name: /^CMSC351 0301/,
    });
    if (!block || !another) throw new Error("CMSC351 has two blocks or more");
    expect(ringed()).toEqual([]);
    await user.click(block);
    expect(ringed()).toEqual([block.getAttribute("data-at")]);
    await user.click(block);
    expect(ringed()).toEqual([]);
  });

  it("every ghost names its course, so a shared colour is never the only cue", async () => {
    const { calendar, user } = await renderDemo();
    const [block] = within(calendar).getAllByRole("button", {
      name: /^CMSC351 0301/,
    });
    if (!block) throw new Error("no CMSC351 block");
    await user.click(block);
    await user.click(
      within(screen.getByRole("toolbar", { name: "CMSC351 tools" })).getByRole(
        "button",
        { name: /Sections/ },
      ),
    );
    const ghosts = [...calendar.querySelectorAll("[data-ghost]")];
    expect(ghosts.length).toBeGreaterThan(0);
    // On sight by its section, under the course's own name in the panel and
    // the hint; to a screen reader by the whole of it.
    for (const ghost of ghosts) {
      expect(ghost.querySelector("[data-ghost-section]")).toHaveTextContent(
        /\d{4}/,
      );
      const button = ghost.matches("button")
        ? ghost
        : ghost.querySelector("button");
      expect(button).toHaveAccessibleName(/CMSC351/);
    }
  });

  it("says which classes have no set time under the week, never above it", async () => {
    // Whether a class has set times is known only once its department is
    // in. Above the grid, the strip's arrival pushed the week 32px down
    // (review round 15, Screens: a result's calendar 48 → 80).
    const { calendar } = await renderDemo();
    await act(async () => {
      await switchSection("ENGL393", "0312", "list");
    });
    // The strip drawn over the week's bottom (its unseen copy, under the
    // hours, only holds its room in what scrolls).
    const strip = (await within(calendar).findAllByText("No set time:")).find(
      (el) => el.closest("[aria-hidden=true]") === null,
    );
    expect(strip).toBeDefined();
    // Over the week's bottom, not in its column: the grid keeps its height
    // and its hours never re-fit as the strip comes (review round 16).
    expect(strip?.closest(".absolute.bottom-0")).not.toBeNull();
    const scroll = calendar.querySelector("[data-calendar-scroll]");
    expect(scroll).not.toBeNull();
    expect(
      // biome-ignore lint/style/noNonNullAssertion: asserted just above
      scroll!.compareDocumentPosition(strip!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("removing a class leaves an outline in its slot with Undo, not a toast", async () => {
    const { calendar, user } = await renderDemo();
    const [block] = within(calendar).getAllByRole("button", {
      name: /^CMSC351 0301/,
    });
    if (!block) throw new Error("no CMSC351 block");
    await user.click(block);
    await user.click(
      within(screen.getByRole("toolbar", { name: "CMSC351 tools" })).getByRole(
        "button",
        { name: /Remove/ },
      ),
    );
    expect(placedSection("CMSC351")).toBeUndefined();
    expect(
      within(calendar).queryAllByRole("button", { name: /^CMSC351 0301/ }),
    ).toHaveLength(0);
    const undos = within(calendar).getAllByRole("button", {
      name: "Undo removing CMSC351",
    });
    expect(undos.length).toBeGreaterThan(0);
    expect(screen.queryByText(/^Removed CMSC351/)).toBeNull();
    const [undo] = undos;
    if (!undo) throw new Error("no Undo");
    await user.click(undo);
    expect(placedSection("CMSC351")).toBe("0301");
    expect(
      within(calendar).queryAllByRole("button", {
        name: "Undo removing CMSC351",
      }),
    ).toHaveLength(0);
  });

  it("the outline goes with the next change", async () => {
    const { calendar, user } = await renderDemo();
    const [block] = within(calendar).getAllByRole("button", {
      name: /^CMSC351 0301/,
    });
    if (!block) throw new Error("no CMSC351 block");
    await user.click(block);
    await user.click(
      within(screen.getByRole("toolbar", { name: "CMSC351 tools" })).getByRole(
        "button",
        { name: /Remove/ },
      ),
    );
    expect(
      within(calendar).getAllByRole("button", {
        name: "Undo removing CMSC351",
      }).length,
    ).toBeGreaterThan(0);
    act(() => {
      useWorkspace.getState().commit("Renamed", (w) => ({ ...w }));
    });
    expect(
      within(calendar).queryAllByRole("button", {
        name: "Undo removing CMSC351",
      }),
    ).toHaveLength(0);
  });

  it("previews a ghost when the pointer moves onto it, not when the page moves under a still one", async () => {
    const { calendar } = await renderDemo();
    act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
    const [ghost] = within(calendar).getAllByRole("button", {
      name: /^Switch to 0201/,
    });
    if (!ghost) throw new Error("no ghost");
    // A phone's drawer coming down under a resting pointer: the browser
    // says it entered, but nothing moved.
    fireEvent.pointerEnter(ghost);
    expect(useUi.getState().previewSection).toBeNull();
    fireEvent.pointerMove(ghost);
    expect(useUi.getState().previewSection).toBe("CMSC351-0201");
    fireEvent.pointerLeave(ghost);
    expect(useUi.getState().previewSection).toBeNull();
  });

  it("leaves the section list where it is when a mouse passes over a ghost, not for its focus or a finger", async () => {
    const { calendar } = await renderDemo();
    act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
    const [ghost] = within(calendar).getAllByRole("button", {
      name: /^Switch to 0201/,
    });
    if (!ghost) throw new Error("no ghost");
    const byPointer = () => useUi.getState().previewByPointer;
    fireEvent.pointerMove(ghost, { pointerType: "mouse" });
    expect(byPointer()).toBe(true);
    fireEvent.pointerLeave(ghost);
    fireEvent.pointerMove(ghost, { pointerType: "touch" });
    expect(useUi.getState().previewSection).toBe("CMSC351-0201");
    expect(byPointer()).toBe(false);
    fireEvent.pointerLeave(ghost);
    fireEvent.focus(ghost);
    expect(useUi.getState().previewSection).toBe("CMSC351-0201");
    expect(byPointer()).toBe(false);
  });

  it("says tap, not click, on a touch screen", async () => {
    const media = vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        ({
          matches: query === "(pointer: coarse)",
          media: query,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    );
    try {
      await renderDemo();
      act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
      expect(screen.getByText(/Showing every section of/)).toHaveTextContent(
        "Showing every section of CMSC351. Tap one to switch.",
      );
    } finally {
      media.mockRestore();
    }
  });

  it("↑/↓ preview a section solid and ↵ switches to it", async () => {
    const { calendar, user } = await renderDemo();
    act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
    await user.keyboard("{ArrowUp}");
    expect(useUi.getState().previewSection).toBe("CMSC351-0201");
    await user.keyboard("{Enter}");
    expect(placedSection("CMSC351")).toBe("0201");
    expect(calendar.querySelector("[data-ghost]")).not.toBeNull();
  });

  describe("a phone's week, with a course's sections on it", () => {
    /**
     * How many times the browser applies each scroll it's asked for: Safari
     * on an iPhone, asked during a touch, applies it again as the touch ends.
     */
    let applies = 1;
    const scrolls = vi.fn(function (this: Element, to?: ScrollToOptions) {
      if (to?.top === undefined) return;
      for (let i = 0; i < applies; i++) this.scrollTop = to.top;
    });
    const scrollsBy = vi.fn(function (this: Element, by?: ScrollToOptions) {
      for (let i = 0; i < applies; i++) this.scrollTop += by?.top ?? 0;
    });
    /** How often the week was asked to scroll (other lists scroll too). */
    const weekScrolls = () =>
      scrolls.mock.contexts.filter((el) =>
        el.hasAttribute("data-calendar-scroll"),
      ).length;
    const week = () => {
      const scroller = document.querySelector("[data-calendar-scroll]");
      if (!scroller) throw new Error("the week is on the canvas");
      return scroller;
    };
    const close = () => act(async () => goTo({ tab: "courses", drill: null }));
    beforeEach(() => {
      vi.spyOn(window, "matchMedia").mockImplementation(
        (query) =>
          ({
            matches: query === MOBILE_QUERY,
            media: query,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
          }) as unknown as MediaQueryList,
      );
      // A week 200px tall: every class is under its fold.
      vi.spyOn(
        HTMLElement.prototype,
        "getBoundingClientRect",
      ).mockImplementation(function (this: HTMLElement) {
        const week = this.hasAttribute("data-calendar-scroll");
        return new DOMRect(0, week ? 0 : 400, 300, week ? 200 : 0);
      });
      applies = 1;
      scrolls.mockClear();
      scrollsBy.mockClear();
      Element.prototype.scrollTo = scrolls as Element["scrollTo"];
      Element.prototype.scrollBy = scrollsBy as Element["scrollBy"];
    });
    afterEach(() => {
      vi.restoreAllMocks();
      Reflect.deleteProperty(Element.prototype, "scrollTo");
      Reflect.deleteProperty(Element.prototype, "scrollBy");
    });

    /** Opens CMSC351, switched to `section` straight after. */
    async function openIt(section?: string) {
      await loadDemo(await renderShell());
      // The drawer covers part of the week, so what's in view depends on it.
      await waitFor(() =>
        expect(
          document.querySelector("[data-workbench-drawer]"),
        ).not.toBeNull(),
      );
      expect(document.querySelector("[data-ghost]")).toBeNull();
      await act(async () => {
        flushSync(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
        if (section) switchSection("CMSC351", section, "list");
      });
      await waitFor(() =>
        expect(document.querySelector("[data-ghost]")).not.toBeNull(),
      );
      await act(
        () => new Promise<void>((r) => requestAnimationFrame(() => r())),
      );
    }

    it("brings a section switched as the course opens into view", async () => {
      await openIt("0201");
      expect(placedSection("CMSC351")).toBe("0201");
      // The sections' own place, then the switched one's.
      expect(weekScrolls()).toBe(2);
    });

    it("leaves a section that was already in the plan where it is", async () => {
      await openIt();
      expect(weekScrolls()).toBe(1);
    });

    it("is on a course's sections as they show, and back where it was once it's closed", async () => {
      await openIt();
      // Never a scroll of its own after the details have come in.
      expect(scrolls).toHaveBeenCalledWith(
        expect.objectContaining({ behavior: "instant" }),
      );
      expect(week().scrollTop).toBeGreaterThan(0);
      await close();
      await waitFor(() => expect(week().scrollTop).toBe(0));
    });

    it("lands in the same place when the browser applies the scroll twice", async () => {
      await openIt();
      const once = week().scrollTop;
      expect(once).toBeGreaterThan(0);
      await close();
      await waitFor(() => expect(week().scrollTop).toBe(0));
      // Safari after a swipe (an option's steps on its pointerup).
      applies = 2;
      await act(async () =>
        openDrill({ kind: "course", courseCode: "CMSC351" }),
      );
      await waitFor(() =>
        expect(document.querySelector("[data-ghost]")).not.toBeNull(),
      );
      await act(
        () => new Promise<void>((r) => requestAnimationFrame(() => r())),
      );
      expect(week().scrollTop).toBe(once);
    });

    it("stays where someone scrolled it while the course was open", async () => {
      await openIt();
      week().scrollTop = 77;
      await close();
      await waitFor(() =>
        expect(document.querySelector("[data-ghost]")).toBeNull(),
      );
      expect(week().scrollTop).toBe(77);
    });

    it("stays on a section switched while the course was open", async () => {
      await openIt("0201");
      const at = week().scrollTop;
      expect(at).toBeGreaterThan(0);
      await close();
      await waitFor(() =>
        expect(document.querySelector("[data-ghost]")).toBeNull(),
      );
      expect(week().scrollTop).toBe(at);
    });

    it("keeps Day and Week's room while the classes load", async () => {
      await loadDemo(await renderShell());
      expect(useUi.getState().calendarSwitchable).toBe(true);
      const { byTerm } = useCatalog.getState();
      const loaded = byTerm[fixtureTermId];
      if (!loaded) throw new Error("the fixtures' term loads");
      // The plan is known, and its departments are still on their way.
      act(() =>
        useCatalog.setState({
          byTerm: {
            ...byTerm,
            [fixtureTermId]: {
              ...loaded,
              index: buildCatalogIndex(fixtureTermId, []),
              depts: {},
            },
          },
        }),
      );
      // "No switch" here would give its room to the drawer's tools, which
      // then move back as it returns.
      expect(useUi.getState().calendarSwitchable).toBe(true);
    });
  });

  it("on the Search tab, says what hovering does once there's a result to hover", async () => {
    let hovers = true;
    const media = vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        ({
          matches: query === "(hover: hover)" && hovers,
          media: query,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    );
    const words = "Hover a result to see its sections here.";
    try {
      await renderDemo();
      act(() => goTo({ tab: "search", drill: null }));
      // Nothing searched, then a search that finds nothing: no hint.
      expect(document.querySelector("[data-canvas-hint]")).toBeNull();
      act(() => useSearchStore.getState().setQuery(fixtureTermId, "cmsc"));
      expect(document.querySelector("[data-canvas-hint]")).toBeNull();
      act(() => useUi.getState().setSearchHoverable(true));
      // The hint floats over the grid, so its words changing move nothing.
      const card = screen.getByText(words).closest("[data-canvas-hint]");
      expect(card).not.toBeNull();
      act(() => useUi.getState().setHoverCourse("CMSC330"));
      expect(
        screen
          .getByText(/Showing every section of/)
          .closest("[data-canvas-hint]"),
      ).toBe(card);
      expect(screen.getByText("Mon")).toBeVisible();
      act(() => useUi.getState().setHoverCourse(null));
      expect(screen.getByText(words)).toBeVisible();
      // Other tabs have no hint at all.
      act(() => goTo({ tab: "courses", drill: null }));
      expect(screen.queryByText(words)).toBeNull();
      // Nor has Generate's form: there's no plan to hover until it has results.
      act(() => goTo({ tab: "generate", drill: null }));
      expect(document.querySelector("[data-canvas-hint]")).toBeNull();
      // Nor a finger, which can't hover.
      hovers = false;
      act(() => goTo({ tab: "search", drill: null }));
      expect(document.querySelector("[data-canvas-hint]")).toBeNull();
    } finally {
      media.mockRestore();
    }
  });

  it("a hovered search result shows its sections without making them clickable", async () => {
    const { calendar } = await renderDemo();
    act(() => useUi.getState().setHoverCourse("CMSC330"));
    expect(screen.getByText(/Showing every section of/)).toHaveTextContent(
      "Open it to pick one.",
    );
    expect(calendar.querySelector("[data-ghost]")).not.toBeNull();
    act(() => useUi.getState().setHoverCourse(null));
    expect(screen.queryByText(/Showing every section of/)).toBeNull();
  });

  it("a course with one section says so, instead of offering a choice", async () => {
    await renderDemo();
    act(() => useUi.getState().setHoverCourse("CMSC425"));
    expect(screen.getByText(/only section/)).toHaveTextContent(
      "Showing CMSC425's only section. Open it to add it.",
    );
    // Open, not in the plan (SOCY411 on real data): one section to add, and
    // nothing to step through.
    act(() => {
      useUi.getState().setHoverCourse(null);
      openDrill({ kind: "course", courseCode: "CMSC425" });
    });
    expect(screen.getByText(/only section/)).toHaveTextContent(
      "Click it to add it.",
    );
    // Its ghosts say so too, to a screen reader and in their tooltip.
    expect(
      screen.getAllByRole("button", {
        name: /^Add 0101, a section of CMSC425/,
      }).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText("preview")).toBeNull();
    act(() => {
      closeDrill();
      useUi.getState().setHoverCourse(null);
      switchSection("CMSC425", "0101", "list");
      openDrill({ kind: "course", courseCode: "CMSC425" });
    });
    expect(screen.getByText(/no other sections/)).toHaveTextContent(
      "CMSC425 has no other sections.",
    );
    // No ↑/↓ keys that would do nothing.
    expect(screen.queryByText("preview")).toBeNull();
  });

  it("picking between sessions at the same time says when each one meets", async () => {
    const { user } = await renderDemo();
    const course = aCourse({
      code: "CMSC425",
      sections: [
        aSection({
          code: "0101",
          dates: { start: "2027-06-01", end: "2027-07-10" },
        }),
        aSection({
          code: "0201",
          dates: { start: "2027-07-13", end: "2027-08-21" },
        }),
      ],
    });
    act(() => {
      useCatalog.setState(({ byTerm }) => {
        const term = byTerm[fixtureTermId];
        if (!term) throw new Error("No term yet");
        const kept = [...term.index.courses.values()].filter(
          (c) => c.code !== course.code,
        );
        const index = buildCatalogIndex(fixtureTermId, [...kept, course]);
        return { byTerm: { ...byTerm, [fixtureTermId]: { ...term, index } } };
      });
      openDrill({ kind: "course", courseCode: "CMSC425" });
    });
    const [ghost] = await screen.findAllByRole("button", {
      name: /2 sections of CMSC425 to choose from/,
    });
    if (!ghost) throw new Error("no ghost");
    await user.click(ghost);
    const picker = await screen.findByRole("dialog", {
      name: "Sections of CMSC425",
    });
    expect(
      within(picker).getByRole("button", { name: /^0101/ }),
    ).toHaveTextContent(/Jun 1–Jul 10/);
    expect(
      within(picker).getByRole("button", { name: /^0201/ }),
    ).toHaveTextContent(/Jul 13–Aug 21/);
  });

  it("a course with no times says what Testudo says, and offers nothing to press on the week", async () => {
    await renderDemo();
    act(() => openDrill({ kind: "course", courseCode: "AGNR388" }));
    const hint = await screen.findByText(/no set times/);
    expect(hint).toHaveTextContent(
      "AGNR388 has no set times. Testudo says “Contact department or instructor for details.”",
    );
    expect(hint).not.toHaveTextContent(/click|only section/i);
    act(() => openDrill({ kind: "course", courseCode: "IDEA311" }));
    expect(await screen.findByText(/IDEA311 is|is online/)).toBeVisible();
    expect(screen.queryByText("preview")).toBeNull();
  });

  it("the hint waits while a toast is up", async () => {
    await renderDemo();
    act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
    const words = await screen.findByText(/Showing every section of/);
    expect(words).toBeVisible();
    act(() => void switchSection("CMSC351", "0201", "list"));
    await screen.findByText("Switched CMSC351 to 0201");
    // Its room and its words stay; only a toast speaks.
    expect(words).toBeInTheDocument();
    expect(words).not.toBeVisible();
    act(() => void toast.dismiss());
    await waitFor(() => expect(words).toBeVisible());
  });

  it("a color picked in the hint leaves the hand on its dot, still there under the toast", async () => {
    const { user } = await renderDemo();
    act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
    const dot = await screen.findByRole("button", {
      name: "CMSC351 color: Violet",
    });
    act(() => dot.focus());
    await user.keyboard("{Enter}");
    const orange = await screen.findByRole("button", { name: "Orange" });
    act(() => orange.focus());
    await user.keyboard("{Enter}");
    await screen.findByText("Changed CMSC351's color");
    await waitFor(() => expect(dot).toHaveFocus());
    expect(dot).toBeVisible();
    // Once the hand is elsewhere, the next toast has the place to itself.
    act(() => dot.blur());
    act(() => void toast.dismiss());
    await waitFor(() =>
      expect(screen.queryByText("Changed CMSC351's color")).toBeNull(),
    );
    act(() => void switchSection("CMSC351", "0201", "list"));
    await screen.findByText("Switched CMSC351 to 0201");
    expect(dot).not.toBeVisible();
  });

  it("the course's dot changes its color, everywhere, with undo", async () => {
    const { user } = await renderDemo();
    act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
    await user.click(
      screen.getByRole("button", { name: "CMSC351 color: Violet" }),
    );
    await user.click(await screen.findByRole("button", { name: "Orange" }));
    expect(useWorkspace.getState().colors.CMSC351).toBe("orange");
    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(useWorkspace.getState().colors.CMSC351).toBe("violet");
  });

  it("previews a whole plan read-only, outlining what changed", async () => {
    const { calendar } = await renderDemo();
    act(() =>
      useUi.getState().setPreviewPlan({ plan: demoPlanB, label: "result 2" }),
    );
    expect(screen.getByText("Previewing result 2.")).toBeVisible();
    expect(
      within(calendar).getAllByRole("button", { name: /^CMSC351 0101/ }).length,
    ).toBeGreaterThan(0);
    expect(
      within(calendar).queryAllByRole("button", { name: /^CMSC351 0301/ }),
    ).toHaveLength(0);
    act(() => useUi.getState().setPreviewPlan(null));
    expect(screen.queryByText("Previewing result 2.")).toBeNull();
  });

  it("Enter presses the focused control, not the section the pointer rests on", async () => {
    const { user } = await renderDemo();
    act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
    await waitFor(() =>
      expect(document.querySelectorAll("[data-ghost]")).not.toHaveLength(0),
    );
    const tab = within(
      screen.getByRole("navigation", { name: "Sidebar tabs" }),
    ).getByRole("button", { name: "Generate" });
    // A row under the pointer previews its section (course details).
    act(() => useUi.getState().setPreviewSection("CMSC351-0101"));
    act(() => tab.focus());
    await user.keyboard("{Enter}");
    expect(placedSection("CMSC351")).toBe("0301");
    expect(
      await screen.findByRole("heading", { name: "Generate" }),
    ).toBeVisible();
  });

  it("Enter switches to the section the arrows stepped to, wherever focus was left", async () => {
    const { user } = await renderDemo();
    act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
    await waitFor(() =>
      expect(document.querySelectorAll("[data-ghost]")).not.toHaveLength(0),
    );
    const button = (
      await screen.findAllByRole("button", { name: /^(Back|Courses)/ })
    ).find((b) => !b.closest("nav"));
    act(() => button?.focus());
    expect(button).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    const stepped = useUi.getState().previewSection;
    expect(stepped).toMatch(/^CMSC351-/);
    await user.keyboard("{Enter}");
    expect(`CMSC351-${placedSection("CMSC351")}`).toBe(stepped);
  });

  it("Enter presses a control the arrows were stepping from, once a pointer previews another section", async () => {
    const { user } = await renderDemo();
    act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
    await waitFor(() =>
      expect(document.querySelectorAll("[data-ghost]")).not.toHaveLength(0),
    );
    const back = await screen.findByRole("button", { name: "Back to Courses" });
    act(() => back.focus());
    await user.keyboard("{ArrowDown}");
    const stepped = useUi.getState().previewSection;
    expect(stepped).toMatch(/^CMSC351-/);
    act(() => useUi.getState().setPreviewSection("CMSC351-0201"));
    expect(stepped).not.toBe("CMSC351-0201");
    await user.keyboard("{Enter}");
    expect(placedSection("CMSC351")).toBe("0301");
    await waitFor(() => expect(currentView().drill).toBeNull());
  });

  it("Esc drops a block being dragged, and the drag alone", async () => {
    const { user, calendar } = await renderDemo();
    const grid = calendar.querySelector<HTMLElement>("[data-calendar-grid]");
    const empty = grid?.querySelector<HTMLElement>("[data-empty]");
    if (!grid || !empty) throw new Error("no grid");
    grid.setPointerCapture = () => {};
    vi.spyOn(grid, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 500, 1000),
    );
    const at = (y: number) => ({
      clientX: 10,
      clientY: y,
      pointerId: 1,
      button: 0,
      pointerType: "mouse",
    });
    const drag = () => {
      fireEvent.pointerDown(empty, at(10));
      fireEvent.pointerMove(empty, at(200));
    };
    drag();
    await user.keyboard("{Escape}");
    fireEvent.pointerUp(empty, at(200));
    expect(screen.queryByRole("textbox", { name: /name|label/i })).toBeNull();
    // Without it, the same drag asks what the block is.
    drag();
    fireEvent.pointerUp(empty, at(200));
    expect(await screen.findByRole("textbox")).toBeVisible();
  });
});
