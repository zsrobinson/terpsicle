import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildCatalogIndex } from "~/core/catalog";
import type { Course } from "~/core/schema";
import { NO_FILTERS } from "~/core/search/filters";
import { ScheduleCourseDetails as CourseDetails } from "~/features/course-details/schedule-course";
import { openPlanNow, renderPlanTab } from "~/features/courses/testing";
import { currentView, goTo } from "~/features/schedule/schedule-nav";
import type { ShellRoutes } from "~/features/schedule/test-utils";
import { aCourse, mockDataSource } from "~/fixtures";
import { track } from "~/lib/analytics";
import { type TermCatalog, useCatalog } from "~/state/catalog-store";
import { createBucketDataSource } from "~/state/data-source";
import { connectPublished } from "~/state/query/published";
import { TEST_TERM_ID } from "~/state/testing";
import { useUi } from "~/state/ui-store";
import { SearchPanel } from "./search-panel";
import { useSearchStore } from "./search-store";

const panels: ShellRoutes = { tabs: { search: SearchPanel } };
const detailsPanels: ShellRoutes = { drills: { course: CourseDetails } };

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

/** The rows on screen (the list is windowed, so not every match). */
const results = () =>
  screen
    .queryAllByRole("option")
    .map((row) => row.getAttribute("data-course-result"));

/** Every match, from the list's label ("34 courses"). */
const matchCount = () =>
  Number(screen.getByRole("listbox").getAttribute("aria-label")?.split(" ")[0]);

async function renderSearch() {
  const view = await renderPlanTab([panels, detailsPanels], "search");
  const box = await screen.findByRole("combobox", { name: "Search courses" });
  return { ...view, box };
}

// The results' status, not the save dot's: the frame keeps one of its own.
function findResultsStatus(): Promise<HTMLElement> {
  return waitFor(() => {
    const status = screen
      .getAllByRole("status")
      .find((s) => !s.hasAttribute("data-save-status"));
    if (!status) throw new Error("No results status yet");
    return status;
  });
}

type User = Awaited<ReturnType<typeof renderSearch>>["user"];

/**
 * Puts `text` in the box in one go, for a test of what it finds: every letter
 * typed draws the results for it. Tests of the typing itself type.
 */
async function searchFor(user: User, box: HTMLElement, text: string) {
  await user.click(box);
  await user.paste(text);
}

/** Turns one of the Filters menu's filters on or off, and closes the menu. */
async function pickFilter(user: User, name: string) {
  await user.click(screen.getByRole("button", { name: /^Filters/ }));
  await user.click(await screen.findByRole("menuitemcheckbox", { name }));
  await user.keyboard("{Escape}");
}

/** Holds back the file of courses the term doesn't have until `arrives`. */
function holdOfferedFile() {
  let arrives = () => {};
  const held = new Promise<void>((resolve) => {
    arrives = resolve;
  });
  connectPublished(
    createBucketDataSource({
      get: async (key) => {
        if (key.startsWith("offered/")) await held;
        return mockDataSource.get(key);
      },
    }),
  );
  return { arrives: async () => arrives() };
}

/** The term's catalog again, with `added` and without CMSC351: Testudo changed it. */
function replaceCatalog(added: readonly Course[]) {
  useCatalog.setState(({ byTerm }) => {
    const term = byTerm[TEST_TERM_ID];
    if (!term) throw new Error("No term yet");
    const kept = [...term.index.courses.values()].filter(
      (course) => course.code !== "CMSC351",
    );
    return {
      byTerm: {
        ...byTerm,
        [TEST_TERM_ID]: {
          ...term,
          index: buildCatalogIndex(TEST_TERM_ID, [...kept, ...added]),
        },
      },
    };
  });
}

