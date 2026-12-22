import { act, screen, waitFor, within } from "@testing-library/react";
import { type ComponentType, useLayoutEffect } from "react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { ScheduleCourseDetails } from "~/features/course-details/schedule-course";
import { CoursesPanel } from "~/features/courses/courses-panel";
import { renderPlanTab } from "~/features/courses/testing";
import { GeneratePanel } from "~/features/generate/generate-panel";
import { ProblemsPanel } from "~/features/problems/problems-panel";
import { SearchPanel } from "~/features/search/search-panel";
import { useSearchStore } from "~/features/search/search-store";
import { MOBILE_QUERY } from "~/hooks/use-media-query";
import { useCatalog } from "~/state/catalog-store";
import { seedDemoWorkspace, TEST_TERM_ID } from "~/state/testing";
import { useUi } from "~/state/ui-store";
import { openDrill } from "./schedule-nav";
import { renderShell, type ShellRoutes, settle, showTab } from "./test-utils";

// What must not render again (README.md, "Speed"): a click on the rail, a
// course opening and a letter in Search each draw what changed and nothing
// else. Counted, never timed: a stopwatch fails with the machine, a count
// fails with the code.

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

/** How many times each counted part has rendered since the last `counted`. */
const renders = vi.hoisted(() => new Map<string, number>());
/** What was on the page as course details' first frame was committed. */
const firstFrame = vi.hoisted(() => ({
  seen: null as null | {
    title: boolean;
    rows: number;
    busy: boolean;
    grades: boolean;
    ghosts: number;
  },
}));

/** What the details had as the course's first ghost was committed. */
const firstGhost = vi.hoisted(() => ({
  seen: null as null | { rows: number; grades: boolean },
}));

const counting = vi.hoisted(
  () =>
    <P extends object>(name: string, Part: ComponentType<P>) =>
      function Counted(props: P) {
        renders.set(name, (renders.get(name) ?? 0) + 1);
        return <Part {...props} />;
      },
);

vi.mock("~/features/calendar/entries", async (original) => {
  const real = await original<typeof import("~/features/calendar/entries")>();
  const Counted = counting("a ghost", real.Ghost);
  return {
    ...real,
    ClassBlock: counting("a class on the week", real.ClassBlock),
    Ghost(props: Parameters<typeof real.Ghost>[0]) {
      useLayoutEffect(() => {
        firstGhost.seen ??= {
          rows: document.querySelectorAll("[data-section]").length,
          grades: document.querySelector("[data-testid=grades]") !== null,
        };
      }, []);
      return <Counted {...props} />;
    },
  };
});
vi.mock("~/features/calendar/week-frame", async (original) => {
  const real =
    await original<typeof import("~/features/calendar/week-frame")>();
  return { ...real, WeekFrame: counting("the week", real.WeekFrame) };
});
vi.mock("~/features/courses/course-rows", async (original) => {
  const real =
    await original<typeof import("~/features/courses/course-rows")>();
  return { ...real, PlacedRow: counting("a course's row", real.PlacedRow) };
});
vi.mock("~/features/generate/course-list", async (original) => {
  const real =
    await original<typeof import("~/features/generate/course-list")>();
  return { ...real, CourseList: counting("Generate's form", real.CourseList) };
});
vi.mock("~/ui/course-search", async (original) => {
  const real = await original<typeof import("~/ui/course-search")>();
  return {
    ...real,
    CourseResultRow: counting("a result in Search", real.CourseResultRow),
  };
});
vi.mock("~/components/problem-list", async (original) => {
  const real = await original<typeof import("~/components/problem-list")>();
  return { ...real, ProblemRow: counting("a problem", real.ProblemRow) };
});
vi.mock("./top-bar", async (original) => {
  const real = await original<typeof import("./top-bar")>();
  return { ...real, TopBar: counting("the bar", real.TopBar) };
});
vi.mock("~/components/workbench/tool-strip", async (original) => {
  const real =
    await original<typeof import("~/components/workbench/tool-strip")>();
  return {
    ...real,
    ToolStripItem: counting("a tool in the strip", real.ToolStripItem),
  };
});
vi.mock("~/components/workbench/rail", async (original) => {
  const real = await original<typeof import("~/components/workbench/rail")>();
  return { ...real, WorkbenchRail: counting("the rail", real.WorkbenchRail) };
});
vi.mock("~/features/course-details/header", async (original) => {
  const real =
    await original<typeof import("~/features/course-details/header")>();
  return {
    ...real,
    DetailsHeader(props: Parameters<typeof real.DetailsHeader>[0]) {
      const { title } = props.course;
      useLayoutEffect(() => {
        const all = (selector: string) =>
          document.querySelectorAll(selector).length;
        firstFrame.seen ??= {
          title:
            screen.queryByRole("heading", {
              level: 2,
              name: title,
            }) !== null,
          rows: all("[data-section]"),
          busy: all("[data-testid=sections][aria-busy=true]") === 1,
          grades: all("[data-testid=grades]") > 0,
          ghosts: renders.get("a ghost") ?? 0,
        };
      }, [title]);
      return <real.DetailsHeader {...props} />;
    },
  };
});

const routes: ShellRoutes = {
  tabs: {
    courses: CoursesPanel,
    search: SearchPanel,
    generate: GeneratePanel,
    problems: ProblemsPanel,
  },
  drills: { course: ScheduleCourseDetails },
};

/** The shell on the demo plan, with everything that loads on its own in. */
async function renderSchedule() {
  const view = await renderPlanTab([routes], "courses");
  expect(renders.get("a class on the week")).toBeGreaterThan(0);
  // The rows wait for the campus's walks, or a second and a half.
  await waitFor(
    () => expect(renders.get("a course's row") ?? 0).toBeGreaterThan(0),
    { timeout: 3_000 },
  );
  await settle();
  return view;
}

