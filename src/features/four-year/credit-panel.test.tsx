import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { canUndo } from "~/core/plans/history";
import type { FourYearEntry } from "~/core/schema/four-year";
import {
  aCourseIndexEntry,
  aFourYear,
  aFourYearCreditEntry,
  aFourYearEntry,
} from "~/fixtures";
import { track } from "~/lib/analytics";
import { courseIndexSource } from "~/state/query/course-index-testing";
import { connectPublished } from "~/state/query/published";
import { TooltipProvider } from "~/ui/tooltip";
import { CoursePanel } from "./course-panel";
import { CreditPanel } from "./credit-panel";
import {
  PlanModelProvider,
  type PlanNav,
  PlanNavProvider,
  usePlanModel,
} from "./model";
import { activeDoc, INITIAL_FOUR_YEAR_STORE, useFourYear } from "./store";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

// "Counts as" (docs/V3.md §2.8, §2.10): transfer credit Testudo gave as
// "CHEM 1XX", and a code Testudo doesn't list, each say which UMD course
// they count as, picked from the course search; Undo takes it back.

const TODAY = "2026-09-26";

const chem = aFourYearCreditEntry({
  id: "entry_chem",
  title: "AP CHEMISTRY",
  via: "ap",
  equivalentPattern: "CHEM1XX",
  genEds: ["DSNL"],
});

function Harness({ children }: { children: ReactNode }) {
  const doc = useFourYear(activeDoc);
  // biome-ignore lint/style/noNonNullAssertion: each test opens a doc first
  const model = usePlanModel(doc!, TODAY, undefined);
  const nav: PlanNav = {
    search: { tab: "search" },
    go: vi.fn(),
    back: vi.fn(),
  };
  return (
    <TooltipProvider>
      <PlanNavProvider value={nav}>
        <PlanModelProvider value={model}>{children}</PlanModelProvider>
      </PlanNavProvider>
    </TooltipProvider>
  );
}

function open(entries: FourYearEntry[], panel: ReactNode) {
  const doc = aFourYear({ entries });
  useFourYear.setState({
    ...INITIAL_FOUR_YEAR_STORE,
    phase: "ready",
    history: { past: [], present: { docs: [doc] }, future: [] },
    activeId: doc.id,
  });
  render(<Harness>{panel}</Harness>);
  return userEvent.setup();
}

const openEntry = (id: string) =>
  activeDoc(useFourYear.getState())?.entries.find((e) => e.id === id);

beforeEach(() => {
  vi.mocked(track).mockClear();
  const courses = [
    aCourseIndexEntry({ code: "CHEM131", title: "Chemistry I" }),
    aCourseIndexEntry({ code: "CHEM135", title: "Chemistry for Engineers" }),
    aCourseIndexEntry({ code: "MATH241", title: "Calculus III" }),
  ];
  connectPublished(courseIndexSource(courses));
});

