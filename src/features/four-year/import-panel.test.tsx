import { onlineManager } from "@tanstack/react-query";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fourYearCourses } from "~/core/four-year/course-lookup";
import { statusAround } from "~/core/four-year/test-helpers";
import {
  EMPTY_TRANSCRIPT_CHECKS,
  parseTranscript,
  pendingChoices,
  transcriptRows,
} from "~/core/four-year/transcript";
import { PASTES } from "~/core/four-year/transcript/__fixtures__/pastes";
import { canUndo } from "~/core/plans/history";
import {
  aCourseIndexEntry,
  aFourYear,
  aFourYearEntry,
  aFourYearWildcardEntry,
} from "~/fixtures";
import { MOBILE_QUERY } from "~/hooks/use-media-query";
import { track } from "~/lib/analytics";
import { DataError } from "~/state/data-source";
import { courseIndexSource } from "~/state/query/course-index-testing";
import { connectPublished } from "~/state/query/published";
import { renderInRouter } from "~/ui/test-utils";
import { TooltipProvider } from "~/ui/tooltip";
import { removeGrades } from "./actions";
import { PlanFirstVisit } from "./first-visit";
import { afterImportNote, ImportView } from "./import-panel";
import {
  resetTranscriptImport,
  toggleRow,
  useTranscriptImport,
} from "./import-state";
import {
  PlanModelProvider,
  type PlanNav,
  PlanNavProvider,
  usePlanModel,
} from "./model";
import { activeDoc, INITIAL_FOUR_YEAR_STORE, useFourYear } from "./store";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

// Import (docs/V3.md §2.10), a reading page of steps, at phone width: copy,
// paste, then check what will be added (skip, "or", mapping) and add it.

const TODAY = "2026-09-26";

function paste(name: string): string {
  const text = PASTES[name];
  if (text === undefined) throw new Error(`No paste ${name}`);
  return text;
}

function nav(go: PlanNav["go"] = vi.fn()): PlanNav {
  return { search: { tab: "import" }, go, back: vi.fn() };
}

function Harness({ children, go }: { children: ReactNode; go: PlanNav["go"] }) {
  const doc = useFourYear(activeDoc);
  const model = usePlanModel(
    // biome-ignore lint/style/noNonNullAssertion: each test opens a doc first
    doc!,
    TODAY,
    undefined,
  );
  return (
    <TooltipProvider>
      <PlanNavProvider value={nav(go)}>
        <PlanModelProvider value={model}>{children}</PlanModelProvider>
      </PlanNavProvider>
    </TooltipProvider>
  );
}

async function renderPanel(docOverrides: Parameters<typeof aFourYear>[0] = {}) {
  const doc = aFourYear({ firstTermId: "202408", ...docOverrides });
  useFourYear.setState({
    ...INITIAL_FOUR_YEAR_STORE,
    phase: "ready",
    history: { past: [], present: { docs: [doc] }, future: [] },
    activeId: doc.id,
  });
  const go = vi.fn();
  const user = userEvent.setup();
  renderInRouter(
    <Harness go={go}>
      <ImportView />
    </Harness>,
    "/plan/import",
  );
  // Named by its step's heading.
  const box = await screen.findByLabelText("2. Paste it here");
  return {
    user,
    go,
    /** Pasting, the way the clipboard does: all at once. */
    paste: async (text: string) => {
      await user.click(box);
      await user.paste(text);
    },
  };
}

const openDoc = () => {
  const doc = activeDoc(useFourYear.getState());
  if (!doc) throw new Error("no doc");
  return doc;
};

/** Phone width: the check list sits under the paste, in the panel. */
function phoneWidth() {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches: query === MOBILE_QUERY,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
}

