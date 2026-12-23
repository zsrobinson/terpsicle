import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { railButtonClass } from "~/components/workbench/rail-face";
import { useAccount } from "~/features/auth/account-store";
import { BADGE_TONE, WALK_BADGE_CLASS } from "~/features/calendar/walk-face";
import { meetingKindWords } from "~/features/course-details/words";
import { TERM_TRIGGER } from "~/features/schedule/term-slot";
import { mockCourse } from "~/fixtures";
import { RADIUS } from "~/ui/radius";
import { InRouter } from "~/ui/test-utils";
import { TooltipProvider } from "~/ui/tooltip";
import { HeroWords } from "../hero";
import { Pieces } from "./pieces";
import { PLAN_A, START } from "./plan-a";
import { Screen } from "./screen";
import { stageLine } from "./stages";
import { Story } from "./story";
import { Week } from "./week";

// The story's demos: they work from the keyboard, say what changed in the
// app's own toast with Undo, and show the mock catalog's real sections.

it("stages words halfway through the space below a sticky demo", () => {
  expect(stageLine(664, 386)).toBe(525);
  expect(stageLine(640, 320)).toBe(480);
  expect(stageLine(900, 0)).toBe(450);
});

const toasts = vi.hoisted(
  () => [] as { message: string; onUndo: () => void }[],
);
vi.mock("~/ui/toast", async (original) => ({
  ...(await original<typeof import("~/ui/toast")>()),
  undoToast: (t: { message: string; onUndo: () => void }) => toasts.push(t),
}));

const show = (el: ReactElement) =>
  render(
    <TooltipProvider>
      <InRouter>{el}</InRouter>
    </TooltipProvider>,
  );

const DAY = ["M", "Tu", "W", "Th", "F"] as const;

beforeEach(() => {
  toasts.length = 0;
  useAccount.setState({ status: "signed-out", user: null });
});
afterEach(() => vi.useRealTimers());

/** The demo's files, as written: what they import, not only what they draw. */
const SOURCES = import.meta.glob<string>(["./week.tsx", "./screen.tsx"], {
  query: "?raw",
  import: "default",
  eager: true,
});
const WEEK_SOURCE = SOURCES["./week.tsx"] ?? "";
const SCREEN_SOURCE = SOURCES["./screen.tsx"] ?? "";

describe("Schedule A", () => {
  it("is the mock catalog's sections, meeting where the catalog says", () => {
    for (const course of PLAN_A) {
      const real = mockCourse(course.code);
      expect(real.title).toBe(course.title);
      for (const section of course.sections) {
        const match = real.sections.find((s) => s.code === section.code);
        expect(match, `${course.code} ${section.code}`).toBeDefined();
        expect(match?.instructors).toEqual([section.instructor]);
        const timed = (match?.meetings ?? []).flatMap((m) =>
          m.timed
            ? [
                {
                  days: m.days.join(""),
                  start: m.start,
                  end: m.end,
                  place: `${m.building} ${m.room}`,
                },
              ]
            : [],
        );
        expect(timed).toEqual(
          section.meetings.map((m) => ({
            days: m.days.map((d) => DAY[d]).join(""),
            start: m.start,
            end: m.end,
            place: m.place,
          })),
        );
      }
    }
  });
});

