import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ReactNode, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FourYearTemplate } from "~/core/schema/four-year";
import { useAccount } from "~/features/auth/account-store";
import { aFourYear, aFourYearEntry } from "~/fixtures";
import { track } from "~/lib/analytics";
import { connectPublished } from "~/state/query/published";
import { TooltipProvider } from "~/ui/tooltip";
import { PlanFirstVisit } from "./first-visit";
import {
  PlanModelProvider,
  type PlanNav,
  PlanNavProvider,
  usePlanModel,
} from "./model";
import { activeDoc, INITIAL_FOUR_YEAR_STORE, useFourYear } from "./store";
import { loadTemplates } from "./template-files";
import { SamplesView } from "./template-panel";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

// Samples (docs/V3.md §2.11, docs/PRODUCT-MODEL.md §3) with the real
// Computer Science sample: a list to pick from, and the pinned footer's
// "Use this sample", which fills empty semesters from the plan's first,
// never touches one that has something, and Undo takes it back whole.

const TODAY = "2026-09-26";

function nav(go: PlanNav["go"], back: PlanNav["back"] = vi.fn()): PlanNav {
  return { search: { tab: "templates" }, go, back };
}

function Harness({
  children,
  go,
  back,
}: {
  children: ReactNode;
  go: PlanNav["go"];
  back: PlanNav["back"];
}) {
  const doc = useFourYear(activeDoc);
  const model = usePlanModel(
    // biome-ignore lint/style/noNonNullAssertion: each test opens a doc first
    doc!,
    TODAY,
    undefined,
  );
  return (
    <TooltipProvider>
      <PlanNavProvider value={nav(go, back)}>
        <PlanModelProvider value={model}>{children}</PlanModelProvider>
      </PlanNavProvider>
    </TooltipProvider>
  );
}

async function renderPanel(docOverrides: Parameters<typeof aFourYear>[0] = {}) {
  const doc = aFourYear({ firstTermId: "202608", ...docOverrides });
  useFourYear.setState({
    ...INITIAL_FOUR_YEAR_STORE,
    phase: "ready",
    history: { past: [], present: { docs: [doc] }, future: [] },
    activeId: doc.id,
  });
  const go = vi.fn();
  const back = vi.fn();
  const user = userEvent.setup();
  const templates = await loadTemplates();
  render(
    <Harness go={go} back={back}>
      <Picking templates={templates} />
    </Harness>,
  );
  await screen.findByRole("button", { name: "Computer Science" });
  return { user, go, back };
}

/** Samples with its `?sample=` kept in state, as its route keeps it in the URL. */
function Picking({ templates }: { templates: readonly FourYearTemplate[] }) {
  const [sample, setSample] = useState<string | undefined>();
  return (
    <SamplesView templates={templates} sample={sample} onPick={setSample} />
  );
}

const useIt = () => screen.getByRole("button", { name: "Use this sample" });

const openDoc = () => {
  const doc = activeDoc(useFourYear.getState());
  if (!doc) throw new Error("no doc");
  return doc;
};

const termsOf = (entries: readonly { term: string }[]) => [
  ...new Set(entries.map((e) => e.term)),
];