describe("CreditPanel", () => {
  it("says what the transcript gave, and saves what the credit counts as", async () => {
    const user = open([chem], <CreditPanel entryId="entry_chem" />);
    expect(screen.getByText("AP credit · 4 credits")).toBeInTheDocument();
    const form = screen.getByRole("form", { name: "What it counts as" });
    // The placeholder's courses come first, before anything's typed.
    // Once the course list has loaded.
    const offered = await within(form).findByRole("listbox", {
      name: "Courses it could count as",
    });
    expect(
      within(offered)
        .getAllByRole("option")
        .map((o) => o.textContent?.slice(0, 7)),
    ).toEqual(["CHEM131", "CHEM135"]);
    expect(within(form).queryByText("MATH241")).toBeNull();
    // One fill slides down each list of the form (docs/RULES.md §8).
    const genEds = within(form).getByRole("group", {
      name: "GenEds it counts for",
    });
    for (const list of [offered, genEds])
      expect(list.querySelectorAll("[data-glide-fill]")).toHaveLength(1);

    await user.click(within(offered).getByRole("option", { name: /CHEM131/ }));
    await user.click(within(form).getByRole("button", { name: "Save" }));

    expect(openEntry("entry_chem")).toMatchObject({
      title: "AP CHEMISTRY",
      countsAs: "CHEM131",
      credits: 4,
      genEds: ["DSNL"],
    });
    expect(track).toHaveBeenCalledWith("four_year_details_saved", {
      genEds: 1,
      countsAs: true,
      of: "credit",
    });
    expect(canUndo(useFourYear.getState().history)).toBe(true);
  });

  it('says what Testudo listed once: no "came in as" note under it', () => {
    open([chem], <CreditPanel entryId="entry_chem" />);
    expect(screen.getByText(/Testudo lists it as/)).toHaveTextContent(
      "Testudo lists it as CHEM1XX",
    );
    expect(screen.queryByText(/came in as/)).toBeNull();
    expect(screen.queryByText("Worth knowing")).toBeNull();
  });

  it("finds a course by typing, and Enter picks the top one", async () => {
    const user = open([chem], <CreditPanel entryId="entry_chem" />);
    const field = screen.getByLabelText("Counts as");
    await user.type(field, "calc");
    const top = await screen.findByRole("option", { name: /MATH241/ });
    // The pointer moving over a row picks it, and it stays marked (the
    // list's one fill) once the pointer has gone.
    const list = screen.getByRole("listbox");
    const marked = () => [
      ...list.querySelectorAll(
        '[data-state="previewed"][aria-selected="true"]',
      ),
    ];
    fireEvent.pointerMove(top, { pointerType: "mouse", clientY: 10 });
    expect(marked()).toEqual([top]);
    fireEvent.pointerLeave(list, { pointerType: "mouse" });
    expect(list.querySelector("[data-glide-fill]")).toHaveAttribute(
      "data-shown",
      "true",
    );
    // Typing on, with the pointer (a pen here) on another row, marks the top
    // one again: it's what Enter picks.
    await user.clear(field);
    await user.type(field, "chem");
    const rows = within(list).getAllByRole("option");
    expect(rows.length).toBeGreaterThan(1);
    expect(marked()).toEqual([rows[0]]);
    fireEvent.pointerMove(rows[1] as HTMLElement, {
      pointerType: "pen",
      clientY: 90,
    });
    expect(marked()).toEqual([rows[1]]);
    await user.clear(field);
    await user.type(field, "calc");
    expect(marked()).toEqual([within(list).getAllByRole("option")[0]]);
    await user.keyboard("{Enter}");
    expect(screen.getByText("MATH241", { exact: true })).toBeInTheDocument();
    expect(openEntry("entry_chem")).not.toHaveProperty("countsAs");
  });

  it("saves no UMD course as an answer", async () => {
    const user = open([chem], <CreditPanel entryId="entry_chem" />);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(openEntry("entry_chem")).toMatchObject({ countsAs: null });
  });
});

describe("course info", () => {
  it("keeps what's typed while the picked course loads", async () => {
    const source = courseIndexSource([
      aCourseIndexEntry({ code: "CHEM131", title: "Chemistry I" }),
      aCourseIndexEntry({ code: "MATH241", title: "Calculus III" }),
    ]);
    let arrive = () => {};
    const slow = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    connectPublished({
      ...source,
      readJson: async (key, ...rest) => {
        if (key.includes("MATH")) await slow;
        return source.readJson(key, ...rest);
      },
    });
    const honors = aFourYearEntry({
      id: "entry_h",
      code: "CHEM131H",
      term: "202601",
      credits: 3,
      source: "transcript",
    });
    const user = open([honors], <CoursePanel code="CHEM131H" />);
    const form = await screen.findByRole("form", { name: "Add course info" });
    await user.type(within(form).getByLabelText("Counts as"), "math241");
    await user.click(
      await within(form).findByRole("option", { name: /^MATH241/ }),
    );
    const title = within(form).getByLabelText("Title");
    await user.clear(title);
    await user.type(title, "Mine");
    await act(async () => arrive());
    // MATH241 is in now: it's offered, and nothing typed is replaced.
    expect(
      await within(form).findByRole("button", {
        name: "Use MATH241's credits and GenEds",
      }),
    ).toBeVisible();
    expect(title).toHaveValue("Mine");
  });

  it("says what a code Testudo doesn't list counts as", async () => {
    const honors = aFourYearEntry({
      id: "entry_h",
      code: "CHEM131H",
      term: "202601",
      credits: 3,
      source: "transcript",
      transcript: { title: "HONORS CHEMISTRY", via: "umd" },
    });
    // CHEM's file lists CHEM131, not CHEM131H: Testudo doesn't list it.
    const user = open([honors], <CoursePanel code="CHEM131H" />);
    // Once CHEM's file says it isn't there.
    const form = await screen.findByRole("form", { name: "Add course info" });
    await user.type(within(form).getByLabelText("Counts as"), "chem131");
    await user.click(
      await within(form).findByRole("option", { name: /^CHEM131/ }),
    );
    await user.click(
      within(form).getByRole("button", { name: "Save course info" }),
    );
    expect(openEntry("entry_h")).toMatchObject({
      details: { title: "Chemistry I", countsAs: "CHEM131" },
    });
  });
});