describe("the Problems tab", () => {
  it("fixes the walk and the overlap, watches the full section, and undoes", async () => {
    const user = userEvent.setup();
    let state = START;
    const view = show(
      <Pieces stage={1} state={state} onChange={(next) => (state = next)} />,
    );
    const rerender = () =>
      view.rerender(
        <TooltipProvider>
          <InRouter>
            <Pieces
              stage={1}
              state={state}
              onChange={(next) => (state = next)}
            />
          </InRouter>
        </TooltipProvider>,
      );
    const problems = () =>
      [...document.querySelectorAll("[data-problem]")].map(
        (el) => (el as HTMLElement).dataset.problem,
      );
    expect(problems()).toEqual(["overlap", "tight-connection", "full"]);

    // The walking conflict, from the keyboard.
    screen.getByRole("button", { name: "Switch STAT400 to 0201" }).focus();
    await user.keyboard("{Enter}");
    rerender();
    expect(state.STAT400).toBe("0201");
    expect(problems()).toEqual(["overlap", "full"]);
    expect(toasts.at(-1)?.message).toBe("Switched STAT400 to 0201");
    // Focus lands on the next fix, not the top of the page.
    expect(
      screen.getByRole("button", { name: "Switch ENGL393 to 0205" }),
    ).toHaveFocus();

    await user.click(
      screen.getByRole("button", { name: "Watch CMSC351 0301 for a seat" }),
    );
    rerender();
    expect(state.watching).toBe(true);
    expect(
      screen.getByRole("button", { name: "Watching CMSC351 0301" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(toasts.at(-1)?.message).toBe("Watching CMSC351 0301 for a seat");

    act(() => toasts.at(-1)?.onUndo());
    rerender();
    expect(state).toEqual({ ...START, STAT400: "0201" });

    // An earlier toast's Undo takes back its own change and no other.
    await user.click(
      screen.getByRole("button", { name: "Switch ENGL393 to 0205" }),
    );
    rerender();
    const moved = toasts.find((t) => t.message.startsWith("Switched STAT400"));
    act(() => moved?.onUndo());
    rerender();
    expect(state).toEqual({ ...START, ENGL393: "0205" });
  });

  it("leaves every piece but the current one's inert", () => {
    show(<Pieces stage={3} state={START} onChange={() => {}} />);
    const piece = (name: string) =>
      document.querySelector(`[data-piece="${name}"]`);
    expect(piece("chat")).not.toHaveAttribute("inert");
    expect(piece("reviews")).not.toHaveAttribute("inert");
    // A tab: it closes when you move on.
    expect(piece("problems")).toHaveAttribute("inert");
    // Not landed yet.
    expect(piece("plan")).toHaveAttribute("inert");
    expect(piece("todo")).toHaveAttribute("inert");
  });
});

describe("Chat and Todo", () => {
  it("sends a message into the sample room, and a classmate answers", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    show(<Pieces stage={3} state={START} onChange={() => {}} />);
    const log = screen.getByRole("list", { name: "Messages in CMSC351 0301" });
    expect(within(log).getAllByRole("listitem")).toHaveLength(2);
    await user.type(
      screen.getByRole("textbox", { name: "Message CMSC351 0301" }),
      "Room?{Enter}",
    );
    expect(within(log).getByText("Room?")).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: "Message CMSC351 0301" }),
    ).toHaveValue("");
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(
      within(log).getByText("Sounds good, see you there."),
    ).toBeInTheDocument();
  });

  it("checks a due date off, with Undo", async () => {
    const user = userEvent.setup();
    show(<Pieces stage={5} state={START} onChange={() => {}} />);
    const hw = screen.getByRole("checkbox", { name: "Done: Homework 4" });
    await user.click(hw);
    expect(hw).toBeChecked();
    expect(screen.getByText(/2 to do/)).toBeInTheDocument();
    expect(toasts.at(-1)?.message).toBe("Done: Homework 4");
    // Undone after another was checked: only its own check comes off.
    const undo = toasts.at(-1)?.onUndo;
    const memo = screen.getByRole("checkbox", { name: "Done: Memo draft" });
    await user.click(memo);
    act(() => undo?.());
    expect(hw).not.toBeChecked();
    expect(memo).toBeChecked();
  });
});