describe("while the term is still loading", () => {
  beforeEach(() => {
    useSearchStore.setState({ byTerm: {} });
  });

  /** Only CMSC is in, as on a slow connection; `finish` brings the rest. */
  async function onlyCmsc() {
    const term = await waitFor(() => {
      const loaded = useCatalog.getState().byTerm[TEST_TERM_ID];
      if (!loaded?.settled) throw new Error("The term isn't in yet");
      return loaded;
    });
    const ensureDepts = vi.fn(async () => {});
    const put = (patch: Partial<typeof term>) =>
      useCatalog.setState(({ byTerm }) => ({
        ensureDepts,
        byTerm: { ...byTerm, [TEST_TERM_ID]: { ...term, ...patch } },
      }));
    act(() =>
      put({
        settled: false,
        complete: false,
        depts: { CMSC: "ready" },
        index: buildCatalogIndex(
          TEST_TERM_ID,
          [...term.index.courses.values()].filter((c) =>
            c.code.startsWith("CMSC"),
          ),
        ),
      }),
    );
    // Its own copy of the index: nothing has built a search from it yet.
    const whole = buildCatalogIndex(TEST_TERM_ID, [
      ...term.index.courses.values(),
    ]);
    return { ensureDepts, finish: () => act(() => put({ index: whole })) };
  }

  it("shows a department's courses once it's in, and asks for one that isn't", async () => {
    const { user, box } = await renderSearch();
    const real = useCatalog.getState().ensureDepts;
    const { ensureDepts, finish } = await onlyCmsc();
    try {
      await searchFor(user, box, "cs 351");
      await waitFor(() => expect(results()).toContain("CMSC351"));

      // Words could be any department's: it waits, and never says none match.
      await user.clear(box);
      await searchFor(user, box, "calculus");
      expect(results()).toEqual([]);
      expect(screen.queryByText(/No courses match/)).toBeNull();

      await user.clear(box);
      await searchFor(user, box, "math");
      await waitFor(() =>
        expect(ensureDepts).toHaveBeenCalledWith(TEST_TERM_ID, ["MATH"]),
      );
      expect(results()).toEqual([]);
      expect(screen.queryByText(/No courses match/)).toBeNull();

      finish();
      await waitFor(() => expect(results()[0]).toMatch(/^MATH/));
    } finally {
      useCatalog.setState({ ensureDepts: real });
    }
  });

  it("keeps what's shown on screen while the whole term's index is built", async () => {
    const { user, box } = await renderSearch();
    const real = useCatalog.getState().ensureDepts;
    const { finish } = await onlyCmsc();
    try {
      await searchFor(user, box, "cmsc");
      await waitFor(() => expect(results()[0]).toMatch(/^CMSC/));
      const list = screen.getByRole("listbox");
      const seen: number[] = [];
      const watch = new MutationObserver(() => seen.push(results().length));
      watch.observe(document.body, { childList: true, subtree: true });
      finish();
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
      watch.disconnect();
      expect(list).toBeInTheDocument();
      expect(seen.every((count) => count > 0)).toBe(true);
    } finally {
      useCatalog.setState({ ensureDepts: real });
    }
  });
});