describe("the keyboard in Counts as", () => {
  const courses = [
    aCourseIndexEntry({ code: "CHEM131", title: "Chemistry I" }),
    aCourseIndexEntry({ code: "MATH241", title: "Calculus III" }),
  ];
  beforeEach(() => connectPublished(courseIndexSource(courses)));
  const search = () => screen.getByLabelText("Counts as");

  it("Enter with no match saves nothing", async () => {
    const user = open(
      [{ ...chem, countsAs: "CHEM131" }],
      <CreditPanel entryId="entry_chem" />,
    );
    await user.click(await screen.findByRole("button", { name: "Change" }));
    await user.type(search(), "zzzz");
    await screen.findByText(/No course in Testudo matches that/);
    await user.keyboard("{Enter}");
    expect(search()).toHaveValue("zzzz");
    expect(openEntry("entry_chem")).toMatchObject({ countsAs: "CHEM131" });
  });

  it("Enter before the courses load picks once they have", async () => {
    const source = courseIndexSource(courses);
    let arrive = () => {};
    const coming = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    const readJson: typeof source.readJson = async (...args) => {
      await coming;
      return source.readJson(...args);
    };
    connectPublished({ ...source, readJson });
    const user = open([chem], <CreditPanel entryId="entry_chem" />);
    await user.type(search(), "math241{Enter}");
    act(() => arrive());
    expect(await screen.findByRole("button", { name: "Change" })).toBeVisible();
    expect(screen.getByText("MATH241")).toBeVisible();
    expect(openEntry("entry_chem")).not.toHaveProperty("countsAs");
  });

  it("moves to what takes the pressed control's place", async () => {
    const user = open([chem], <CreditPanel entryId="entry_chem" />);
    await user.type(search(), "calc");
    await screen.findByRole("option", { name: /MATH241/ });
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Change" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(search()).toHaveFocus();
  });

  it("stays on Save, which starts the form over", async () => {
    const user = open([chem], <CreditPanel entryId="entry_chem" />);
    await user.type(search(), "calc");
    await screen.findByRole("option", { name: /MATH241/ });
    await user.keyboard("{Enter}");
    act(() => screen.getByRole("button", { name: "Save" }).focus());
    await user.keyboard("{Enter}");
    expect(openEntry("entry_chem")).toMatchObject({ countsAs: "MATH241" });
    const save = await screen.findByRole("button", { name: "Save changes" });
    await waitFor(() => expect(save).toHaveFocus());
    // Nothing's changed since: a second press does nothing.
    const past = useFourYear.getState().history.past.length;
    await user.keyboard("{Enter}");
    expect(useFourYear.getState().history.past).toHaveLength(past);
  });

  it("stays in the field when Enter saves without starting the form over", async () => {
    const user = open(
      [{ ...chem, countsAs: undefined }],
      <CreditPanel entryId="entry_chem" />,
    );
    const credits = await screen.findByLabelText("Credits");
    await user.click(credits);
    await user.keyboard("{Enter}");
    expect(openEntry("entry_chem")).toMatchObject({ countsAs: null });
    await act(() => new Promise((done) => setTimeout(done, 100)));
    expect(credits).toHaveFocus();
  });
});