describe("the sample scheduler", () => {
  const classes = (el: Element | null) =>
    (el?.getAttribute("class") ?? "").split(/\s+/);
  const has = (el: Element | null, cls: string) =>
    cls.split(" ").every((c) => classes(el).includes(c));

  it("says a discussion as the scheduler's blocks do: the whole word, or none", () => {
    // Owner, review round 15: "'Dis': no cut words anywhere, demo or app."
    // The app's whole word (course details' spelling), beside the code or
    // on the line under it, which the block's width chooses
    // (marketing.css); never a short form.
    const { container } = show(<Week state={START} />);
    const kinds = [...container.querySelectorAll("[data-kind]")];
    expect(kinds.length).toBeGreaterThan(0);
    for (const kind of kinds)
      expect(kind.textContent).toBe(meetingKindWords("discussion").long);
    expect(container.querySelector(".mk-kind-short")).toBeNull();
    expect(container.textContent).not.toMatch(/\bDis\b/);
  });

  it("is drawn from the kit the scheduler is, with its corners by role", () => {
    show(
      <Screen
        stage={2}
        state={START}
        changed={false}
        pieces={null}
        onGo={() => {}}
        onReset={() => {}}
        onIntent={() => {}}
      />,
    );
    const screenEl = document.querySelector(".mk-screen");
    // The steps: pills, one gliding fill, the current one as selected is
    // (the hover's fill, medium), the others regular.
    const steps = screen.getByRole("navigation", { name: "Steps" });
    expect(steps.querySelectorAll("[data-glide-fill]")).toHaveLength(1);
    const buttons = within(steps).getAllByRole("button");
    expect(buttons).toHaveLength(5);
    for (const b of buttons) {
      expect(b).toHaveAttribute("data-slot", "button");
      expect(has(b, RADIUS.control)).toBe(true);
    }
    const current = within(steps).getByRole("button", { name: "Reviews" });
    expect(current).toHaveAttribute("aria-pressed", "true");
    expect(has(current, "bg-hover-weak font-medium")).toBe(true);
    const other = within(steps).getByRole("button", { name: "Chat" });
    expect(has(other, "font-normal")).toBe(true);
    expect(has(other, "bg-hover-weak")).toBe(false);

    // The frame is a container; the term is the switcher's trigger; the
    // plans are tabs.
    expect(has(document.querySelector(".mk-app"), RADIUS.container)).toBe(true);
    expect(has(document.querySelector(".mk-bar-term"), TERM_TRIGGER)).toBe(
      true,
    );
    const tabs = document.querySelectorAll("[data-plan-tab]");
    expect(tabs).toHaveLength(2);
    for (const t of tabs) expect(has(t, RADIUS.control)).toBe(true);

    // As the app's bar is now (review round 14): the open tab has no ⋯ of
    // its own, the bar has one after the tabs, and no credits; the count
    // is the bar's problems chip, amber for warnings.
    const open = document.querySelector('[data-plan-tab="open"]');
    expect(open?.querySelector("svg")).toBeNull();
    expect(document.querySelectorAll("[data-plan-more]")).toHaveLength(1);
    // The tabs and the chip are the app's own faces, imported, so they
    // can't drift (the owner, review round 14): no copied classes.
    expect(SCREEN_SOURCE).toMatch(
      /from "~\/features\/schedule\/plan-tab-face"/,
    );
    expect(SCREEN_SOURCE).toMatch(
      /from "~\/components\/workbench\/problems-face"/,
    );
    expect(SCREEN_SOURCE).not.toMatch(/bg-raised shadow-sm|rounded-2xl/);
    const bar = document.querySelector(".mk-bar");
    expect(bar?.textContent).not.toMatch(/credits/);
    // Nothing between the term and the tabs, as in the app.
    expect(bar?.textContent).not.toContain("/");
    const count = screen.getByRole("button", {
      name: "Schedule A has 3 problems",
    });
    expect(count).toHaveAttribute("data-problems-chip");
    expect(has(count, "h-7 rounded-lg")).toBe(true);
    expect(count).toHaveTextContent(/^3$/);

    // The rail is the app's rail face, its tabs rows with no edge bar.
    const rail = document.querySelectorAll("[data-rail-tab]");
    expect(rail.length).toBeGreaterThan(0);
    for (const t of rail) {
      expect(
        has(t, railButtonClass({ selected: false, current: false })) ||
          has(t, railButtonClass({ selected: true, current: true })),
      ).toBe(true);
      expect(t.className).not.toMatch(/before:/);
    }
    const blocks = document.querySelectorAll(".mk-block");
    expect(blocks.length).toBeGreaterThan(0);
    for (const b of blocks) expect(has(b, RADIUS.block)).toBe(true);

    // The tight walk is the calendar's badge on the class it goes to,
    // never a pill across both classes.
    expect(document.querySelector(".mk-pill")).toBeNull();
    const badges = [...document.querySelectorAll('[data-walk="badge"]')];
    expect(badges).toHaveLength(3);
    for (const b of badges) {
      expect(b.closest(".mk-block")?.getAttribute("data-course")).toBe(
        "CMSC351",
      );
      expect(has(b, RADIUS.control)).toBe(true);
    }
    // Drawn from the calendar's own face (./walk-face), so it can't drift:
    // the demo imports it rather than copying its classes.
    expect(WEEK_SOURCE).toMatch(
      /import \{[^}]*\bWalkBadgeFace\b[^}]*\} from "~\/features\/calendar\/walk-face"/,
    );
    expect(WEEK_SOURCE).not.toMatch(/border-warn\/50|bg-warn|text-warn/);
    // its box and tight tone, and the tight icon the app draws.
    for (const b of badges) {
      expect(has(b, WALK_BADGE_CLASS)).toBe(true);
      expect(has(b, BADGE_TONE.tight)).toBe(true);
      expect(b.querySelector("svg")?.getAttribute("class")).toContain(
        "lucide-timer",
      );
    }

    // Nothing in it is square by hand.
    expect(screenEl?.querySelector(".rounded-none")).toBeNull();
  });
});