beforeEach(() => {
  vi.mocked(track).mockClear();
  // Adding a sample loads its departments; here there's nothing to fetch.
  connectPublished(null);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Samples", () => {
  it("lists Empty semesters first while the plan is empty, and it goes to the semesters", async () => {
    const { user, go } = await renderPanel();
    const rows = within(
      screen.getByRole("list", { name: "By major" }),
    ).getAllByRole("button");
    expect(rows.map((r) => r.textContent)).toEqual([
      "Empty semesters",
      "Computer Science",
    ]);
    // Nothing picked: nothing to use yet, and no button that can't be pressed.
    expect(
      screen.queryByRole("button", { name: "Use this sample" }),
    ).toBeNull();
    expect(
      screen.getByText("Pick a sample to see it on your semesters."),
    ).toBeInTheDocument();
    await user.click(rows[0] as HTMLElement);
    expect(rows[0]).toHaveAttribute("aria-pressed", "true");
    await user.click(useIt());
    expect(openDoc().entries).toEqual([]);
    expect(go).toHaveBeenCalledWith({ tab: undefined });
    expect(track).toHaveBeenCalledWith("template_applied", {
      template: "empty",
    });
  });

  it("leaves Empty semesters out once the plan has courses", async () => {
    await renderPanel({ entries: [aFourYearEntry({ term: "202608" })] });
    expect(
      screen.queryByRole("button", { name: "Empty semesters" }),
    ).toBeNull();
  });

  it("says what a picked sample is, where it comes from and what it fills", async () => {
    const { user } = await renderPanel();
    expect(
      screen.getByText("8 semesters · 104 credits · 2026–27 requirements"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Computer Science" }));
    const details = screen.getByRole("region", { name: "Computer Science" });
    expect(
      within(details).getByText(
        /Department of Computer Science's General Track/,
      ),
    ).toBeInTheDocument();
    expect(
      within(details).getByRole("link", { name: "See the source" }),
    ).toHaveAttribute(
      "href",
      "https://undergrad.cs.umd.edu/degree-requirements-cs-major",
    );
    expect(
      screen.getByText("Fills 8 empty semesters, from Fall 2026."),
    ).toBeInTheDocument();
    // An empty plan has nothing to keep apart from: one way to add it.
    expect(
      screen.queryByRole("button", {
        name: "Start a new four-year plan from it",
      }),
    ).toBeNull();
  });

  it("fills an empty plan in one step, which Undo takes back", async () => {
    const { user, go } = await renderPanel();
    await user.click(screen.getByRole("button", { name: "Computer Science" }));
    await user.click(useIt());
    const doc = openDoc();
    expect(doc.entries).toHaveLength(32);
    expect(doc.entries.every((e) => e.source === "template")).toBe(true);
    expect(termsOf(doc.entries)).toEqual([
      "202608",
      "202701",
      "202708",
      "202801",
      "202808",
      "202901",
      "202908",
      "203001",
    ]);
    expect(doc.template).toEqual({
      id: "cmsc-2026",
      department: "Department of Computer Science",
      year: "2026–27",
    });
    expect(useFourYear.getState().notice?.label).toBe(
      "Added the Computer Science sample plan to 8 semesters",
    );
    expect(track).toHaveBeenCalledWith("template_applied", {
      template: "cmsc-2026",
    });
    expect(go).toHaveBeenCalledWith({ tab: undefined });

    useFourYear.getState().undo();
    expect(openDoc().entries).toEqual([]);
    expect(openDoc().template).toBeNull();
  });

  it("never touches a semester that has something", async () => {
    const mine = aFourYearEntry({
      id: "entry_mine",
      term: "202608",
      code: "MATH140",
    });
    const { user } = await renderPanel({ entries: [mine] });
    await user.click(screen.getByRole("button", { name: "Computer Science" }));
    expect(
      screen.getByText(
        "Fills 7 empty semesters, from Spring 2027. Fall 2026 has courses, so it stays as it is.",
      ),
    ).toBeInTheDocument();
    await user.click(useIt());
    const doc = openDoc();
    expect(doc.entries.filter((e) => e.term === "202608")).toEqual([mine]);
    expect(doc.entries).toHaveLength(1 + 28);
    expect(useFourYear.getState().notice?.label).toBe(
      "Added the Computer Science sample plan to 7 semesters",
    );
  });

  it("offers a plan of its own once every semester it covers has something", async () => {
    const entries = [
      "202608",
      "202701",
      "202708",
      "202801",
      "202808",
      "202901",
      "202908",
      "203001",
    ].map((term, i) => aFourYearEntry({ id: `entry_${i}`, term }));
    const { user } = await renderPanel({ entries });
    await user.click(screen.getByRole("button", { name: "Computer Science" }));
    expect(
      screen.queryByRole("button", { name: "Use this sample" }),
    ).toBeNull();
    expect(
      screen.getByText(
        "Every semester it covers already has courses, so there's nothing to fill.",
      ),
    ).toBeInTheDocument();
    // The footer's one button, filled: never a disabled one.
    expect(
      screen.getByRole("button", {
        name: "Start a new four-year plan from it",
      }),
    ).toBeEnabled();
  });

  it("counts semesters from the plan's start, which it can change", async () => {
    const { user } = await renderPanel();
    await user.click(screen.getByRole("button", { name: "Computer Science" }));
    await user.click(screen.getByLabelText("Your four-year plan starts in"));
    await user.click(
      await screen.findByRole("option", { name: "Spring 2026" }),
    );
    expect(openDoc().firstTermId).toBe("202601");
    await waitFor(() =>
      expect(
        screen.getByText("Fills 8 empty semesters, from Spring 2026."),
      ).toBeInTheDocument(),
    );
    await user.click(useIt());
    expect(termsOf(openDoc().entries)[0]).toBe("202601");
  });

  it("starts a new plan from it, leaving the open one as it is", async () => {
    const mine = aFourYearEntry({ id: "entry_mine", term: "202608" });
    const { user } = await renderPanel({ entries: [mine] });
    await user.click(screen.getByRole("button", { name: "Computer Science" }));
    await user.click(
      screen.getByRole("button", {
        name: "Start a new four-year plan from it",
      }),
    );
    const { docs } = useFourYear.getState().history.present;
    expect(docs).toHaveLength(2);
    expect(docs[0]?.entries).toEqual([mine]);
    const created = openDoc();
    expect(created.id).toBe(docs[1]?.id);
    expect(created.name).toBe("My plan 2");
    expect(created.entries).toHaveLength(32);
    expect(track).toHaveBeenCalledWith("four_year_created", {
      source: "template",
    });
    useFourYear.getState().undo();
    expect(useFourYear.getState().history.present.docs).toHaveLength(1);
  });

  it("goes back to Progress", async () => {
    const { user, back } = await renderPanel();
    await user.click(screen.getByRole("button", { name: "Back to Progress" }));
    expect(back).toHaveBeenCalledWith({ tab: undefined });
  });
});

describe("the first visit", () => {
  it("offers a sample filled and the transcript outline, over an example", () => {
    useFourYear.setState({ ...INITIAL_FOUR_YEAR_STORE, phase: "ready" });
    render(
      <TooltipProvider>
        <PlanFirstVisit today={TODAY} nav={nav(vi.fn())} />
      </TooltipProvider>,
    );
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Start your four-year plan",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Start from a sample" }),
    ).toHaveAttribute("data-variant", "default");
    expect(
      screen.getByRole("button", { name: "Import your transcript" }),
    ).toHaveAttribute("data-variant", "outline");
    // Two ways in, no quiet third: empty semesters is the first sample.
    expect(screen.getAllByRole("button")).toHaveLength(2);
    expect(screen.getByText("Example")).toBeVisible();
  });

  it("opens a new plan on Samples", async () => {
    useFourYear.setState({ ...INITIAL_FOUR_YEAR_STORE, phase: "ready" });
    const go = vi.fn();
    render(
      <TooltipProvider>
        <PlanFirstVisit today={TODAY} nav={nav(go)} />
      </TooltipProvider>,
    );
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Start from a sample" }));
    expect(useFourYear.getState().history.present.docs).toHaveLength(1);
    expect(openDoc().firstTermId).toBe("202608");
    expect(go).toHaveBeenCalledWith({ tab: "templates" });
    expect(track).toHaveBeenCalledWith("four_year_created", {
      source: "template",
    });
  });

  it("says where the plan is kept: this browser signed out, the account signed in", () => {
    useFourYear.setState({ ...INITIAL_FOUR_YEAR_STORE, phase: "ready" });
    useAccount.setState({ status: "signed-out", user: null });
    const { unmount } = render(
      <TooltipProvider>
        <PlanFirstVisit today={TODAY} nav={nav(vi.fn())} />
      </TooltipProvider>,
    );
    expect(
      screen.getByText(/saved in this browser with nothing to sign up for/),
    ).toBeInTheDocument();
    unmount();

    useAccount.setState({ status: "signed-in" });
    render(
      <TooltipProvider>
        <PlanFirstVisit today={TODAY} nav={nav(vi.fn())} />
      </TooltipProvider>,
    );
    expect(screen.queryByText(/in this browser/)).toBeNull();
    expect(screen.getByText(/saved to your account\.$/)).toBeInTheDocument();
    useAccount.setState({ status: "loading" });
  });

  it("starts the sample plan's four-year plan in the semester you pick", async () => {
    useFourYear.setState({ ...INITIAL_FOUR_YEAR_STORE, phase: "ready" });
    const go = vi.fn();
    const user = userEvent.setup();
    render(
      <TooltipProvider>
        <PlanFirstVisit today={TODAY} nav={nav(go)} />
      </TooltipProvider>,
    );
    await user.click(screen.getByLabelText("I started at UMD in"));
    await user.click(await screen.findByRole("option", { name: "Fall 2025" }));
    await user.click(
      screen.getByRole("button", { name: "Start from a sample" }),
    );
    expect(openDoc().firstTermId).toBe("202508");
    expect(go).toHaveBeenCalledWith({ tab: "templates" });
  });
});