beforeEach(() => {
  phoneWidth();
  vi.mocked(track).mockClear();
  resetTranscriptImport();
  connectPublished(
    courseIndexSource([
      aCourseIndexEntry({
        code: "CMSC131",
        title: "Object-Oriented Programming I",
      }),
      aCourseIndexEntry({
        code: "PSYC100",
        title: "Introduction to Psychology",
      }),
      aCourseIndexEntry({ code: "CHEM131", title: "Chemistry I" }),
    ]),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("paste", () => {
  it("says where to copy from, and that the transcript stays in the browser, once", async () => {
    await renderPanel();
    expect(
      screen.getByRole("heading", { level: 1, name: "Import your transcript" }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual(["1. Copy your unofficial transcript", "2. Paste it here"]);
    expect(screen.getByText(/open Unofficial Transcript/)).toBeInTheDocument();
    expect(screen.getAllByText(/stays in this browser/)).toHaveLength(1);
    expect(screen.getByLabelText("2. Paste it here")).toHaveFocus();
    expect(screen.getByRole("link", { name: "My plan" })).toHaveAttribute(
      "href",
      "/plan",
    );
  });

  it("says so when the paste isn't a transcript, and where to copy it from", async () => {
    const { paste: type } = await renderPanel();
    await type("Dear Sam, your advising appointment is on Tuesday.");
    expect(
      screen.getByText(
        "That doesn't look like a UMD unofficial transcript. Copy the whole page from Testudo's Unofficial Transcript.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Add/ })).toBeNull();
  });

  it("keeps the paste out of spell checkers and analytics", async () => {
    await renderPanel();
    const box = screen.getByLabelText("2. Paste it here");
    expect(box).toHaveAttribute("spellcheck", "false");
    expect(box).toHaveAttribute("data-private");
  });

  it("counts a paste for analytics with numbers only, once it settles", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { paste: type } = await renderPanel();
    await type(paste("synthetic-in-progress"));
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(track).toHaveBeenCalledTimes(1);
    const [event, props] = vi.mocked(track).mock.calls[0] ?? [];
    expect(event).toBe("transcript_parsed");
    const parsed = parseTranscript(paste("synthetic-in-progress"));
    expect(props).toEqual({
      recognized: true,
      lines: parsed.lines.length,
      choices: pendingChoices(
        transcriptRows(parsed).rows,
        EMPTY_TRANSCRIPT_CHECKS,
      ),
      skipped: 5,
    });
  });
});

describe("check", () => {
  it("shows what was read by semester, with the catalog's title", async () => {
    const { paste: type } = await renderPanel();
    await type(paste("synthetic-ap-transfer"));
    const fall = screen.getByRole("region", {
      name: "Fall 2024, from your transcript",
    });
    expect(within(fall).getByText("CMSC131")).toBeInTheDocument();
    // The catalog's title, once the course list has loaded.
    expect(
      await within(fall).findByText("Object-Oriented Programming I"),
    ).toBeInTheDocument();
    // An ordinary UMD course isn't labeled as credit from elsewhere.
    expect(within(fall).queryByText(/transfer credit/)).toBeNull();
    for (const term of [
      "Before UMD",
      "Winter 2025",
      "Spring 2025",
      "Summer 2025",
    ])
      expect(
        screen.getByRole("region", { name: `${term}, from your transcript` }),
      ).toBeInTheDocument();
  });

  it("flags a code Testudo doesn't have", async () => {
    const { paste: type } = await renderPanel();
    await type(paste("synthetic-ap-transfer"));
    const fall = screen.getByRole("region", {
      name: "Fall 2024, from your transcript",
    });
    // CMSC100 isn't in the search file above; CMSC131 is.
    await waitFor(() =>
      expect(
        within(fall).getAllByText(/Not in Testudo's course list/),
      ).toHaveLength(4),
    );
  });

  it("says nothing about Testudo's list for a course that's left out", async () => {
    const { paste: type } = await renderPanel();
    await type(paste("synthetic-in-progress"));
    // MUSC205 was withdrawn (W): left out, so not "it imports with…".
    const row = screen
      .getByRole("checkbox", { name: "Import MUSC205" })
      .closest("li") as HTMLElement;
    await waitFor(() =>
      expect(row).toHaveTextContent("Withdrawn (W), so it's left out."),
    );
    expect(row).not.toHaveTextContent(/imports/);
  });

  it("waits for each 'or' to be chosen before importing", async () => {
    const { paste: type, user } = await renderPanel();
    await type(paste("synthetic-ap-transfer"));
    // Until then, the button takes you to the picks rather than importing.
    expect(screen.queryByRole("button", { name: "Add 21 courses" })).toBeNull();
    await user.click(
      screen.getByRole("button", { name: "Pick a GenEd for 2 courses" }),
    );
    const psyc = screen.getByRole("radiogroup", { name: /PSYC100/ });
    expect(psyc.contains(document.activeElement)).toBe(true);
    await user.click(within(psyc).getByRole("radio", { name: "DSNS" }));
    expect(
      screen.getByRole("button", { name: "Pick a GenEd for 1 course" }),
    ).toBeVisible();
    const aasp = screen.getByRole("radiogroup", { name: /AASP100/ });
    await user.click(within(aasp).getByRole("radio", { name: "DSHU" }));
    expect(
      screen.getByRole("button", { name: "Add 21 courses" }),
    ).toBeEnabled();
  });

  it("leaves a line out, and ticks a skipped one back in", async () => {
    const { paste: type, user } = await renderPanel();
    await type(paste("synthetic-in-progress"));
    // The count is over the list while "or"s wait for picks.
    const summary = screen.getByText(/^\d+ courses from /);
    const count = Number(summary.textContent?.match(/\d+/)?.[0]);
    await user.click(screen.getByRole("checkbox", { name: "Import BMGT110" }));
    expect(
      screen.getByText("Imported anyway, without a grade."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "Import CMSC216" }));
    expect(summary).toHaveTextContent(`${count} courses`);
    expect(
      screen.getAllByText("Withdrawn (W), so it's left out."),
    ).toHaveLength(2);
  });

  it("says what transfer credit counts as, or keeps it as credit", async () => {
    const { paste: type, user } = await renderPanel();
    await type(paste("synthetic-ap-transfer"));
    const field = screen.getByLabelText(/Testudo lists it as CHEM1XX/);
    expect(
      screen.getByText("It imports as AP credit, 4 credits."),
    ).toBeInTheDocument();
    await user.type(field, "chem 1");
    expect(
      screen.getByText("Type a course code, like CHEM131."),
    ).toBeInTheDocument();
    await user.type(field, "31");
    expect(
      await screen.findByText("Counts as CHEM131, Chemistry I."),
    ).toBeInTheDocument();
  });

  it("shows each grade it will bring in, with no box to leave them out", async () => {
    const { paste: type } = await renderPanel();
    await type(paste("synthetic-ap-transfer"));
    const fall = screen.getByRole("region", {
      name: "Fall 2024, from your transcript",
    });
    expect(within(fall).getByText("A-")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Keep grades" })).toBeNull();
  });
});

describe("import", () => {
  async function checked() {
    const panel = await renderPanel();
    await panel.paste(paste("synthetic-ap-transfer"));
    for (const [course, code] of [
      ["PSYC100", "DSNS"],
      ["AASP100", "DSHU"],
    ] as const)
      await panel.user.click(
        within(
          screen.getByRole("radiogroup", { name: new RegExp(course) }),
        ).getByRole("radio", { name: code }),
      );
    return panel;
  }

  it("imports in one undoable step, then forgets the paste", async () => {
    const { user, go } = await checked();
    const before = useFourYear.getState().history;
    await user.click(screen.getByRole("button", { name: "Add 21 courses" }));
    await waitFor(() => expect(openDoc().entries).toHaveLength(21));
    const { history, notice } = useFourYear.getState();
    expect(history.past).toEqual([before.present]);
    expect(canUndo(history)).toBe(true);
    expect(notice?.label).toBe(
      "Imported 21 courses from 4 semesters and Before UMD",
    );
    expect(Object.keys(openDoc().grades)).toHaveLength(18);
    expect(openDoc().firstTermId).toBe("202408");
    expect(useTranscriptImport.getState().text).toBe("");
    // A phone opens its strip on the latest semester that came in.
    expect(go).toHaveBeenCalledWith({ tab: undefined, semester: "202505" });

    useFourYear.getState().undo();
    expect(openDoc().entries).toHaveLength(0);
    useFourYear.getState().redo();
    expect(openDoc().entries).toHaveLength(21);
  });

  it("stops if another plan opens while the course list loads", async () => {
    // The course list answers only when let go.
    const index = courseIndexSource([
      aCourseIndexEntry({ code: "CHEM131", title: "Chemistry I" }),
    ]);
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    connectPublished({
      ...index,
      readJson: async (key, options) => {
        if (key.startsWith("courses/search.")) await gate;
        return index.readJson(key, options);
      },
    });
    const { user } = await checked();
    const first = openDoc();
    await user.click(screen.getByRole("button", { name: "Add 21 courses" }));
    // Meanwhile, another plan opens.
    const other = aFourYear({ id: "fouryear_other", name: "Other plan" });
    act(() =>
      useFourYear.setState((s) => ({
        activeId: other.id,
        history: {
          ...s.history,
          present: { docs: [...s.history.present.docs, other] },
        },
      })),
    );
    await act(async () => release());
    await waitFor(() =>
      expect(useTranscriptImport.getState().busy).toBe(false),
    );
    const docs = useFourYear.getState().history.present.docs;
    expect(docs.find((d) => d.id === first.id)?.entries).toHaveLength(0);
    expect(docs.find((d) => d.id === other.id)?.entries).toHaveLength(0);
  });

  it.each([
    ["Import was left", resetTranscriptImport],
    ["a course was unticked", () => toggleRow("line:0")],
  ])("adds nothing once %s while the course list loads", async (_, change) => {
    const index = courseIndexSource([
      aCourseIndexEntry({ code: "CHEM131", title: "Chemistry I" }),
    ]);
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    connectPublished({
      ...index,
      readJson: async (key, options) => {
        if (key.startsWith("courses/search.")) await gate;
        return index.readJson(key, options);
      },
    });
    const { user, go } = await checked();
    await user.click(screen.getByRole("button", { name: "Add 21 courses" }));
    expect(useTranscriptImport.getState().busy).toBe(true);
    act(change);
    await act(async () => release());
    await waitFor(() =>
      expect(useTranscriptImport.getState().busy).toBe(false),
    );
    // Long enough for an import that was still going to land.
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(openDoc().entries).toHaveLength(0);
    expect(go).not.toHaveBeenCalled();
  });

  it("says it couldn't reach the server when offline, and imports nothing", async () => {
    const { user } = await checked();
    // Offline from here, with nothing of these departments saved: the
    // real retry policy, so nothing waits for the connection.
    const index = courseIndexSource([]);
    connectPublished({
      ...index,
      readJson: async (key) => {
        throw new DataError(key, "network", "offline");
      },
    });
    onlineManager.setOnline(false);
    try {
      await user.click(screen.getByRole("button", { name: "Add 21 courses" }));
      expect(
        await screen.findByText(
          "We couldn't reach terpsicle.com to look up these courses. Check your connection and try again.",
        ),
      ).toBeInTheDocument();
      expect(useTranscriptImport.getState().busy).toBe(false);
      expect(openDoc().entries).toHaveLength(0);
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it("sends analytics a count, never what was imported", async () => {
    const { user } = await checked();
    vi.mocked(track).mockClear();
    await user.click(screen.getByRole("button", { name: "Add 21 courses" }));
    await waitFor(() =>
      expect(track).toHaveBeenCalledWith("transcript_imported", {
        lines: 21,
      }),
    );
  });

  it("keeps planned semesters and the courses people added themselves", async () => {
    const planned = aFourYearEntry({
      id: "entry_planned_1",
      term: "202701",
      code: "CMSC351",
    });
    const typed = aFourYearEntry({
      id: "entry_typed_01",
      term: "202408",
      code: "CMSC216",
    });
    await renderPanel({ entries: [typed, planned] });
    expect(screen.queryByText(/This replaces your done/)).toBeNull();
    const panel = { user: userEvent.setup() };
    await panel.user.click(screen.getByLabelText("2. Paste it here"));
    await panel.user.paste(paste("synthetic-four-semesters"));
    expect(
      screen.getByText(/This replaces your done and in-progress semesters/),
    ).toBeInTheDocument();
    for (const [course, code] of [
      ["PSYC100", "DSHS"],
      ["GEOL100", "DSNS"],
      ["HIST200", "DSHU"],
    ] as const)
      await panel.user.click(
        within(
          screen.getByRole("radiogroup", { name: new RegExp(course) }),
        ).getByRole("radio", { name: code }),
      );
    await panel.user.click(
      screen.getByRole("button", { name: "Add 24 courses" }),
    );
    await waitFor(() => expect(openDoc().entries).toHaveLength(26));
    expect(openDoc().entries.map((e) => e.id)).toEqual(
      expect.arrayContaining(["entry_planned_1", "entry_typed_01"]),
    );
  });

  it("takes out a course you typed that the transcript says you withdrew from", async () => {
    const typed = (id: string, code: string) =>
      aFourYearEntry({ id, term: "202508", code });
    const view = await renderPanel({
      entries: [typed("entry_w", "CHEM231"), typed("entry_kept", "CMSC216")],
    });
    await view.paste(
      "Fall 2025\n    CMSC131  OBJECT-ORIENTED PROG I   A   4.00  4.00  16.00\n" +
        "    CHEM231  ORGANIC CHEMISTRY I   W   3.00  0.00  0.00",
    );
    await view.user.click(screen.getByRole("button", { name: "Add 1 course" }));
    await waitFor(() =>
      expect(
        openDoc().entries.flatMap((e) => (e.kind === "course" ? [e.code] : [])),
      ).toEqual(["CMSC216", "CMSC131"]),
    );
  });

  it("names a planned semester the transcript replaces, and keeps the others", async () => {
    const planned = (id: string, term: string) =>
      aFourYearEntry({ id, term, code: "CMSC351", source: "template" });
    const view = await renderPanel({
      entries: [
        planned("entry_next", "202701"),
        planned("entry_far", "202801"),
      ],
    });
    await view.paste(
      "Fall 2026\n    CMSC131 0101  OBJ-ORIENTED PROG I    4.00\n" +
        "Spring 2027\n    PSYC100 0101  INTRO TO PSYCHOLOGY    3.00",
    );
    // What it says is what it does.
    expect(
      screen.getByText(/^This replaces Spring 2027\. .* other planned/),
    ).toBeInTheDocument();
    await view.user.click(
      screen.getByRole("button", { name: "Add 2 courses" }),
    );
    await waitFor(() => expect(openDoc().entries).toHaveLength(3));
    expect(
      openDoc().entries.flatMap((e) =>
        e.kind === "course" ? [`${e.term} ${e.code}`] : [],
      ),
    ).toEqual(["202608 CMSC131", "202701 PSYC100", "202801 CMSC351"]);
  });

  it("removes every grade afterwards in one step, with undo", async () => {
    const { user } = await checked();
    await user.click(screen.getByRole("button", { name: "Add 21 courses" }));
    await waitFor(() => expect(Object.keys(openDoc().grades)).toHaveLength(18));
    removeGrades(openDoc());
    expect(openDoc().grades).toEqual({});
    expect(useFourYear.getState().notice?.label).toBe(
      "Removed the grades from My plan",
    );
    useFourYear.getState().undo();
    expect(Object.keys(openDoc().grades)).toHaveLength(18);
  });
});

describe("the first visit's import card", () => {
  it("opens a plan on the Import page", async () => {
    useFourYear.setState({ ...INITIAL_FOUR_YEAR_STORE, phase: "ready" });
    const go = vi.fn();
    // The whole page, so its footer's links need a router.
    renderInRouter(<PlanFirstVisit today={TODAY} nav={nav(go)} />);
    const start = await screen.findByRole("button", {
      name: "Import your transcript",
    });
    expect(screen.queryByText("Coming next")).toBeNull();
    await userEvent.setup().click(start);
    expect(useFourYear.getState().history.present.docs).toHaveLength(1);
    expect(go).toHaveBeenCalledWith({ tab: "import" });
    expect(track).toHaveBeenCalledWith("four_year_created", {
      source: "import",
    });
  });
});

describe("afterImportNote", () => {
  const lookup = fourYearCourses([
    aCourseIndexEntry({ code: "HIST200", genEds: [[{ code: "DSHS" }]] }),
    aCourseIndexEntry({ code: "HIST210", genEds: [[{ code: "DSHS" }]] }),
  ]);
  const statusOf = statusAround("202608");
  const entry = (id: string, code: string, term: string) =>
    aFourYearEntry({ id: `entry_${id}_00000`, code, term });

  it("names planned repeats of taken courses and placeholders the import made unneeded", () => {
    const doc = aFourYear({
      entries: [
        entry("a", "HIST200", "202601"),
        entry("b", "HIST210", "202601"),
        entry("c", "HIST200", "202708"),
        aFourYearWildcardEntry({
          id: "entry_w_00000",
          term: "202801",
          wildcard: { kind: "gen-ed", code: "DSHS" },
        }),
      ],
    });
    expect(afterImportNote(doc, lookup, statusOf)).toBe(
      "1 planned course is one you've taken and 1 GenEd placeholder isn't needed; Problems can remove them",
    );
  });

  it("says nothing when the import left neither", () => {
    const doc = aFourYear({ entries: [entry("a", "HIST200", "202601")] });
    expect(afterImportNote(doc, lookup, statusOf)).toBeNull();
  });
});