describe("the story", () => {
  it("renders the words for search engines, and the steps move the screen", async () => {
    const user = userEvent.setup();
    Element.prototype.scrollIntoView = vi.fn();
    show(<Story />);
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Free planning tools for UMD students",
      }),
    ).toBeInTheDocument();
    // Each step is headed by its product's name, in color order.
    const names = ["Schedule", "Reviews", "Chat", "Plan", "Todo"];
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(5);
    for (const name of names)
      expect(
        screen.getByRole("heading", { level: 2, name }),
      ).toBeInTheDocument();
    // The first move of the mouse brings the tooltips' code, and each
    // control is made anew inside its tooltip (components/lazy-tooltip.tsx),
    // so the controls are found after it.
    await user.hover(document.body);
    await waitFor(() =>
      expect(
        document.querySelector("[data-slot=tooltip-trigger]"),
      ).not.toBeNull(),
    );
    const steps = screen.getByRole("navigation", { name: "Steps" });
    const reviews = within(steps).getByRole("button", { name: "Reviews" });
    expect(reviews).toHaveAttribute("aria-pressed", "false");
    await user.click(reviews);
    expect(reviews).toHaveAttribute("aria-pressed", "true");
    expect(
      document.querySelector("[data-stage]")?.getAttribute("data-stage"),
    ).toBe("2");
    // The top bar's problems chip goes to Schedule's step.
    await user.click(
      screen.getByRole("button", { name: "Schedule A has 3 problems" }),
    );
    expect(
      within(steps).getByRole("button", { name: "Schedule" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("gives one step at most its color: the one the page's fill is on", async () => {
    const user = userEvent.setup();
    Element.prototype.scrollIntoView = vi.fn();
    show(<Story />);
    const current = () =>
      [...document.querySelectorAll(".mk-step[data-current]")].map((s) => s.id);
    const fill = () =>
      document.querySelector<HTMLElement>(".mk-story")?.dataset.product;
    // The hero is on the plain page: every step waits in ink.
    expect(fill()).toBeUndefined();
    expect(current()).toEqual([]);
    const steps = screen.getByRole("navigation", { name: "Steps" });
    // Down through them all, and back up.
    for (const name of ["Reviews", "Todo", "Chat", "Schedule"]) {
      await user.click(within(steps).getByRole("button", { name }));
      expect(fill()).toBe(name.toLowerCase());
      expect(current()).toEqual([name.toLowerCase()]);
    }
    // What takes the color: the heading, its mark, each check, the link.
    for (const step of document.querySelectorAll(".mk-step")) {
      expect(step.querySelector("h2")).toHaveClass("mk-ink");
      expect(step.querySelector("h2 svg")).toHaveClass("mk-ink-mark");
      for (const check of step.querySelectorAll("li svg"))
        expect(check).toHaveClass("mk-ink");
      for (const link of within(step as HTMLElement).getAllByRole("link"))
        expect(link).toHaveClass("mk-ink");
    }
  });

  it("never asks someone signed in to sign in", () => {
    useAccount.setState({ status: "signed-in" });
    show(<HeroWords />);
    expect(screen.queryByRole("link", { name: /Sign in/ })).toBeNull();
    expect(screen.getByText(/You're signed in/)).toBeInTheDocument();
  });

  it("keeps the sign-in link's place unseen until the account answers", () => {
    useAccount.setState({ status: "loading" });
    show(<HeroWords />);
    expect(screen.getByRole("link", { name: "Sign in with UMD" })).toHaveClass(
      "invisible",
    );
  });
});