/** What rendered while `act` ran, and how often. */
async function counted(act: () => Promise<void> | void) {
  renders.clear();
  await act();
  await settle();
  return Object.fromEntries(renders);
}

describe("Schedule draws what changed", () => {
  beforeEach(() => {
    localStorage.clear();
    renders.clear();
    firstFrame.seen = null;
    firstGhost.seen = null;
    useSearchStore.setState({ byTerm: {} });
  });

  it("a click on the rail renders the rail, not the week's classes, the bar or any tool's rows", async () => {
    await renderSchedule();
    // Something in each tool to draw again: Search's results too.
    act(() => useSearchStore.getState().setQuery(TEST_TERM_ID, "cmsc"));
    const tools = ["search", "generate", "problems", "courses"] as const;
    // Once round first: opening Problems is taking a hint's advice, and the
    // hint leaves the week the one time.
    const drawn = new Set<string>();
    for (const tab of tools)
      for (const part of Object.keys(await counted(() => showTab(tab))))
        drawn.add(part);
    expect(drawn).toContain("a result in Search");
    expect(drawn).toContain("a problem");
    for (const tab of tools) {
      const rendered = await counted(() => showTab(tab));
      // Search's results have a hint on the week, so going to them and from
      // them draws its frame the once, and nothing in it.
      const hint = tab === "search" || tab === "generate";
      expect(rendered, `opening ${tab}`).toEqual({
        "the rail": expect.any(Number),
        ...(hint ? { "the week": 1 } : {}),
      });
    }
  });

  it("a tool drawn ahead has no live region until it's first shown", async () => {
    await renderSchedule();
    const live = () =>
      document.querySelectorAll("#sidebar-panel [aria-live]").length;
    const box = screen.getByRole("combobox", {
      name: "Search courses",
      hidden: true,
    });
    expect(box).not.toBeVisible();
    expect(live()).toBe(0);
    showTab("search");
    await settle();
    expect(box).toBeVisible();
    expect(live()).toBeGreaterThan(0);
  });

  it("a course opens with its title and first sections, then its ghosts, then the rest", async () => {
    await renderSchedule();
    const rendered = await counted(() => {
      act(() => openDrill({ kind: "course", courseCode: "ENGL101" }));
    });
    expect(firstFrame.seen).toEqual({
      title: true,
      rows: 5,
      busy: true,
      grades: false,
      ghosts: 0,
    });
    // The week has the ghosts before the details have the rest: in one
    // render with it, whatever loads for the course holds both back.
    expect(firstGhost.seen).toEqual({ rows: 5, grades: false });
    // And then they're all there.
    const details = within(screen.getByTestId("sections"));
    expect(details.getAllByRole("listitem").length).toBeGreaterThan(5);
    expect(screen.getByTestId("sections")).not.toHaveAttribute("aria-busy");
    expect(screen.getByTestId("grades")).toBeInTheDocument();
    expect(rendered["a ghost"]).toBeGreaterThan(0);
    expect(rendered).not.toHaveProperty("the bar");
    expect(rendered).not.toHaveProperty("a course's row");
  });

  it("a letter in Search renders its results, not the week, the rail or the bar", async () => {
    const { user } = await renderSchedule();
    showTab("search");
    const box = screen.getByRole("combobox", { name: "Search courses" });
    // The first one says there's something to point at: the week's hint.
    await user.type(box, "c");
    const rendered = await counted(() => user.type(box, "msc"));
    expect(box).toHaveValue("cmsc");
    expect(
      screen.getByRole("option", { name: /^CMSC351/ }),
    ).toBeInTheDocument();
    expect(rendered).toEqual({ "a result in Search": expect.any(Number) });
  });
});

describe("a phone's drawer moves by itself", () => {
  // The shell loads the drawer when a phone needs it: here it's in by then.
  beforeAll(() => import("./mobile-drawer"));

  let media: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    renders.clear();
    useSearchStore.setState({ byTerm: {} });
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

  it("a raise or lower renders the drawer, not the week's classes, the tools' strip or a tool's rows", async () => {
    // The week, not the day: its classes are what a move drew again.
    act(() => useUi.setState({ calendarView: "week" }));
    // `renderSchedule`'s shell, without its desktop sidebar to find.
    await renderShell({ routes: [routes] });
    await act(async () => {
      seedDemoWorkspace();
      await useCatalog.getState().ensureTerm(TEST_TERM_ID);
    });
    showTab("courses");
    await waitFor(
      () => expect(renders.get("a course's row") ?? 0).toBeGreaterThan(0),
      { timeout: 3_000 },
    );
    expect(renders.get("a class on the week")).toBeGreaterThan(0);
    await settle();
    act(() => useSearchStore.getState().setQuery(TEST_TERM_ID, "cmsc"));
    const move = (snap: "peek" | "half" | "full") =>
      counted(() => act(() => useUi.getState().setDrawerSnap(snap)));
    // Raised once first, so the strip and the panel are drawn to stay.
    await move("half");
    for (const snap of ["full", "half", "peek", "half"] as const) {
      const rendered = await move(snap);
      expect(rendered, `moving to ${snap}`).not.toHaveProperty(
        "a class on the week",
      );
      expect(rendered, `moving to ${snap}`).not.toHaveProperty(
        "a tool in the strip",
      );
      expect(rendered, `moving to ${snap}`).not.toHaveProperty(
        "a course's row",
      );
      expect(rendered, `moving to ${snap}`).not.toHaveProperty(
        "a result in Search",
      );
    }
  });
});