describe("Search tab", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(track).mockClear();
    useSearchStore.setState({ byTerm: {} });
  });

  it("starts with what the box takes, centered, and nothing to press", async () => {
    await renderSearch();
    const heading = screen.getByRole("heading", { name: "Find a course" });
    expect(heading).toBeVisible();
    expect(
      screen.getByText(/^Type a code, title or instructor\./),
    ).toBeVisible();
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("lists courses with credits, title and how many sections fit", async () => {
    const { user, box } = await renderSearch();
    await searchFor(user, box, "cmsc 351");
    const row = await screen.findByRole("option", { name: /^CMSC351/ });
    expect(row).toHaveTextContent("3 cr");
    expect(row).toHaveTextContent("Algorithms");
    // On the schedule already: that, rather than how its sections fit it.
    expect(row).toHaveTextContent("On your schedule");
    expect(row).not.toHaveTextContent(/ fit/);
    await user.clear(box);
    await searchFor(user, box, "cmsc 132");
    expect(
      await screen.findByRole("option", { name: /^CMSC132/ }),
    ).toHaveTextContent(/\d+ sections · (\d+|none) fit(?!s)/);
  });

  // Alone on the last line, "fits" said nothing of what: it wraps with the
  // fact before it (docs/RULES.md §5).
  it("keeps whether it fits on the line of the fact it's about", async () => {
    const { user } = await renderSearch();
    await user.click(screen.getByRole("button", { name: "Fits my schedule" }));
    const rows = await screen.findAllByRole("option");
    const last = rows.flatMap((row) => {
      const phrase = [...row.querySelectorAll("[data-phrase]")].at(-1);
      return phrase?.textContent?.match(/ fits?$/) ? [phrase.textContent] : [];
    });
    expect(last.some((words) => /pm · fits$/.test(words))).toBe(true);
    expect(last.some((words) => /sections · \d+ fit$/.test(words))).toBe(true);
    for (const words of last) expect(words).toMatch(/\w · (\d+ )?fits?$/);
  });

  it("shows a one-section course's meeting time and fit, not a count", async () => {
    const { user, box } = await renderSearch();
    await searchFor(user, box, "cmsc425");
    const row = await screen.findByRole("option", { name: /^CMSC425/ });
    expect(row).toHaveTextContent(/· TuTh 2pm–3:15pm/);
    // What's in the way is no phrase of the facts' line but a line of its
    // own after it, so it starts with a capital.
    const warning = within(row).getByText("Overlaps ECON200");
    const facts = within(row).getByText(/TuTh 2pm–3:15pm/);
    expect(facts.parentElement).not.toContainElement(warning);
    expect(warning.textContent).toBe("Overlaps ECON200");
    expect(facts.parentElement).not.toHaveTextContent(/overlaps|fits/i);
    expect(row).not.toHaveTextContent(/1 section/);
  });

  it("opens the course, where you pick a section, and adds nothing itself", async () => {
    const { user, box } = await renderSearch();
    // One section and it fits: still yours to pick.
    await searchFor(user, box, "cmsc401");
    const row = await screen.findByRole("option", { name: /^CMSC401/ });
    expect(row).toHaveTextContent(/ · fits/);
    expect(
      within(row.parentElement as HTMLElement).queryByRole("button", {
        name: /add/i,
      }),
    ).toBeNull();
    const before = openPlanNow()?.courses;
    await user.click(row);
    expect(currentView().drill).toMatchObject({ courseCode: "CMSC401" });
    expect(openPlanNow()?.courses).toEqual(before);
  });

  it("always says how many courses match", async () => {
    const { user, box } = await renderSearch();
    await searchFor(user, box, "cmsc");
    // And how many more it knows that the term doesn't have.
    // Its phrases are one each (whole on a line), so the line is read whole.
    await waitFor(() =>
      expect(screen.getByTestId("result-count")).toHaveTextContent(
        new RegExp(`^${matchCount()} courses\\s· \\d not offered this term$`),
      ),
    );
    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull();
  });

  it("keeps room for how many aren't offered while their file is on its way", async () => {
    const { user, box } = await renderSearch();
    const file = holdOfferedFile();
    await searchFor(user, box, "cmsc");
    const line = screen.getByTestId("result-count");
    expect(line).toHaveTextContent(new RegExp(`^${matchCount()} courses$`));
    const room = () => line.querySelector("[data-room]");
    expect(room()).toHaveAttribute("data-room", "5 not offered this term");
    await act(file.arrives);
    // The words take the place kept for them.
    await waitFor(() =>
      expect(line).toHaveTextContent(/ courses\s· \d not offered this term$/),
    );
    expect(room()).toBeNull();
  });

  it("keeps no room for them once a filter has left none", async () => {
    const { user, box } = await renderSearch();
    const file = holdOfferedFile();
    await searchFor(user, box, "cmsc");
    await act(file.arrives);
    const line = () => screen.getByTestId("result-count");
    await waitFor(() => expect(line()).toHaveTextContent(/not offered/));
    await pickFilter(user, "Open seats");
    await waitFor(() =>
      expect(line()).toHaveTextContent(/^\d+ courses\s*· Open seats$/),
    );
    expect(line().querySelector("[data-room]")).toBeNull();
  });

  it("lists every match under Open seats while there are no seat counts, and says so", async () => {
    const { user, box } = await renderSearch();
    await searchFor(user, box, "cmsc");
    await screen.findByRole("listbox");
    const line = () => screen.getByTestId("result-count");
    // The term's own, before the courses it doesn't have.
    const offered = () => Number(/^\d+/.exec(line().textContent ?? "")?.[0]);
    const all = offered();
    const setSeats = (seats: TermCatalog["seats"]) =>
      act(() =>
        useCatalog.setState(({ byTerm }) => {
          const term = byTerm[TEST_TERM_ID];
          if (!term) throw new Error("No term yet");
          return { byTerm: { ...byTerm, [TEST_TERM_ID]: { ...term, seats } } };
        }),
      );
    const counts = useCatalog.getState().byTerm[TEST_TERM_ID]?.seats ?? null;
    if (!counts) throw new Error("No seats yet");
    setSeats(null);
    await pickFilter(user, "Open seats");
    await waitFor(() =>
      expect(line()).toHaveTextContent(
        /Open seats\s*· Seat counts haven't loaded$/,
      ),
    );
    expect(offered()).toBe(all);
    // Nothing matches, and the filter that let everything through isn't why.
    await user.clear(box);
    await searchFor(user, box, "zzzzqq");
    expect(await screen.findByText(/^No courses match/)).toBeVisible();
    expect(screen.queryByText(/open seats filter/i)).toBeNull();
    await user.clear(box);
    await searchFor(user, box, "cmsc");
    await screen.findByRole("listbox");
    // The counts come in: the filter narrows, and there's nothing to say.
    setSeats(counts);
    await waitFor(() => expect(line()).not.toHaveTextContent(/haven't/));
    expect(offered()).toBeLessThan(all);
  });

  it("doesn't say there are no courses before it knows", async () => {
    const { user, box } = await renderSearch();
    const file = holdOfferedFile();
    await user.type(box, "cmsc473{Enter}");
    expect(screen.queryByText(/^No courses/)).toBeNull();
    expect(currentView().drill).toBeNull();
    await act(file.arrives);
    // And the Enter that waited for it takes it.
    await waitFor(() =>
      expect(currentView().drill).toMatchObject({ courseCode: "CMSC473" }),
    );
  });

  it("keeps its results while a newer catalog's index is built", async () => {
    const { user, box } = await renderSearch();
    await searchFor(user, box, "cmsc");
    await screen.findByRole("option", { name: /^CMSC351/ });
    const before = matchCount();
    const drops: number[] = [];
    const watch = new MutationObserver(() =>
      // Not by role: that reads every row's styles, on every change.
      drops.push(document.querySelectorAll("[role=option]").length),
    );
    watch.observe(document.body, { subtree: true, childList: true });
    act(() =>
      replaceCatalog([aCourse({ code: "CMSC199", title: "Just Added" })]),
    );
    // Gone from the new one, so gone at once; what it adds comes in a moment.
    expect(matchCount()).toBe(before - 1);
    await waitFor(() => expect(matchCount()).toBe(before));
    watch.disconnect();
    expect(drops.length).toBeGreaterThan(0);
    expect(Math.min(...drops)).toBeGreaterThan(0);
  });

  it("shows a course the term doesn't have, greyed, with when it runs", async () => {
    // The owner's flow: a fall-only course, while building a spring.
    const { user, box } = await renderSearch();
    await searchFor(user, box, "cmsc473");
    const row = await screen.findByRole("option", { name: /^CMSC473/ });
    expect(row).toHaveAttribute("data-not-offered", "CMSC473");
    expect(row).toHaveClass("text-muted");
    // A row has its words: no tooltip over its neighbours (RULES §7).
    expect(row.closest("[data-tooltip]")).toBeNull();
    expect(row).toHaveTextContent("Capstone in Machine Learning");
    // "Not offered" beside the code, when it runs on the third line.
    expect(row).toHaveTextContent("Not offered in Spring 2027");
    expect(row).toHaveTextContent("Usually fall only · Next likely Fall 2027");
    expect(row).toHaveAccessibleName(
      "CMSC473 Capstone in Machine Learning. Not offered in Spring 2027 · Usually fall only · Next likely Fall 2027",
    );
    // Nothing to add: it isn't a result of this term.
    expect(within(row).queryByRole("button")).toBeNull();
    expect(screen.getByRole("listbox")).toHaveAccessibleName(
      "0 courses, 1 not offered this term",
    );
    // And a screen reader hears it, not silence.
    expect(
      await screen.findByText("0 courses, 1 not offered this term"),
    ).toHaveAttribute("aria-live", "polite");
    // Opening it says what it is and when it's offered.
    await user.click(row);
    expect(
      await screen.findByText(/isn't offered in Spring 2027/),
    ).toBeInTheDocument();
    expect(await screen.findByTestId("usually-offered")).toHaveTextContent(
      "Usually offered Fall only · Next likely Fall 2027",
    );
  });

  it("lists the term's own results first, then the ones it doesn't have", async () => {
    const { user, box } = await renderSearch();
    await searchFor(user, box, "cmsc47");
    await screen.findByRole("option", { name: /^CMSC473/ });
    const rows = screen.getAllByRole("option").map((row) => ({
      code:
        row.getAttribute("data-course-result") ??
        row.getAttribute("data-not-offered"),
      greyed: row.hasAttribute("data-not-offered"),
      top: Number.parseFloat(row.style.top),
    }));
    const ordered = [...rows].sort((a, b) => a.top - b.top);
    const firstGrey = ordered.findIndex((r) => r.greyed);
    expect(firstGrey).toBeGreaterThan(0);
    expect(ordered.slice(firstGrey).every((r) => r.greyed)).toBe(true);
    expect(ordered.filter((r) => r.greyed).map((r) => r.code)).toEqual([
      "CMSC471",
      "CMSC473",
      "CMSC474",
    ]);
  });

  it("shows none with a filter on: the file knows no sections", async () => {
    const { user, box } = await renderSearch();
    await searchFor(user, box, "cmsc473");
    await screen.findByRole("option", { name: /^CMSC473/ });
    await pickFilter(user, "Open seats");
    await waitFor(() =>
      expect(
        screen.queryByRole("option", { name: /^CMSC473/ }),
      ).not.toBeInTheDocument(),
    );
  });

  it("hovering a result shows its sections; leaving hides them", async () => {
    const { user, box } = await renderSearch();
    await searchFor(user, box, "cmsc 351");
    const row = await screen.findByRole("option", { name: /^CMSC351/ });
    await user.pointer({ target: row, coords: { x: 10, y: 90 } });
    expect(useUi.getState().hoverCourse).toBe("CMSC351");
    await user.unhover(row);
    expect(useUi.getState().hoverCourse).toBeNull();
  });

  it("a result appearing under a resting pointer doesn't take the cursor", async () => {
    // Results render where "Search for a course" was clicked: the browser
    // fires pointerenter, but the mouse never moved (QA2).
    const { user, box } = await renderSearch();
    await searchFor(user, box, "cmsc 351");
    const row = await screen.findByRole("option", { name: /^CMSC351/ });
    const at = { pointerType: "mouse", clientX: 10, clientY: 120 };
    fireEvent.pointerMove(box, at);
    fireEvent.pointerEnter(row, at);
    // Nor when the browser sends the row a move of its own.
    fireEvent.pointerMove(row, at);
    expect(useUi.getState().hoverCourse).toBeNull();
    expect(row).toHaveAttribute("aria-selected", "false");
  });

  it("a finger on a result doesn't preview it", async () => {
    // iOS Safari drops a tap's click when content appears as it lands.
    const { user, box } = await renderSearch();
    await searchFor(user, box, "cmsc 351");
    const row = await screen.findByRole("option", { name: /^CMSC351/ });
    await user.pointer({ keys: "[TouchA>]", target: row });
    expect(useUi.getState().hoverCourse).toBeNull();
    await user.pointer({ keys: "[/TouchA]", target: row });
  });

  it("drops a hovered result's ghosts when typing takes the result away", async () => {
    const { user, box } = await renderSearch();
    await user.type(box, "cmsc");
    const row = await screen.findByRole("option", { name: /^CMSC351/ });
    // The pointer rests on the row while the person keeps typing: the row
    // goes away without a pointerleave.
    await user.pointer({ target: row, coords: { x: 10, y: 91 } });
    expect(useUi.getState().hoverCourse).toBe("CMSC351");
    await user.type(box, "330", { skipClick: true });
    await waitFor(() => expect(results()).not.toContain("CMSC351"));
    expect(useUi.getState().hoverCourse).toBeNull();
  });

  it("doesn't spell-check course codes", async () => {
    const { box } = await renderSearch();
    expect(box).toHaveAttribute("spellcheck", "false");
  });

  it("↓ moves through results with ghosts, and ↵ opens one", async () => {
    const { user, box } = await renderSearch();
    await searchFor(user, box, "cmsc");
    const first = results()[0];
    const second = results()[1];
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(useUi.getState().hoverCourse).toBe(second);
    await user.keyboard("{ArrowUp}");
    expect(useUi.getState().hoverCourse).toBe(first);
    await user.keyboard("{Enter}");
    expect(currentView().drill).toEqual({
      kind: "course",
      courseCode: first,
    });
    expect(useUi.getState().hoverCourse).toBeNull();
    expect(track).toHaveBeenCalledWith("search_result_opened", {
      position: 0,
    });
  });

  it("keeps the cursor on its course when new seats reorder the list", async () => {
    const { user, box } = await renderSearch();
    act(() => useSearchStore.getState().setSort(TEST_TERM_ID, "seats"));
    await searchFor(user, box, "cmsc4");
    await screen.findByRole("listbox");
    await user.keyboard("{ArrowDown}{ArrowDown}");
    const [first, second] = results();
    const selected = () =>
      screen
        .getByRole("option", { selected: true })
        .getAttribute("data-course-result");
    expect(selected()).toBe(second);

    // A poll: the first course's sections fill, so it goes to the end.
    act(() =>
      useCatalog.setState(({ byTerm }) => {
        const term = byTerm[TEST_TERM_ID];
        if (!term?.seats) throw new Error("No seats yet");
        const seats = Object.fromEntries(
          Object.entries(term.seats.seats).map(([key, tuple]) => [
            key,
            key.startsWith(`${first}-`)
              ? ([0, tuple[1], tuple[2], tuple[3]] as typeof tuple)
              : tuple,
          ]),
        );
        return {
          byTerm: {
            ...byTerm,
            [TEST_TERM_ID]: { ...term, seats: { ...term.seats, seats } },
          },
        };
      }),
    );
    await waitFor(() => expect(results()[0]).toBe(second));
    expect(selected()).toBe(second);
    await user.keyboard("{Enter}");
    expect(currentView().drill).toMatchObject({ courseCode: second });
  });

  it("↓ reaches a greyed row too, with no ghosts, and ↵ opens it", async () => {
    const { user, box } = await renderSearch();
    await searchFor(user, box, "cmsc473");
    const row = await screen.findByRole("option", { name: /^CMSC473/ });
    await user.keyboard("{ArrowDown}");
    expect(box).toHaveAttribute("aria-activedescendant", row.id);
    expect(row).toHaveAttribute("aria-selected", "true");
    // Nothing of it is on the calendar: the term has no sections of it.
    expect(useUi.getState().hoverCourse).toBeNull();
    await user.keyboard("{Enter}");
    expect(currentView().drill).toEqual({
      kind: "course",
      courseCode: "CMSC473",
    });
  });

  it("clicking a result opens its details", async () => {
    const { user, box } = await renderSearch();
    await searchFor(user, box, "algorithms");
    await user.click(await screen.findByRole("option", { name: /^CMSC351/ }));
    expect(currentView().drill).toEqual({
      kind: "course",
      courseCode: "CMSC351",
    });
  });

  it("filter chips narrow the results, fill in, and clear", async () => {
    const { user, box } = await renderSearch();
    await searchFor(user, box, "cmsc");
    const all = matchCount();
    await pickFilter(user, "400-level");
    // The menu's chip counts what's on, and the line over the results says
    // what: those filters have no chip of their own.
    expect(
      screen.getByRole("button", { name: "Filters: 400s" }),
    ).toHaveTextContent("1");
    expect(screen.getByTestId("result-count")).toHaveTextContent(
      /^\d+ courses\s*· 400s$/,
    );
    const narrowed = matchCount();
    expect(narrowed).toBeGreaterThan(0);
    expect(narrowed).toBeLessThan(all);
    expect(results().every((code) => code?.startsWith("CMSC4"))).toBe(true);
    expect(track).toHaveBeenCalledWith("search_filter_changed", {
      filter: "level",
      via: "chip",
    });

    await pickFilter(user, "Open seats");
    expect(
      screen.getByRole("button", { name: "Filters: Open seats, 400s" }),
    ).toHaveTextContent("2");
    expect(matchCount()).toBeLessThanOrEqual(narrowed);

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(matchCount()).toBe(all);
    expect(screen.getByRole("button", { name: "Filters" })).toBeInTheDocument();
  });

  it("Fits my schedule keeps only courses with a section that fits", async () => {
    const { user, box } = await renderSearch();
    await searchFor(user, box, "cmsc");
    await user.click(screen.getByRole("button", { name: "Fits my schedule" }));
    // "4 sections · 2 fit", a one-section course's "… · fits", or yours.
    for (const row of screen.getAllByRole("option"))
      expect(row).toHaveTextContent(/ · ([1-9]\d* fit|fits|On your schedule)/);
    expect(screen.getAllByRole("option").length).toBeGreaterThan(0);
  });

  it("a gen-ed filter alone browses every course that counts", async () => {
    const { user } = await renderSearch();
    await user.click(screen.getByRole("button", { name: "Gen-eds" }));
    await user.click(
      await screen.findByRole("menuitemcheckbox", { name: /^DSSP/ }),
    );
    await user.keyboard("{Escape}");
    const found = results();
    expect(found.length).toBeGreaterThan(0);
    const index = useCatalog.getState().byTerm[TEST_TERM_ID]?.index;
    for (const code of found) {
      const course = code ? index?.courses.get(code) : undefined;
      expect(
        course?.genEds.some((group) => group.some((o) => o.code === "DSSP")),
      ).toBe(true);
    }
  });

  it("names a gen-ed it has no words for, and lets it be turned off", async () => {
    // UMD's newest category, before GEN_ED_LABELS knows it.
    const { user, box } = await renderSearch();
    act(() =>
      useSearchStore.getState().setFilters(TEST_TERM_ID, {
        ...NO_FILTERS,
        genEds: ["DVXX"],
      }),
    );
    await searchFor(user, box, "cmsc");
    const chip = await screen.findByRole("button", { name: "Gen-eds: DVXX" });
    expect(chip).toHaveTextContent("DVXX");
    await user.click(chip);
    await user.click(
      await screen.findByRole("menuitemcheckbox", { name: /DVXX/ }),
    );
    expect(
      useSearchStore.getState().byTerm[TEST_TERM_ID]?.filters.genEds,
    ).toEqual([]);
  });

  it("a GenEd typed in the box becomes its chip, and Backspace takes it off", async () => {
    const { user, box } = await renderSearch();
    await user.type(box, "dshu");
    // Before it's a chip, it already filters.
    const typed = results();
    expect(typed.length).toBeGreaterThan(0);
    await user.type(box, " ");
    expect(box).toHaveValue("");
    expect(
      screen.getByRole("button", { name: "Gen-eds: DSHU" }),
    ).toBeInTheDocument();
    expect(results()).toEqual(typed);
    expect(track).toHaveBeenCalledWith("search_filter_changed", {
      filter: "gen-eds",
      via: "typed",
    });
    const index = useCatalog.getState().byTerm[TEST_TERM_ID]?.index;
    for (const code of results()) {
      const course = code ? index?.courses.get(code) : undefined;
      expect(
        course?.genEds.some((group) => group.some((o) => o.code === "DSHU")),
      ).toBe(true);
    }
    await user.keyboard("{Backspace}");
    expect(screen.getByRole("button", { name: "Gen-eds" })).toBeInTheDocument();
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("Enter turns a level into a filter rather than opening a course", async () => {
    const { user, box } = await renderSearch();
    await user.type(box, "cmsc 400s{Enter}");
    expect(box).toHaveValue("cmsc ");
    expect(
      screen.getByRole("button", { name: "Filters: 400s" }),
    ).toBeInTheDocument();
    expect(results().every((code) => code?.startsWith("CMSC4"))).toBe(true);
    expect(currentView().drill).toBeNull();
  });

  it("x after the department is a digit: cmsc4xx and cmsc4x", async () => {
    const { user, box } = await renderSearch();
    await searchFor(user, box, "cmsc4xx");
    const all = matchCount();
    expect(all).toBeGreaterThan(0);
    expect(results().every((code) => code?.startsWith("CMSC4"))).toBe(true);
    await user.clear(box);
    await searchFor(user, box, "CMSC4X");
    expect(matchCount()).toBe(all);
  });

  it("Esc clears the box before it leaves it", async () => {
    const { user, box } = await renderSearch();
    await user.type(box, "cmsc");
    await user.keyboard("{Escape}");
    expect(box).toHaveValue("");
    expect(box).toHaveFocus();
  });

  it("sorts by course code, and says so", async () => {
    const { user, box } = await renderSearch();
    await searchFor(user, box, "algorithms");
    await user.click(screen.getByRole("button", { name: "Sort: Best match" }));
    await user.click(
      await screen.findByRole("menuitemradio", { name: /^Course code/ }),
    );
    const codes = results();
    expect(codes).toEqual([...codes].sort());
    expect(
      screen.getByRole("button", { name: "Sort: Course code" }),
    ).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith("search_sorted", { sort: "code" });
  });

  it("says when ratings for a sort aren't loaded", async () => {
    const { user, box } = await renderSearch();
    await searchFor(user, box, "cmsc");
    await user.click(screen.getByRole("button", { name: "Sort: Best match" }));
    expect(
      await screen.findByRole("menuitemradio", { name: /^Instructor rating/ }),
    ).toHaveTextContent(/Ratings (load as you open courses|for \d+ of \d+)/);
  });

  it("says what to change when nothing matches", async () => {
    const { user, box } = await renderSearch();
    await user.click(screen.getByRole("button", { name: "Fits my schedule" }));
    await searchFor(user, box, "zzqx");
    const status = await findResultsStatus();
    expect(status).toHaveTextContent(
      /No courses match "zzqx".*Fits my schedule may be hiding it\. If not, try a course code/,
    );
    await user.click(
      within(status).getByRole("button", { name: "Turn it off" }),
    );
    expect(
      screen.getByRole("button", { name: "Fits my schedule" }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(await findResultsStatus()).toHaveTextContent(
      "Not this term, anyway. Try a course code",
    );
  });

  it("offers a gen-ed's courses when its name matches none", async () => {
    const { user, box } = await renderSearch();
    await searchFor(user, box, "natural science lab");
    const status = await findResultsStatus();
    expect(status).toHaveTextContent("Natural Sciences Lab is a gen-ed, DSNL.");
    await user.click(
      within(status).getByRole("button", { name: "Show DSNL courses" }),
    );
    expect(box).toHaveValue("");
    expect(screen.getByRole("button", { name: "Gen-eds: DSNL" })).toBeVisible();
  });

  it("remembers the query and filters per term", async () => {
    const { user, box } = await renderSearch();
    await searchFor(user, box, "stat");
    await pickFilter(user, "Open seats");
    act(() => goTo({ tab: "courses", drill: null }));
    act(() => goTo({ tab: "search", drill: null }));
    await waitFor(() =>
      expect(
        screen.getByRole("combobox", { name: "Search courses" }),
      ).toHaveValue("stat"),
    );
    expect(
      screen.getByRole("button", { name: "Filters: Open seats" }),
    ).toBeInTheDocument();
  });

  it("reports a settled search by its length only", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { user, box } = await renderSearch();
      await user.type(box, "cmsc");
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      const calls = vi
        .mocked(track)
        .mock.calls.filter(([name]) => name === "search_performed");
      expect(calls).toHaveLength(1);
      expect(calls[0]?.[1]).toEqual({
        queryLength: 4,
        results: expect.any(Number),
        filtered: false,
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
