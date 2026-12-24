import "fake-indexeddb/auto";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { use } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildCatalogIndex } from "~/core/catalog";
import {
  courseColors,
  planCourseColors,
  planCourseMeetings,
} from "~/core/color";
import { plansInTerm } from "~/core/plans";
import type { GenerateDraftItem, GenerateResult } from "~/core/schema";
import { createEmptyPlan, redo, undo } from "~/features/schedule/actions";
import { currentView, goTo, openDrill } from "~/features/schedule/schedule-nav";
import type { ShellRoutes } from "~/features/schedule/test-utils";
import { currentPath, renderShell } from "~/features/schedule/test-utils";
import {
  aBlock,
  aCourse,
  aFourYear,
  aFourYearEntry,
  aFourYearWildcardEntry,
  demoBlocks,
  demoCourseColors,
  demoPlan,
  demoPlans,
  fixtureTermId,
} from "~/fixtures";
import { track } from "~/lib/analytics";
import { useCatalog } from "~/state/catalog-store";
import { fourYearLinkDb } from "~/state/four-year-link";
import { EMPTY_DRAFT, useGenerateDrafts } from "~/state/generate-drafts";
import { loadCampus } from "~/state/testing";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import {
  createInProcessGenerator,
  type Generator,
  GeneratorUnavailable,
} from "~/worker/generator";
import { GeneratePanel } from "./generate-panel";
import { ResultDetails } from "./result-details";
import { LIVE_RUN_DELAY_MS, setGenerator, useGenerateRun } from "./run-store";

const panels: ShellRoutes = {
  tabs: { generate: GeneratePanel },
  drills: { "generated-plan": ResultDetails },
};

/** A drill-in's chunk still on its way: its view never comes. */
const NEVER = new Promise<never>(() => undefined);
function StillLoading(): null {
  use(NEVER);
  return null;
}

/** The same, with a result's details that haven't arrived. */
const detailsLoading: ShellRoutes = {
  ...panels,
  drills: { "generated-plan": StillLoading },
};

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

/** The shell on the demo plans with the Generate tab open. */
async function renderGenerate(routes: ShellRoutes = panels) {
  const view = await renderShell({ routes: [routes] });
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
    goTo({ tab: "generate", drill: null });
  });
  return view;
}

/**
 * An empty form, as after removing every course: the tests that build a
 * list from nothing start here, since an untouched form shows Schedule A's.
 */
const emptyForm = () =>
  act(() => useGenerateDrafts.getState().setDraft(fixtureTermId, EMPTY_DRAFT));

const termPlans = () => plansInTerm(useWorkspace.getState(), fixtureTermId);
const draft = () => useGenerateDrafts.getState().drafts[fixtureTermId];
/** Required courses, typed into the form directly (quick to search). */
const setCourses = (...codes: string[]) =>
  useGenerateDrafts.getState().setDraft(fixtureTermId, {
    ...EMPTY_DRAFT,
    items: codes.map((courseCode) => ({
      kind: "course",
      courseCode,
      required: true,
    })),
  });
const courseField = () =>
  screen.getByRole("combobox", { name: "Add a course" });

async function addCourse(
  user: Awaited<ReturnType<typeof renderGenerate>>["user"],
  query: string,
) {
  await user.click(courseField());
  await user.keyboard(query);
  await screen.findByRole("listbox", { name: "Suggested courses" });
  await user.keyboard("{Enter}");
}

type User = Awaited<ReturnType<typeof renderGenerate>>["user"];

/** Opens the Add from menu under the course list. */
async function openAddFrom(user: User) {
  await user.click(screen.getByRole("button", { name: /^Add from/ }));
  await screen.findByRole("menu");
}

/** An item of the Add from menu, with the menu open. */
async function addFrom(user: User, name: RegExp) {
  await openAddFrom(user);
  return screen.findByRole("menuitem", { name });
}

/**
 * The courses matching `codes` a result's row names, checking that each is
 * there once: by its times where they tell the row apart, else after "with".
 */
function namedOnce(row: HTMLElement, codes: RegExp): string[] {
  const words = row.textContent ?? "";
  const named = words.match(codes) ?? [];
  expect(new Set(named).size, words).toBe(named.length);
  const timed = Array.from(
    row.querySelectorAll("[data-result-class]"),
    (c) => c.textContent ?? "",
  );
  const rest = named.filter((code) => !timed.some((t) => t.includes(code)));
  if (rest.length > 0)
    expect(words.replace(/\s+/g, " ")).toContain(`with ${rest.join(" + ")}`);
  return named;
}

/** Moves the mouse over a row, to somewhere it wasn't (`x`). */
const point = (user: User, target: HTMLElement, x: number) =>
  user.pointer({ target, coords: { x, y: 0 } });

describe("Generate", () => {
  beforeEach(() => {
    localStorage.clear();
    useGenerateRun.getState().reset();
    setGenerator(createInProcessGenerator());
    vi.mocked(track).mockClear();
  });
  afterEach(() => {
    setGenerator(null);
    vi.restoreAllMocks();
  });

  it("keeps the plan's courses when a link's filter is there before the plan is", async () => {
    const { router } = await renderShell({ routes: [panels] });
    await act(async () => {
      await router.navigate({
        to: "/schedule/generate",
        search: { start: 1260 },
      });
      await useCatalog.getState().ensureTerm(fixtureTermId);
    });
    // The page is up and the plan isn't in yet: nothing saved.
    expect(draft()).toBeUndefined();
    act(() => {
      useWorkspace.setState({
        plans: [...demoPlans],
        blocks: [...demoBlocks],
        activePlanByTerm: { [fixtureTermId]: demoPlan.id },
      });
      useUi.setState({ restored: true });
    });
    await waitFor(() => expect(draft()?.mustHaves.earliestStart).toBe(1260));
    expect(draft()?.items).toHaveLength(demoPlan.courses.length);
  });

  it("waits for saved inputs and respects an intentionally empty draft when restoring an option", async () => {
    await renderGenerate();
    act(() =>
      goTo({
        tab: "generate",
        drill: { kind: "generated-plan", resultId: "CMSC351-0301" },
      }),
    );
    expect(await screen.findByText("Finding this schedule…")).toBeVisible();
    act(() => {
      useGenerateDrafts.getState().setDraft(fixtureTermId, EMPTY_DRAFT);
      useUi.setState({ restored: true });
    });
    expect(
      await screen.findByText("That option is no longer available."),
    ).toBeVisible();
    expect(useGenerateRun.getState().status.kind).toBe("idle");
    expect(courseField()).toBeVisible();
    expect(draft()).toEqual(EMPTY_DRAFT);
  });

  it("keeps its suggestions while a newer catalog's index is built", async () => {
    const { user } = await renderGenerate();
    emptyForm();
    await user.click(courseField());
    await user.keyboard("CMSC35");
    await screen.findByRole("option", { name: /^CMSC351/ });
    act(() =>
      useCatalog.setState(({ byTerm }) => {
        const term = byTerm[fixtureTermId];
        if (!term) throw new Error("No term yet");
        const index = buildCatalogIndex(fixtureTermId, [
          ...term.index.courses.values(),
          aCourse({ code: "CMSC359", title: "Just Added" }),
        ]);
        return { byTerm: { ...byTerm, [fixtureTermId]: { ...term, index } } };
      }),
    );
    expect(screen.getByRole("option", { name: /^CMSC351/ })).toBeVisible();
    expect(
      await screen.findByRole("option", { name: /^CMSC359/ }),
    ).toBeVisible();
  });

  it("adds courses from suggestions and switches them between required and optional", async () => {
    const { user } = await renderGenerate();
    emptyForm();
    await addCourse(user, "CMSC35");
    expect(draft()?.items).toEqual([
      { kind: "course", courseCode: "CMSC351", required: true },
    ]);
    const chip = screen.getByRole("combobox", { name: "CMSC351: required" });
    await user.click(chip);
    await user.click(await screen.findByRole("option", { name: "Optional" }));
    expect(draft()?.items[0]).toMatchObject({ required: false });
    await user.click(screen.getByRole("button", { name: "Remove CMSC351" }));
    expect(draft()?.items).toEqual([]);
  });

  it("starts with the open plan's courses: placed ones required, bookmarked ones optional", async () => {
    const { user } = await renderGenerate();
    const planItems = demoPlan.courses.map((c) => ({
      kind: "course",
      courseCode: c.courseCode,
      required: c.sectionCode !== null,
    }));
    for (const c of demoPlan.courses)
      expect(
        screen.getByRole("combobox", {
          name: `${c.courseCode}: ${c.sectionCode !== null ? "required" : "optional"}`,
        }),
      ).toBeVisible();
    expect(screen.getByText("From Schedule A.")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Generate schedules" }),
    ).toBeEnabled();
    // Shown, not stored: it follows the plan until the first change.
    expect(draft()).toBeUndefined();

    await user.click(screen.getByRole("button", { name: "Remove MUSC130" }));
    expect(draft()?.items).toEqual(
      planItems.filter((i) => i.courseCode !== "MUSC130"),
    );
    expect(screen.queryByText("From Schedule A.")).toBeNull();
    // Add from offers back what's missing.
    await user.click(await addFrom(user, /Schedule A's courses/));
    expect(draft()?.items).toEqual([
      ...planItems.filter((i) => i.courseCode !== "MUSC130"),
      { kind: "course", courseCode: "MUSC130", required: false },
    ]);
    await openAddFrom(user);
    expect(
      screen.queryByRole("menuitem", { name: /Schedule A's courses/ }),
    ).toBeNull();
  });

  it("keeps saying where the list came from until a course is added or removed", async () => {
    const { user } = await renderGenerate();
    // A filter, then a Required: the courses are still Schedule A's, and
    // the words going would pull Filters up under the pointer.
    await user.click(
      screen.getByRole("combobox", { name: /^No classes before/ }),
    );
    await user.click(await screen.findByRole("option", { name: "10am" }));
    expect(draft()?.mustHaves.earliestStart).not.toBeNull();
    expect(screen.getByText("From Schedule A.")).toBeVisible();
    await user.click(
      screen.getByRole("combobox", { name: "CMSC351: required" }),
    );
    await user.click(await screen.findByRole("option", { name: "Optional" }));
    expect(
      screen.getByRole("combobox", { name: "CMSC351: optional" }),
    ).toBeVisible();
    expect(screen.getByText("From Schedule A.")).toBeVisible();
    await addCourse(user, "CMSC132");
    expect(screen.getByTestId("gen-course-CMSC132")).toBeVisible();
    expect(screen.queryByText("From Schedule A.")).toBeNull();
  });

  it("never replaces a list someone built, even an emptied one", async () => {
    const { user } = await renderGenerate();
    act(() => setCourses("CMSC132"));
    expect(
      screen.getByRole("combobox", { name: "CMSC132: required" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("combobox", { name: "CMSC351: required" }),
    ).toBeNull();
    expect(screen.queryByText("From Schedule A.")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Remove CMSC132" }));
    expect(draft()?.items).toEqual([]);
    expect(await addFrom(user, /Schedule A's courses/)).toBeVisible();
  });

  it("never disables Generate schedules: with nothing to fit, it says what's missing", async () => {
    const { user } = await renderGenerate();
    emptyForm();
    const button = screen.getByRole("button", { name: "Generate schedules" });
    expect(button).toBeEnabled();
    expect(screen.queryByText("Add a course first")).toBeNull();
    await user.click(button);
    expect(courseField()).toHaveFocus();
    expect(screen.getByText("Add a course first")).toBeVisible();
    expect(useGenerateRun.getState().status.kind).toBe("idle");
    // A course takes the words away.
    await addCourse(user, "CMSC35");
    expect(screen.queryByText("Add a course first")).toBeNull();
  });

  it("draws a course's sections on the calendar while its row is pointed at", async () => {
    const { user } = await renderGenerate();
    act(() => setCourses("CMSC351", "STAT400"));
    const row = screen.getByTestId("gen-course-STAT400");
    await user.hover(row);
    expect(useUi.getState().hoverCourse).toBe("STAT400");
    await user.unhover(row);
    expect(useUi.getState().hoverCourse).toBeNull();
    // Tabbing to the row's buttons does the same.
    within(row).getByRole("combobox", { name: "STAT400: required" }).focus();
    expect(useUi.getState().hoverCourse).toBe("STAT400");
  });

  it("takes a removed course's sections off the calendar, and keeps the keyboard's place", async () => {
    const { user } = await renderGenerate();
    act(() => setCourses("CMSC351", "STAT400"));
    const row = screen.getByTestId("gen-course-STAT400");
    await user.hover(row);
    expect(useUi.getState().hoverCourse).toBe("STAT400");
    // Gone from under the pointer, which never says it left.
    act(() => setCourses("CMSC351"));
    expect(screen.queryByTestId("gen-course-STAT400")).toBeNull();
    expect(useUi.getState().hoverCourse).toBeNull();

    act(() => setCourses("CMSC351", "STAT400"));
    const again = screen.getByTestId("gen-course-STAT400");
    act(() =>
      within(again)
        .getByRole("button", { name: /^Remove/ })
        .focus(),
    );
    await user.keyboard("{Enter}");
    expect(screen.queryByTestId("gen-course-STAT400")).toBeNull();
    expect(screen.getByTestId("gen-course-CMSC351")).toContainElement(
      document.activeElement as HTMLElement,
    );
  });

  it("opens a course from its row, and comes back to the form as it was", async () => {
    const { user, router } = await renderGenerate();
    act(() => setCourses("CMSC351", "STAT400"));
    const row = within(screen.getByTestId("gen-course-STAT400"));
    // Its own controls stay theirs.
    await user.click(row.getByRole("combobox", { name: "STAT400: required" }));
    await user.click(await screen.findByRole("option", { name: "Optional" }));
    expect(currentPath()).toBe("/schedule/generate");

    await user.click(row.getByRole("button", { name: /^STAT400/ }));
    await waitFor(() =>
      expect(currentPath()).toMatch(/^\/schedule\/course\/STAT400/),
    );
    act(() => router.history.back());
    await waitFor(() => expect(currentPath()).toBe("/schedule/generate"));
    expect(
      row.getByRole("combobox", { name: "STAT400: optional" }),
    ).toBeVisible();
  });

  it("lights up only the rows that open something", async () => {
    await renderGenerate();
    act(() => setCourses("STAT400", "CMSC999"));
    expect(screen.getByTestId("gen-course-STAT400")).not.toHaveAttribute(
      "data-glide-still",
    );
    const missing = await screen.findByText(/^Not offered in/);
    const row = screen.getByTestId("gen-course-CMSC999");
    expect(row).toContainElement(missing);
    expect(row).toHaveAttribute("data-glide-still");
    expect(within(row).queryByRole("button", { name: /^CMSC999/ })).toBeNull();
  });

  it("stops a course's title at two lines, whole to a screen reader and in its tooltip", async () => {
    await renderGenerate();
    act(() => setCourses("STAT400"));
    const title = "Applied Probability and Statistics I";
    const detail = screen
      .getByTestId("gen-course-STAT400")
      .querySelector("[data-row-detail]");
    expect(detail).toHaveClass("line-clamp-2");
    expect(detail).toHaveTextContent(title);
    expect(detail).toHaveAttribute("data-tooltip", title);
  });

  it("generates from the four-year plan's semester, placeholders and all", async () => {
    const db = fourYearLinkDb();
    await db.fourYear.clear();
    await db.fourYear.put(
      aFourYear({
        entries: [
          aFourYearEntry({ id: "entry_one", code: "CMSC351" }),
          aFourYearEntry({ id: "entry_two", code: "STAT400" }),
          aFourYearWildcardEntry({ id: "entry_wild" }),
        ],
      }),
    );
    const { user } = await renderGenerate();
    await emptyForm();
    const from = await addFrom(user, /Four-year plan/);
    // What it draws from, in the item's own line.
    expect(from).toHaveTextContent("CMSC351, STAT400, Any CMSC 400-level");
    await user.click(from);
    expect(draft()?.items).toEqual([
      { kind: "course", courseCode: "CMSC351", required: true },
      { kind: "course", courseCode: "STAT400", required: true },
      {
        kind: "wildcard",
        wildcard: { kind: "pattern", pattern: "CMSC4XX" },
        required: true,
        count: 1,
      },
    ]);
    expect(track).toHaveBeenCalledWith("four_year_handoff", {
      outcome: "generated",
    });
    await waitFor(() =>
      expect(useGenerateRun.getState().status.kind).toBe("done"),
    );
    await db.fourYear.clear();
  });

  it("starts an untouched form with the four-year plan's semester too", async () => {
    const db = fourYearLinkDb();
    await db.fourYear.clear();
    await db.fourYear.put(
      aFourYear({
        entries: [
          aFourYearEntry({ id: "entry_one", code: "CMSC351" }),
          aFourYearEntry({ id: "entry_two", code: "MATH240" }),
        ],
      }),
    );
    const { user } = await renderGenerate();
    expect(
      await screen.findByText("From Schedule A and your four-year plan."),
    ).toBeVisible();
    // Schedule A's courses, then what the semester adds; nothing twice.
    expect(screen.getByTestId("gen-course-MATH240")).toBeVisible();
    expect(screen.getAllByTestId("gen-course-CMSC351")).toHaveLength(1);
    // Everything's already listed: Add from doesn't offer it again.
    await openAddFrom(user);
    expect(
      screen.queryByRole("menuitem", { name: /Four-year plan/ }),
    ).toBeNull();
    await db.fourYear.clear();
  });

  it("offers nothing from the four-year plan without one", async () => {
    await fourYearLinkDb().fourYear.clear();
    const { user } = await renderGenerate();
    await screen.findByRole("combobox", { name: "Add a course" });
    await openAddFrom(user);
    expect(
      screen.queryByRole("menuitem", { name: /Four-year plan/ }),
    ).toBeNull();
  });

  it("builds a pick-N group", async () => {
    const { user } = await renderGenerate();
    emptyForm();
    await user.click(await addFrom(user, /Pick one of several/));
    const group = screen.getByRole("group", { name: "Pick 1 of these" });
    const field = within(group).getByRole("combobox");
    for (const q of ["MUSC130", "PHIL140"]) {
      await user.click(field);
      await user.keyboard(q);
      await within(group).findByRole("listbox");
      await user.keyboard("{Enter}");
    }
    await user.click(within(group).getByRole("button", { name: "One more" }));
    expect(draft()?.items).toEqual([
      {
        kind: "pick",
        id: expect.any(String),
        count: 2,
        courses: [{ courseCode: "MUSC130" }, { courseCode: "PHIL140" }],
      },
    ]);
    expect(
      within(group).getByRole("button", { name: "One more" }),
    ).toBeDisabled();
  });

  it("says when a run fails, and Try again runs it again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const working = createInProcessGenerator();
    let fail = true;
    setGenerator({
      run: (request, input, onProgress) =>
        fail
          ? {
              result: Promise.reject(new Error("worker crashed")),
              cancel: () => {},
            }
          : working.run(request, input, onProgress),
    });
    const { user } = await renderGenerate();
    act(() => setCourses("CMSC351", "CMSC330"));
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    expect(
      await screen.findByText("Couldn't generate schedules. Try again."),
    ).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("list", { name: "Generated schedules" }),
    ).toBeInTheDocument();
  });

  it("offers Reload when a new version removed the generator's script", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const reload = vi
      .spyOn(window.location, "reload")
      .mockImplementation(() => {});
    setGenerator({
      run: () => ({
        result: Promise.reject(new GeneratorUnavailable()),
        cancel: () => {},
      }),
    });
    const { user } = await renderGenerate();
    act(() => setCourses("CMSC351"));
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    expect(
      await screen.findByText(
        /Terpsicle has a new version\. Reload to get it\./,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Reload" }));
    expect(reload).toHaveBeenCalledOnce();
    reload.mockRestore();
  });

  it("builds every row the same, leaves the comparison to the details, and names the option once", async () => {
    const { user } = await renderGenerate();
    act(() => setCourses("CMSC351", "CMSC330", "STAT400"));
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    const list = await screen.findByRole("list", {
      name: "Generated schedules",
    });
    const rows = within(list).getAllByTestId("generated-plan");
    // Its days and hours first, then what's under them, in that order, to
    // a screen reader too.
    for (const [i, row] of rows.entries()) {
      const open = within(row).getByRole("button");
      const said = [...row.querySelectorAll("[data-phrase]")].map((p) =>
        (p.textContent ?? "").replace(/^ · /, ""),
      );
      expect(open).toHaveAccessibleName(`Option ${i + 1}: ${said.join(" · ")}`);
      expect(said[0]).toMatch(/off$|days?$/);
    }
    const at = 1;
    const open = within(rows[at] as HTMLElement).getByRole("button");
    await user.click(open);
    expect(
      screen.getByText(/^\d+, compared with Schedule A$/),
    ).toBeInTheDocument();
    // The details mark what changed from that plan; the list doesn't.
    expect(
      screen.getByRole("list", { name: "Courses and sections" }),
    ).toHaveTextContent(/New|Was /);
    // "Option N" on screen once, in the header beside Back; the heading
    // is for a screen reader.
    expect(
      screen.getByRole("heading", { name: `Option ${at + 1}` }),
    ).toHaveClass("sr-only");
  });

  it("generates ranked plans, opens one by its arrow, and adds it as the next plan", async () => {
    const { user } = await renderGenerate();
    act(() => setCourses("CMSC351", "CMSC330", "STAT400"));
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    const list = await screen.findByRole("list", {
      name: "Generated schedules",
    });
    expect(track).toHaveBeenCalledWith(
      "generate_run",
      expect.objectContaining({ courses: 3, relaxed: false, live: false }),
    );
    // No ticking plans to save several: each row has one arrow.
    expect(within(list).queryByRole("checkbox")).not.toBeInTheDocument();
    const rows = within(list).getAllByTestId("generated-plan");
    expect(within(rows[0] as HTMLElement).getAllByRole("button")).toHaveLength(
      1,
    );

    await user.click(screen.getByRole("button", { name: /^Option 1: / }));
    expect(
      screen.getByText("Option 1", { selector: "[aria-current=page]" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Back to Generate" }),
    ).toBeVisible();
    expect(useUi.getState().previewPlan?.label).toBe("Option 1");
    expect(screen.getByText("Previewing Option 1.")).toBeVisible();
    expect(track).toHaveBeenCalledWith("generate_result_previewed", {
      rank: 1,
    });

    // Every course and section, with what we know of it.
    const sections = screen.getByRole("list", {
      name: "Courses and sections",
    });
    const { status } = useGenerateRun.getState();
    if (status.kind !== "done") throw new Error("the run should be done");
    const keys = status.result.results[0]?.sections ?? [];
    expect(keys).toHaveLength(3);
    for (const key of keys) {
      const row = within(sections).getByTestId(`result-section-${key}`);
      const { section } = useCatalog
        .getState()
        .byTerm[fixtureTermId]?.index.sections.get(key) ?? {
        section: null,
      };
      expect(row).toHaveTextContent(key.split("-")[1] ?? "");
      expect(row).toHaveTextContent(
        section?.instructors[0] ?? "Instructor TBA",
      );
      expect(row).toHaveTextContent(/Seats \d+ · Open \d+|Seats unknown/);
      // At a 320px sidebar (review round 17): its phrases wrap only whole
      // ("★" alone at a line's end), a room is never cut ("ARM …"), and
      // the title leaves no lone last word.
      const phrases = row.querySelector("[data-phrase-line]");
      expect(phrases).not.toBeNull();
      expect(phrases).toHaveTextContent(
        section?.instructors[0] ?? "Instructor TBA",
      );
      expect(row.querySelector(".truncate")).toBeNull();
      expect(row.querySelector("[title]")).toHaveClass("text-pretty");
    }

    const before = termPlans().length;
    await user.click(screen.getByRole("button", { name: "Add as Schedule C" }));
    expect(termPlans()).toHaveLength(before + 1);
    const saved = termPlans().at(-1);
    expect(useWorkspace.getState().activePlanByTerm[fixtureTermId]).toBe(
      saved?.id,
    );
    expect(saved?.name).toBe("Schedule C");
    expect(useUi.getState().previewPlan).toBeNull();
    expect(currentView().drill).toBeNull();
    expect(track).toHaveBeenCalledWith("generate_plans_saved", { count: 1 });
    expect(await screen.findByText("Added Schedule C")).toBeVisible();
    act(() => {
      useWorkspace.getState().undo();
    });
    expect(termPlans()).toHaveLength(before);
  });

  // The first time anyone generates, the open schedule is the empty one the
  // app made. A second beside it left that one main, so Home, Chat and Plan
  // still said there were no classes.
  it.each([
    ["with nothing in the term", []],
    ["with a block in the term", [...demoBlocks]],
  ])("fills an empty schedule, %s", async (_, blocks) => {
    const { user } = await renderGenerate();
    const empty = { ...demoPlan, courses: [] };
    act(() => {
      useWorkspace.setState({ plans: [empty], blocks, colors: {} });
      setCourses("CMSC351", "CMSC330", "STAT400");
    });
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    await user.click(
      await screen.findByRole("button", { name: /^Option 1: / }),
    );
    // Nothing to compare with, so nothing says how it differs.
    expect(screen.getByText("Previewing Option 1.")).toBeVisible();
    expect(
      screen.queryByText(/compared with|than Schedule|same as|differ|^New$/),
    ).toBeNull();
    const shown = useUi.getState().previewPlan?.plan.courses ?? [];
    expect(shown).toHaveLength(3);
    const previewed = courseColors(shown.map(planCourseMeetings), {});

    await user.click(screen.getByRole("button", { name: "Add to Schedule A" }));
    expect(termPlans()).toEqual([
      { ...empty, courses: shown, updatedAt: expect.any(String) },
    ]);
    expect(useWorkspace.getState().blocks).toEqual(blocks);
    // In the colors the week previewed it in.
    expect(useWorkspace.getState().colors).toEqual(previewed);
    expect(await screen.findByText("Added to Schedule A")).toBeVisible();

    // One Undo: the empty schedule, with the results still there.
    act(() => void undo("toast"));
    expect(termPlans()).toEqual([empty]);
    expect(
      screen.getByRole("list", { name: "Generated schedules" }),
    ).toBeVisible();
  });

  it("adds a new schedule beside one with only a bookmark, in the colors it previewed", async () => {
    const { user } = await renderGenerate();
    const bookmarked = {
      ...demoPlan,
      courses: [{ courseCode: "ENGL101", sectionCode: null, snapshot: null }],
    };
    act(() => {
      useWorkspace.setState({
        plans: [bookmarked],
        colors: { ENGL101: "blue" },
      });
      setCourses("CMSC351", "CMSC330", "STAT400");
    });
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    await user.click(
      await screen.findByRole("button", { name: /^Option 1: / }),
    );
    const shown = useUi.getState().previewPlan?.plan.courses ?? [];
    const previewed = courseColors(shown.map(planCourseMeetings), {
      ENGL101: "blue",
    });
    await user.click(screen.getByRole("button", { name: "Add as Schedule B" }));
    const [first, added] = termPlans();
    expect(first).toEqual(bookmarked);
    expect(added?.courses).toEqual(shown);
    if (!added) throw new Error("expected a second schedule");
    expect(
      planCourseColors(added, useWorkspace.getState().colors),
    ).toMatchObject(previewed);
  });

  // The details are a drill-in whose chunk and first render can come
  // seconds later on a slow phone; the week waited for them to publish the
  // option, and moved as they did, with no tap near it (Screens, CLS).
  it("draws the opened schedule on the week as it opens, before its details arrive", async () => {
    const { user } = await renderGenerate(detailsLoading);
    act(() => setCourses("CMSC351", "CMSC330", "STAT400"));
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    await screen.findByRole("list", { name: "Generated schedules" });
    const { status } = useGenerateRun.getState();
    if (status.kind !== "done") throw new Error("the run should be done");
    const [first, second] = status.result.results;
    if (!first || !second) throw new Error("expected two results");
    const classesOf = (sections: readonly string[]) =>
      sections.flatMap((key) =>
        screen.queryAllByRole("button", {
          name: new RegExp(`^${key.replace("-", " ")}[,:]`),
        }),
      );
    await act(async () =>
      openDrill({ kind: "generated-plan", resultId: first.id }),
    );
    // Nothing has published it: the week has it from the address.
    expect(useUi.getState().previewPlan).toBeNull();
    expect(screen.getByText("Previewing Option 1.")).toBeVisible();
    for (const key of first.sections)
      expect(classesOf([key]), key).not.toHaveLength(0);
    // Stepping to the next one is that one at once, too.
    await act(async () =>
      openDrill({ kind: "generated-plan", resultId: second.id }),
    );
    expect(screen.getByText("Previewing Option 2.")).toBeVisible();
    for (const key of second.sections)
      expect(classesOf([key]), key).not.toHaveLength(0);
  });

  it("gives a variable-credit course's range, as Courses does once it's added", async () => {
    const { user } = await renderGenerate();
    act(() => {
      useCatalog.setState(({ byTerm }) => {
        const term = byTerm[fixtureTermId];
        if (!term) throw new Error("No term yet");
        const courses = [...term.index.courses.values()].map((c) =>
          c.code === "STAT400" ? { ...c, credits: { min: 1, max: 6 } } : c,
        );
        const index = buildCatalogIndex(fixtureTermId, courses);
        return { byTerm: { ...byTerm, [fixtureTermId]: { ...term, index } } };
      });
      setCourses("CMSC351", "STAT400");
    });
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    await user.click(
      await screen.findByRole("button", { name: /^Option 1: / }),
    );
    const credits = await screen.findByText("Credits", { selector: "dt" });
    expect(credits.nextElementSibling).toHaveTextContent(/^4–9$/);
  });

  it("steps to the next schedule from the open one, Back still the list", async () => {
    const { user } = await renderGenerate();
    act(() => setCourses("CMSC351", "CMSC330", "STAT400"));
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    await user.click(
      await screen.findByRole("button", { name: /^Option 1: / }),
    );
    const next = screen.getByRole("button", { name: "Next schedule" });
    const previous = screen.getByRole("button", { name: "Previous schedule" });
    const count = screen.getByText(/^1 of \d+$/);
    expect(count).toHaveTextContent(/^1 of \d+$/);
    // Nothing before the first, and pressing there goes nowhere.
    expect(previous).toHaveAttribute("aria-disabled", "true");
    await user.click(previous);
    expect(count).toHaveTextContent(/^1 of /);

    await user.click(next);
    expect(useUi.getState().previewPlan?.label).toBe("Option 2");
    expect(count).toHaveTextContent(/^2 of /);
    // The same button, still under the finger and in focus.
    expect(next).toHaveFocus();
    await user.click(previous);
    expect(useUi.getState().previewPlan?.label).toBe("Option 1");

    await user.click(next);
    await user.click(screen.getByRole("button", { name: "Back to Generate" }));
    expect(currentPath()).toBe("/schedule/generate?view=results");
    expect(
      screen.getByRole("list", { name: "Generated schedules" }),
    ).toBeVisible();
  });

  it("previews a result on the calendar while the mouse is over it", async () => {
    const { user } = await renderGenerate();
    act(() => setCourses("CMSC351", "CMSC330", "STAT400"));
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    const list = await screen.findByRole("list", {
      name: "Generated schedules",
    });
    const [first, second] = within(list).getAllByTestId("generated-plan");
    if (!first || !second) throw new Error("expected two results");
    // The list landing under a mouse at rest is not pointing at a row.
    fireEvent.pointerEnter(first, { pointerType: "mouse" });
    expect(useUi.getState().previewPlan).toBeNull();
    await point(user, second, 1);
    expect(useUi.getState().previewPlan?.label).toBe("Option 2");
    expect(screen.getByText("Previewing Option 2.")).toBeVisible();
    await point(user, first, 2);
    expect(useUi.getState().previewPlan?.label).toBe("Option 1");
    await user.unhover(first);
    expect(useUi.getState().previewPlan).toBeNull();
    // Nothing is saved or opened by looking.
    expect(currentView().drill).toBeNull();
  });

  it("starts over with a new empty schedule, and Undo puts it all back", async () => {
    const { user } = await renderGenerate();
    act(() => setCourses("CMSC351", "CMSC330", "STAT400"));
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    await screen.findByRole("list", { name: "Generated schedules" });
    const built = draft();
    act(() => createEmptyPlan(fixtureTermId));
    // Those results were made for the other schedule.
    expect(
      await screen.findByRole("button", { name: "Generate schedules" }),
    ).toBeVisible();
    expect(screen.queryByRole("list", { name: "Generated schedules" })).toBe(
      null,
    );
    expect(currentPath()).not.toContain("view=results");
    expect(draft()).toBeUndefined();
    expect(screen.queryByRole("combobox", { name: /^CMSC351: / })).toBeNull();
    // The list someone built comes back with the schedule it was for.
    act(() => void undo("shortcut"));
    expect(draft()).toEqual(built);
    // Redo is a new empty schedule again, and Undo the same list.
    act(() => void redo());
    expect(draft()).toBeUndefined();
    act(() => void undo("shortcut"));
    expect(draft()).toEqual(built);
  });

  it("leaves the list alone when the empty schedule was deleted, not undone", async () => {
    await renderGenerate();
    act(() => setCourses("CMSC351", "CMSC330"));
    let empty = "";
    act(() => {
      const before = new Set(useWorkspace.getState().plans.map((p) => p.id));
      createEmptyPlan(fixtureTermId);
      empty =
        useWorkspace.getState().plans.find((p) => !before.has(p.id))?.id ?? "";
    });
    const now = "2027-01-02T00:00:00.000Z";
    const { dispatch } = useWorkspace.getState();
    const [kept] = useWorkspace.getState().plans;
    if (!kept) throw new Error("no schedule");
    act(() => {
      dispatch(
        {
          type: "plan/delete",
          planId: empty,
          replacementId: "unused-plan",
          now,
        },
        "Deleted it",
      );
      setCourses("STAT400");
      dispatch(
        { type: "plan/rename", planId: kept.id, name: "Mine", now },
        "Renamed it",
      );
    });
    const built = draft();
    // The rename, then the delete: the empty schedule is back.
    act(() => void undo("shortcut"));
    expect(draft()).toEqual(built);
    act(() => void undo("shortcut"));
    expect(useWorkspace.getState().plans.some((p) => p.id === empty)).toBe(
      true,
    );
    expect(draft()).toEqual(built);
    act(() => void redo());
    expect(draft()).toEqual(built);
  });

  it("a run still going stops with a new empty schedule", async () => {
    const { user } = await renderGenerate();
    const cancel = vi.fn();
    let land: (r: GenerateResult) => void = () => {};
    setGenerator({
      run: () => ({
        result: new Promise((resolve) => {
          land = resolve;
        }),
        cancel,
      }),
    });
    act(() => setCourses("CMSC351"));
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    await waitFor(() =>
      expect(useGenerateRun.getState().status.kind).toBe("running"),
    );
    act(() => createEmptyPlan(fixtureTermId));
    expect(cancel).toHaveBeenCalled();
    await act(async () => land({} as GenerateResult));
    expect(useGenerateRun.getState().status.kind).toBe("idle");
  });

  it("keeps a copied results link's filters, though its results aren't here", async () => {
    await renderShell({
      routes: [panels],
      path: "/schedule/generate?view=results&start=780&prefer=later-starts",
    });
    await waitFor(() => expect(currentPath()).not.toMatch(/view=/));
    // The form takes them once this browser's plans are in.
    act(() => {
      useWorkspace.setState({
        plans: [...demoPlans],
        activePlanByTerm: { [fixtureTermId]: demoPlan.id },
      });
      useUi.setState({ restored: true });
    });
    expect(currentPath()).toMatch(/start=780/);
    expect(currentPath()).toMatch(/prefer=later-starts/);
    await waitFor(() => expect(draft()?.mustHaves.earliestStart).toBe(780));
  });

  it("suggests what to loosen when nothing fits, and applying one generates again", async () => {
    const { user } = await renderGenerate();
    act(() =>
      useGenerateDrafts.getState().setDraft(fixtureTermId, {
        items: [
          { kind: "course", courseCode: "CMSC351", required: true },
          { kind: "course", courseCode: "CMSC330", required: true },
        ],
        mustHaves: {
          earliestStart: 21 * 60,
          latestEnd: null,
          daysOff: [],
          enoughTravelTime: true,
          openSeatsOnly: false,
          respectBlocks: true,
          credits: { min: null, max: null },
        },
        rankBy: { preset: "compact" },
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    const nothing = await screen.findByTestId("nothing-fits");
    expect(nothing).toHaveTextContent(/^No schedule fits both/);
    expect(screen.getByRole("heading", { name: "Results" })).toBeVisible();
    // The one loosening that helps is the empty state's own button, under
    // what it would unlock.
    const promised = /One change finds (\d+) schedules?\./.exec(
      nothing.textContent ?? "",
    )?.[1];
    const relax = within(nothing).getByRole("button", {
      name: /^Allow classes before 9pm/,
    });
    // The address names the filter, so a reload or a copied link keeps it.
    expect(currentPath()).toMatch(/start=1260/);
    await user.click(relax);
    expect(draft()?.mustHaves.earliestStart).toBeNull();
    // ...and stops naming it, or a reload would bring the filter back.
    await waitFor(() => expect(currentPath()).not.toMatch(/start=/));
    expect(track).toHaveBeenCalledWith("generate_relaxation_applied", {
      constraint: "earliest-start",
    });
    await screen.findByRole("list", { name: "Generated schedules" });
    // It found what it said it would.
    expect(
      screen.getByRole("heading", { name: /^\d+ schedules?$/ }),
    ).toHaveTextContent(new RegExp(`^${promised} `));
    expect(track).toHaveBeenLastCalledWith(
      "generate_run",
      expect.objectContaining({ relaxed: true }),
    );
  });

  it("doesn't say nothing fits when the search stopped before it found one", async () => {
    const real = createInProcessGenerator();
    setGenerator({
      run: (request, input, onProgress) =>
        real.run(
          { ...request, limits: { ...request.limits, maxSteps: 1 } },
          input,
          onProgress,
        ),
    });
    const { user } = await renderGenerate();
    act(() => setCourses("CMSC351", "CMSC330"));
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    const nothing = await screen.findByTestId("nothing-fits");
    expect(nothing).toHaveTextContent(
      /^No schedule found before the search stopped/,
    );
    expect(nothing).not.toHaveTextContent(/fits|isn't enough/);
    expect(
      screen.getByText("No schedule found before the search stopped."),
    ).toHaveAttribute("role", "status");
  });

  it("lists both filters one section of a closest schedule breaks", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { user } = await renderGenerate();
    act(() =>
      useGenerateDrafts.getState().setDraft(fixtureTermId, {
        ...EMPTY_DRAFT,
        items: [{ kind: "course", courseCode: "CMSC351", required: true }],
        mustHaves: {
          ...EMPTY_DRAFT.mustHaves,
          earliestStart: 21 * 60,
          latestEnd: 8 * 60,
        },
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    const closest = await screen.findByRole("list", {
      name: "Closest schedules",
    });
    expect(closest).toHaveTextContent(/starts before 9pm/);
    expect(closest).toHaveTextContent(/ends after 8am/);
    // Each line is its own to React: no repeated keys.
    expect(errors).not.toHaveBeenCalled();
  });

  it("shows the results in place of the form, and Edit goes back to it", async () => {
    const { user } = await renderGenerate();
    emptyForm();
    await addCourse(user, "CMSC351");
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    await screen.findByRole("list", { name: "Generated schedules" });
    // The form gives way to the list, under the one setting that orders it.
    expect(screen.getByRole("combobox", { name: /^Prefer: / })).toBeVisible();
    expect(screen.queryByRole("group", { name: "Filters" })).toBeNull();
    expect(
      screen.queryByRole("combobox", { name: "Add a course" }),
    ).not.toBeInTheDocument();
    const heading = screen.getByRole("heading", { name: /^\d+ schedules?$/ });
    expect(heading).toBeVisible();
    // Its status after the title, on the header's one line.
    expect(heading.nextElementSibling?.textContent).toMatch(
      /^(Best of [\d,]+\+?|All that fit)$/,
    );
    // One filled button at a time: the form's isn't here.
    expect(
      screen.queryByRole("button", { name: "Generate schedules" }),
    ).toBeNull();

    // Unchanged, the form leads back to the same plans without a new run.
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(courseField()).toBeVisible();
    vi.mocked(track).mockClear();
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    await screen.findByRole("list", { name: "Generated schedules" });
    expect(track).not.toHaveBeenCalledWith("generate_run", expect.anything());

    // With other courses, the same button runs again.
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await addCourse(user, "CMSC330");
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    // Its rows are the new run's: the first one's details list both.
    await user.click(
      await screen.findByRole("button", { name: /^Option 1: / }),
    );
    const sections = screen.getByRole("list", { name: "Courses and sections" });
    expect(sections).toHaveTextContent("CMSC351");
    expect(sections).toHaveTextContent("CMSC330");
    expect(
      sections.querySelectorAll("[data-testid^=result-section-]"),
    ).toHaveLength(2);
  });

  it("counts the combinations checked while it runs, and Stop goes back to the form", async () => {
    // A search that reports progress and never finishes on its own.
    let cancelled = false;
    setGenerator({
      run: (_request, _input, onProgress) => {
        // As the worker's port does: after the run has started.
        setTimeout(() => onProgress({ steps: 1240, found: 3 }), 0);
        return {
          result: new Promise(() => {}),
          cancel: () => {
            cancelled = true;
          },
        };
      },
    });
    const { user } = await renderGenerate();
    act(() => setCourses("CMSC351"));
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Generating" }),
    ).toBeVisible();
    expect(await screen.findByText(/^1,240 checked$/)).toBeVisible();
    expect(
      screen.getByRole("status", { name: "Generating schedules" }),
    ).toBeInTheDocument();
    await waitFor(() => expect(currentPath()).toMatch(/view=results/));
    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(cancelled).toBe(true);
    expect(courseField()).toBeVisible();
    expect(currentPath()).not.toMatch(/view=results/);
  });

  it("stays stopped when a filter changed just before Stop", async () => {
    const run = vi.fn<Generator["run"]>(() => ({
      result: new Promise(() => {}),
      cancel: () => {},
    }));
    setGenerator({ run });
    const { user } = await renderGenerate();
    act(() => setCourses("CMSC351"));
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    act(() => {
      const now = draft();
      if (now)
        useGenerateDrafts.getState().setDraft(fixtureTermId, {
          ...now,
          rankBy: { preset: "later-starts" },
        });
    });
    await user.click(screen.getByRole("button", { name: "Stop" }));
    await act(() => new Promise((r) => setTimeout(r, LIVE_RUN_DELAY_MS + 100)));
    expect(run).toHaveBeenCalledTimes(1);
    expect(courseField()).toBeVisible();
  });

  it("waits for Generate when a filter changes on the form after a run failed", async () => {
    const real = createInProcessGenerator();
    const run = vi.fn<Generator["run"]>(() => ({
      result: Promise.reject(new Error("boom")),
      cancel: () => {},
    }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    setGenerator({ run });
    const { user } = await renderGenerate();
    act(() => setCourses("CMSC351"));
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    await screen.findByText("Couldn't generate schedules. Try again.");
    run.mockImplementation(real.run);
    act(() => {
      const now = draft();
      if (now)
        useGenerateDrafts.getState().setDraft(fixtureTermId, {
          ...now,
          rankBy: { preset: "later-starts" },
        });
    });
    await act(() => new Promise((r) => setTimeout(r, LIVE_RUN_DELAY_MS + 100)));
    expect(run).toHaveBeenCalledTimes(1);
    expect(courseField()).toBeVisible();
    expect(currentPath()).not.toMatch(/view=results/);
  });

  it("generates again when a block was added since the results", async () => {
    const { user } = await renderGenerate();
    act(() => setCourses("CMSC351"));
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    await screen.findByRole("list", { name: "Generated schedules" });
    await user.click(screen.getByRole("button", { name: "Edit" }));
    // Every weekday, all day: nothing can go beside it.
    act(() =>
      useWorkspace.setState({
        blocks: [
          aBlock({
            days: ["M", "Tu", "W", "Th", "F"],
            start: 7 * 60,
            end: 22 * 60,
          }),
        ],
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    expect(await screen.findByTestId("nothing-fits")).toBeVisible();
  });

  it("re-ranks the results in place when Prefer changes", async () => {
    const { user } = await renderGenerate();
    act(() => setCourses("CMSC351", "CMSC330", "STAT400"));
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    const list = await screen.findByRole("list", {
      name: "Generated schedules",
    });
    // Compact days by default; the rows say how compact each is.
    expect(
      screen.getByRole("combobox", { name: "Prefer: Compact days" }),
    ).toBeVisible();
    expect(within(list).getAllByTestId("rank-marks")[0]).toHaveTextContent(
      /gaps$/i,
    );

    // One choice of six; the list re-ranks without leaving.
    await user.click(
      screen.getByRole("combobox", { name: "Prefer: Compact days" }),
    );
    const options = await screen.findAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual([
      "Compact days",
      "Fewer days",
      "Later starts",
      "Best-rated",
      "Higher GPAs",
      "Safest seats",
    ]);
    await user.click(screen.getByRole("option", { name: "Later starts" }));
    expect(draft()?.rankBy).toEqual({ preset: "later-starts" });
    expect(track).toHaveBeenCalledWith("generate_preference_changed", {
      factor: "later-starts",
    });
    await waitFor(() =>
      expect(track).toHaveBeenCalledWith(
        "generate_run",
        expect.objectContaining({
          live: true,
          rankBy: "later-starts",
          preferences: ["later-starts"],
        }),
      ),
    );
    await waitFor(() =>
      expect(useGenerateRun.getState().refreshing).toBe(false),
    );
    expect(
      screen.getByRole("list", { name: "Generated schedules" }),
    ).toBeInTheDocument();
    expect(
      within(screen.getAllByTestId("rank-marks")[0] as HTMLElement).getByText(
        / avg start$/,
      ),
    ).toBeVisible();
    // It's a place: the URL says so, and Back would undo it.
    expect(currentPath()).toMatch(/prefer=later-starts/);
  });

  it("previews each result on the calendar as the arrow keys move through them", async () => {
    const { user } = await renderGenerate();
    act(() => setCourses("CMSC351", "CMSC330", "STAT400"));
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    await screen.findByRole("list", { name: "Generated schedules" });
    const first = screen.getByRole("button", { name: /^Option 1: / });
    // A plain focus doesn't preview: Esc back from the details lands here.
    first.focus();
    expect(useUi.getState().previewPlan).toBeNull();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("button", { name: /^Option 2: / })).toHaveFocus();
    expect(useUi.getState().previewPlan?.label).toBe("Option 2");
    await user.keyboard("{ArrowUp}");
    expect(first).toHaveFocus();
    expect(useUi.getState().previewPlan?.label).toBe("Option 1");
    // Tab moves through them too.
    await user.tab();
    expect(useUi.getState().previewPlan?.label).toBe("Option 2");
    // Leaving the list takes the preview with it.
    act(() => screen.getByRole("combobox", { name: /^Prefer/ }).focus());
    expect(useUi.getState().previewPlan).toBeNull();
    expect(currentView().drill).toBeNull();
  });

  it("runs again as a filter changes, and says how many plans each filter took out", async () => {
    const { user } = await renderGenerate();
    act(() => setCourses("ENGL101", "CMSC132"));
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    await screen.findByRole("list", { name: "Generated schedules" });
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const filters = screen.getByRole("group", { name: "Filters" });

    await user.click(within(filters).getByRole("button", { name: "Days off" }));
    await user.click(
      await screen.findByRole("menuitemcheckbox", { name: "Thursday" }),
    );
    await user.keyboard("{Escape}");
    expect(draft()?.mustHaves.daysOff).toEqual(["Th"]);
    expect(track).toHaveBeenCalledWith("generate_filter_changed", {
      filter: "days-off",
      on: true,
    });
    // A filter is a place: the URL says so, and Back would undo it.
    expect(currentPath()).toMatch(/off=/);
    await waitFor(() => {
      const { status } = useGenerateRun.getState();
      expect(
        status.kind === "done" && status.request.mustHaves.daysOff,
      ).toEqual(["Th"]);
    });
    // The form stays on screen; the results behind it are up to date.
    expect(courseField()).toBeVisible();
    const { status } = useGenerateRun.getState();
    if (status.kind !== "done") throw new Error("the run should be done");
    const count = status.result.filterCounts.find(
      (c) => c.constraint === "days-off",
    );
    expect(count?.removed).toBeGreaterThan(0);
    expect(
      within(filters).getByRole("button", { name: "Days off: Thursdays" }),
    ).toBeVisible();
    expect(
      await within(filters).findByText(
        `Hides ${count?.removed.toLocaleString("en-US")} schedules`,
      ),
    ).toBeVisible();
    // No plan left has a Thursday class.
    for (const result of status.result.results)
      for (const key of result.sections) {
        const ref = useCatalog
          .getState()
          .byTerm[fixtureTermId]?.index.sections.get(key);
        for (const m of ref?.section.meetings ?? [])
          expect(m.timed && m.days.includes("Th")).toBe(false);
      }

    // Another list of courses: what the filter hid of the last one isn't true.
    act(() => {
      const now = draft();
      if (now)
        useGenerateDrafts
          .getState()
          .setDraft(fixtureTermId, { ...now, items: now.items.slice(0, 1) });
    });
    expect(within(filters).queryByText(/^Hides/)).not.toBeInTheDocument();
  });

  it("says what optional means under the courses, before and after one is", async () => {
    const { user } = await renderGenerate();
    emptyForm();
    expect(screen.queryByText(/join when they fit/)).toBeNull();
    act(() => setCourses("ENGL101", "CMSC351"));
    // There already, so picking Optional moves nothing under it.
    expect(
      screen.getByText("Optional courses join when they fit."),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("combobox", { name: "ENGL101: required" }),
    );
    await user.click(await screen.findByRole("option", { name: "Optional" }));
    expect(
      screen.getByText("Optional courses join when they fit."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("combobox", { name: "ENGL101: optional" }),
    ).toHaveTextContent("Optional");
  });

  it("lists other sections at the same times only when asked", async () => {
    const { user } = await renderGenerate();
    act(() => setCourses("ENGL101"));
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    const list = await screen.findByRole("list", {
      name: "Generated schedules",
    });
    // How many ways give the same week is the details' to say.
    expect(list).not.toHaveTextContent(/same week/i);
    await user.click(screen.getByRole("button", { name: /^Option 1: / }));
    const { status } = useGenerateRun.getState();
    if (status.kind !== "done") throw new Error("the run should be done");
    const ways = status.result.results[0]?.equivalents.count ?? 0;
    expect(ways).toBeGreaterThan(1);
    expect(screen.getByText("Same week").parentElement).toHaveTextContent(
      `Same week${ways.toLocaleString("en-US")} ways`,
    );
    const sections = screen.getByRole("list", {
      name: "Courses and sections",
    });
    const row = within(sections)
      .getByText(/other sections? meets? at the same times/)
      .closest("li") as HTMLElement;
    expect(row).toHaveTextContent(/^ENGL101/);
    const show = within(row).getByRole("button", { name: "Show" });
    expect(show).toHaveAttribute("aria-expanded", "false");
    await user.click(show);
    expect(within(row).getByText(/Rooms may differ/)).toBeVisible();
    expect(within(row).getByRole("button", { name: "Hide" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("names days off the way the Blocks form does", async () => {
    const { user } = await renderGenerate();
    await user.click(screen.getByRole("button", { name: "Days off" }));
    const menu = await screen.findByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitemcheckbox")
        .map((o) => o.textContent),
    ).toEqual(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]);
    await user.click(
      within(menu).getByRole("menuitemcheckbox", { name: "Monday" }),
    );
    await user.click(
      within(menu).getByRole("menuitemcheckbox", { name: "Friday" }),
    );
    await user.keyboard("{Escape}");
    expect(
      screen.getByRole("button", { name: "Days off: Mon, Fri" }),
    ).toBeVisible();
  });

  it("shows the three most used filters, and the rest behind More filters", async () => {
    const { user } = await renderGenerate();
    const filters = screen.getByRole("group", { name: "Filters" });
    await user.click(
      within(filters).getByRole("combobox", {
        name: "No classes before: any time",
      }),
    );
    await user.click(await screen.findByRole("option", { name: "10am" }));
    expect(draft()?.mustHaves.earliestStart).toBe(600);
    expect(
      screen.getByRole("combobox", { name: "No classes before: 10am" }),
    ).toBeVisible();
    expect(
      within(filters).getByRole("button", { name: "Days off" }),
    ).toBeVisible();
    await user.click(screen.getByRole("switch", { name: "Only open seats" }));
    expect(draft()?.mustHaves.openSeatsOnly).toBe(true);

    // The rest wait for a click, never a hover.
    const more = within(filters).getByRole("button", { name: /^More filters/ });
    expect(more).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.queryByRole("spinbutton", { name: "Fewest credits" }),
    ).toBeNull();
    await user.hover(more);
    expect(more).toHaveAttribute("aria-expanded", "false");
    await user.click(more);
    expect(more).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByRole("combobox", { name: "No classes after: any time" }),
    ).toBeVisible();
    expect(
      screen.getByRole("switch", { name: "Time to walk between classes" }),
    ).toBeChecked();
    // Keep my blocks free waits for a block, and says so.
    expect(
      screen.getByRole("switch", { name: /Keep my blocks? free/ }),
    ).toBeVisible();
    await user.type(
      screen.getByRole("spinbutton", { name: "Fewest credits" }),
      "12",
    );
    expect(draft()?.mustHaves.credits).toEqual({ min: 12, max: null });

    // Folded again, it says something behind it is set.
    await user.click(more);
    expect(more).toHaveTextContent("More filters· 1 changed");
  });

  it("ranks by one preference, picked from Prefer", async () => {
    const { user } = await renderGenerate();
    const prefer = screen.getByRole("combobox", {
      name: "Prefer: Compact days",
    });
    await user.click(prefer);
    await user.click(await screen.findByRole("option", { name: "Fewer days" }));
    expect(draft()?.rankBy).toEqual({ preset: "fewer-days" });
    expect(
      screen.getByRole("combobox", { name: "Prefer: Fewer days" }),
    ).toBeVisible();
    // No toggles, and nothing counts double.
    expect(screen.queryByText("2×")).toBeNull();
    expect(screen.queryByRole("group", { name: "Preferences" })).toBeNull();
  });

  it("says when it's working from the saved catalog offline", async () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await renderGenerate();
    expect(screen.getByText(/^Offline · using the/)).toBeVisible();
    // It still generates: the button is there and live.
    expect(
      screen.getByRole("button", { name: "Generate schedules" }),
    ).toBeEnabled();
    online.mockRestore();
  });

  it("says what sets each plan apart, and filters by the courses it includes", async () => {
    const { user } = await renderGenerate();
    act(() =>
      useGenerateDrafts.getState().setDraft(fixtureTermId, {
        ...EMPTY_DRAFT,
        items: [
          { kind: "course", courseCode: "CMSC351", required: true },
          {
            kind: "pick",
            id: "hum",
            count: 1,
            courses: [{ courseCode: "MUSC130" }, { courseCode: "PHIL140" }],
          },
        ],
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    const list = await screen.findByRole("list", {
      name: "Generated schedules",
    });
    const rows = within(list).getAllByTestId("generated-plan");
    // Which of the choices it took, on every row while they vary.
    for (const row of rows) expect(row).toHaveTextContent(/with (MUSC|PHIL)\d/);

    const includes = screen.getByRole("combobox", { name: "Includes: any" });
    await user.click(includes);
    await user.click(await screen.findByRole("option", { name: /^PHIL140/ }));
    // What every one listed takes is said once, over the list, and on none.
    expect(screen.getByTestId("results-shared")).toHaveTextContent(
      /^All: .*with PHIL140/,
    );
    for (const row of within(list).getAllByTestId("generated-plan")) {
      expect(within(row).getByRole("button")).not.toHaveAccessibleName(
        /with PHIL140/,
      );
    }
    await user.click(
      screen.getByRole("combobox", { name: "Includes: PHIL140" }),
    );
    await user.click(await screen.findByRole("option", { name: /^Any/ }));
    expect(within(list).getAllByTestId("generated-plan")).toHaveLength(
      rows.length,
    );
  });

  it("lists every schedule again when a filter takes out the ones Includes chose", async () => {
    const { user } = await renderGenerate();
    act(() =>
      useGenerateDrafts.getState().setDraft(fixtureTermId, {
        ...EMPTY_DRAFT,
        items: [
          { kind: "course", courseCode: "CMSC351", required: true },
          { kind: "course", courseCode: "PHIL140", required: false },
        ],
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    await user.click(
      await screen.findByRole("combobox", { name: "Includes: any" }),
    );
    await user.click(await screen.findByRole("option", { name: /^PHIL140/ }));

    // PHIL140 needs its credits; CMSC351 alone doesn't.
    act(() => {
      const now = draft();
      if (now)
        useGenerateDrafts.getState().setDraft(fixtureTermId, {
          ...now,
          mustHaves: { ...now.mustHaves, credits: { min: null, max: 3 } },
        });
    });
    await waitFor(() => {
      const { status } = useGenerateRun.getState();
      expect(
        status.kind === "done" && status.request.mustHaves.credits.max,
      ).toBe(3);
    });
    const { status } = useGenerateRun.getState();
    if (status.kind !== "done") throw new Error("not done");
    expect(status.result.results.length).toBeGreaterThan(0);
    expect(screen.getAllByTestId("generated-plan")).toHaveLength(
      status.result.results.length,
    );
  });

  it("adds a wildcard from a typed pattern, asks for more, and takes one away", async () => {
    const { user } = await renderGenerate();
    emptyForm();
    await user.click(courseField());
    await user.keyboard("cmsc4xx");
    const list = await screen.findByRole("listbox", {
      name: "Suggested courses",
    });
    const first = within(list).getAllByRole("option")[0];
    expect(first).toHaveTextContent("Any CMSC 400-level");
    expect(first).toHaveTextContent(/\d+ courses/);
    // Enter's pick wears the list's one sliding fill before you point at
    // anything (docs/RULES.md §8).
    const fills = list.querySelectorAll("[data-glide-fill]");
    expect(fills).toHaveLength(1);
    expect(fills[0]).toHaveAttribute("data-shown", "true");
    // The pointer, in and out again, leaves its row picked and marked.
    const other = within(list).getAllByRole("option")[1] as HTMLElement;
    await user.pointer({ target: other, coords: { x: 10, y: 50 } });
    expect(other).toHaveAttribute("aria-selected", "true");
    await user.pointer({ target: document.body, coords: { x: 10, y: 500 } });
    expect(fills[0]).toHaveAttribute("data-shown", "true");
    // An arrow takes it, and the pointer moving on its own row takes it back.
    await user.keyboard("{ArrowUp}");
    expect(first).toHaveAttribute("aria-selected", "true");
    // A pen held over it is a pointer too (its fill follows one).
    fireEvent.pointerMove(other, { pointerType: "pen", clientY: 51 });
    expect(other).toHaveAttribute("aria-selected", "true");
    // Typing on starts again at the top, whatever it points at.
    await user.keyboard("{Backspace}");
    await user.keyboard("x");
    expect(first).toHaveAttribute("data-state", "previewed");
    expect(list.querySelectorAll("[data-state=previewed]")).toHaveLength(1);
    await user.keyboard("{Enter}");
    const cmsc4xx = { kind: "pattern", pattern: "CMSC4XX" };
    expect(draft()?.items).toEqual([
      { kind: "wildcard", wildcard: cmsc4xx, required: true, count: 1 },
    ]);

    await addCourse(user, "CMSC4XX");
    const chip = screen.getByRole("combobox", {
      name: "Any CMSC 400-level ×2: required",
    });
    await user.click(chip);
    await user.click(await screen.findByRole("option", { name: "Optional" }));
    expect(draft()?.items[0]).toMatchObject({ required: false, count: 2 });
    await user.click(
      screen.getByRole("button", { name: "Remove one CMSC 400-level course" }),
    );
    expect(draft()?.items).toEqual([
      { kind: "wildcard", wildcard: cmsc4xx, required: false, count: 1 },
    ]);
    await user.click(
      screen.getByRole("button", { name: "Remove Any CMSC 400-level" }),
    );
    expect(draft()?.items).toEqual([]);
  });

  it("suggests gen-ed codes, and says plainly when nothing matches", async () => {
    const { user } = await renderGenerate();
    await user.click(courseField());
    await user.keyboard("DSHS");
    const list = await screen.findByRole("listbox", {
      name: "Suggested courses",
    });
    expect(within(list).getAllByRole("option")[0]).toHaveTextContent(
      /Any DSHS course.*History and Social Sciences · \d+ courses/,
    );

    await user.clear(courseField());
    await user.keyboard("ARTTXXX");
    const empty = within(
      await screen.findByRole("listbox", { name: "Suggested courses" }),
    ).getAllByRole("option")[0];
    expect(empty).toHaveTextContent("Spring 2027 has no ARTT courses.");
    expect(empty).toHaveAttribute("aria-disabled", "true");
    await user.keyboard("{Enter}");
    expect(draft()?.items ?? []).toEqual([]);

    await user.clear(courseField());
    await user.keyboard("CMSC4X1");
    const hint = await screen.findByText(
      "Put X only at the end, as in CMSC4XX.",
    );
    expect(courseField()).toHaveAttribute("aria-describedby", hint.id);
  });

  it("answers words no course matches, and a course that's listed already", async () => {
    const { user } = await renderGenerate();
    act(() => setCourses("CMSC351"));
    await user.click(courseField());
    await user.keyboard("basketweaving");
    expect(
      await screen.findByText('No courses match "basketweaving".'),
    ).toBeVisible();

    await user.clear(courseField());
    await user.keyboard("cmsc 351");
    expect(
      await screen.findByText("CMSC351 is in the list already."),
    ).toBeVisible();
  });

  it.each<[string, GenerateDraftItem[]]>([
    [
      "optional courses",
      ["ENGL101", "MUSC130", "PHIL140"].map((courseCode) => ({
        kind: "course",
        courseCode,
        required: false,
      })),
    ],
    [
      "a pick-2 group",
      [
        {
          kind: "pick",
          id: "two",
          count: 2,
          courses: ["ENGL101", "MUSC130", "PHIL140"].map((courseCode) => ({
            courseCode,
          })),
        },
      ],
    ],
  ])("names each course a plan took once: %s", async (_, choices) => {
    const { user } = await renderGenerate();
    act(() =>
      useGenerateDrafts.getState().setDraft(fixtureTermId, {
        ...EMPTY_DRAFT,
        items: [
          { kind: "course", courseCode: "CMSC351", required: true },
          ...choices,
        ],
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    const list = await screen.findByRole("list", {
      name: "Generated schedules",
    });
    const named = within(list)
      .getAllByTestId("generated-plan")
      .flatMap((row) => namedOnce(row, /ENGL101|MUSC130|PHIL140/g));
    expect(named).not.toEqual([]);
  });

  it("generates with a wildcard and shows which course each plan took", async () => {
    const { user } = await renderGenerate();
    act(() =>
      useGenerateDrafts.getState().setDraft(fixtureTermId, {
        ...EMPTY_DRAFT,
        items: [
          { kind: "course", courseCode: "CMSC351", required: true },
          {
            kind: "wildcard",
            wildcard: { kind: "pattern", pattern: "CMSC4XX" },
            required: true,
            count: 1,
          },
        ],
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    const list = await screen.findByRole("list", {
      name: "Generated schedules",
    });
    const rows = within(list).getAllByTestId("generated-plan");
    for (const row of rows)
      expect(namedOnce(row, /CMSC4\d\d[A-Z]?/g)).toHaveLength(1);
    expect(track).toHaveBeenCalledWith(
      "generate_run",
      expect.objectContaining({ courses: 1, wildcards: ["pattern"] }),
    );

    await user.click(within(list).getAllByRole("button")[0] as HTMLElement);
    // The course a wildcard took says which wildcard it's for.
    const sections = screen.getByRole("list", {
      name: "Courses and sections",
    });
    const picked = within(sections)
      .getByText(/for Any CMSC 400-level/)
      .closest("li");
    expect(picked).toHaveTextContent(/^CMSC4\d\d[A-Z]?/);
  });

  it("doesn't say a wildcard fits nowhere when only the best schedules leave it out", async () => {
    // The real search, keeping one schedule: fewer days rank CMSC351 alone
    // over CMSC351 with a 400-level.
    const real = createInProcessGenerator();
    setGenerator({
      run: (request, input, onProgress) =>
        real.run(
          { ...request, limits: { ...request.limits, maxResults: 1 } },
          input,
          onProgress,
        ),
    });
    const { user } = await renderGenerate();
    act(() =>
      useGenerateDrafts.getState().setDraft(fixtureTermId, {
        ...EMPTY_DRAFT,
        rankBy: { preset: "fewer-days" },
        items: [
          { kind: "course", courseCode: "CMSC351", required: true },
          {
            kind: "wildcard",
            wildcard: { kind: "pattern", pattern: "CMSC4XX" },
            required: false,
            count: 1,
          },
        ],
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    const list = await screen.findByRole("list", {
      name: "Generated schedules",
    });
    expect(within(list).getAllByTestId("generated-plan")).toHaveLength(1);
    const { status } = useGenerateRun.getState();
    if (status.kind !== "done") throw new Error("not done");
    expect(status.result.results[0]?.filled).toEqual([]);
    expect(status.result.totalFound).toBeGreaterThan(1);
    expect(screen.queryByTestId("wildcard-note")).not.toBeInTheDocument();
  });

  it("says plainly when a required wildcard has nothing to pick from", async () => {
    const { user } = await renderGenerate();
    act(() =>
      useGenerateDrafts.getState().setDraft(fixtureTermId, {
        ...EMPTY_DRAFT,
        items: [
          { kind: "course", courseCode: "CMSC351", required: true },
          {
            kind: "wildcard",
            wildcard: { kind: "pattern", pattern: "ARTTXXX" },
            required: true,
            count: 1,
          },
        ],
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Generate schedules" }),
    );
    const nothing = await screen.findByTestId("nothing-fits");
    expect(within(nothing).getByTestId("wildcard-note")).toHaveTextContent(
      "Spring 2027 has no ARTT courses.",
    );
    await user.click(
      within(nothing).getByRole("button", {
        name: /^Make any ARTT course optional/,
      }),
    );
    await screen.findByRole("list", { name: "Generated schedules" });
    expect(draft()?.items[1]).toMatchObject({ required: false });
  });

  it("focuses the course field when asked to start generating", async () => {
    await renderGenerate();
    const { startGenerate } = await import("~/features/schedule/actions");
    act(() => startGenerate());
    await waitFor(() => expect(courseField()).toHaveFocus());
  });
});
