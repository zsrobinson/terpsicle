import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PROMPTS } from "~/core/mcp/samples";
import { renderInRouter } from "~/ui/test-utils";
import { AGENT_APPS, AgentsPage, MCP_URL } from "./agents-page";

// The page that makes the MCP server findable: the address one Copy away,
// where it goes in each app, and what it can and can't do.

describe("AgentsPage", () => {
  it("has the address one Copy away, and each app's own help page", async () => {
    // user-event puts its own clipboard in place, to read back.
    const user = userEvent.setup();
    renderInRouter(<AgentsPage />);
    expect(
      await screen.findByRole("heading", {
        name: "Use Terpsicle with AI agents",
      }),
    ).toBeInTheDocument();
    expect(AGENT_APPS.map((a) => a.name)).toEqual([
      "Claude",
      "ChatGPT",
      "Gemini",
    ]);
    for (const app of AGENT_APPS) {
      expect(screen.getByRole("heading", { name: app.name })).toBeVisible();
      const help = screen.getByRole("link", {
        name: new RegExp(`^${app.helpOf}'s help page`),
      });
      expect(help).toHaveAttribute("href", app.help);
      expect(help).toHaveAttribute("target", "_blank");
    }
    // The kit's field, read-only, so the whole address selects at once.
    const field = screen.getByRole("textbox", { name: "Server address" });
    expect(field).toHaveValue(MCP_URL);
    expect(field).toHaveAttribute("readonly");
    // Named by the words it shows, so its name and its words never disagree.
    const copy = screen.getByRole("button", { name: "Copy" });
    await user.click(copy);
    expect(await navigator.clipboard.readText()).toBe(MCP_URL);
    expect(copy).toHaveAccessibleName("Copied");
    // And said once it has, where a screen reader hears it.
    expect(
      screen.getByText("Server address copied", { selector: "[role=status]" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/personal Google account/)).toBeVisible();
    expect(screen.queryByText(/Codex|Claude Code|VS Code|Grok/)).toBeNull();
    expect(
      screen.getByText(/can't\s+see or change your schedules and plans/),
    ).toBeVisible();
  });

  it("signs in at the same address, and says what it never sees", async () => {
    renderInRouter(<AgentsPage />);
    expect(
      await screen.findByText(/The same address can read and change/),
    ).toBeVisible();
    expect(screen.queryByText(/mcp\/account/)).toBeNull();
    expect(screen.getByText(/never sees your grades/)).toBeVisible();
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute(
      "href",
      "/settings/connected-apps",
    );
  });

  it("names each thing it can do, asks for it, and shows a sample answer", async () => {
    renderInRouter(<AgentsPage />);
    await screen.findByRole("heading", { name: "Try asking" });
    for (const name of [
      "Find courses",
      "Compare instructors",
      "Build schedules",
      "Read sections",
      "Plan ahead",
      "Use your own Terpsicle",
    ])
      expect(screen.getByRole("heading", { name, level: 3 })).toBeVisible();
    // Said to be samples once, not on each.
    expect(screen.getAllByText(/made-up people and numbers/)).toHaveLength(1);
    const found = screen.getByRole("list", { name: "Courses that fit" });
    expect(within(found).getAllByRole("listitem")).toHaveLength(3);
    expect(
      screen.getByRole("link", { name: "Open in Schedule" }),
    ).toHaveAttribute("href", "/schedule/search?gened=DSHU");
    expect(
      screen.getByRole("img", { name: /^When CMSC452 ran, Fall 2018 to/ }),
    ).toBeVisible();
  });

  it("copies each question as it's written", async () => {
    const user = userEvent.setup();
    renderInRouter(<AgentsPage />);
    const copies = await screen.findAllByRole("button", {
      name: "Copy this question",
    });
    const questions = Object.values(PROMPTS);
    expect(copies).toHaveLength(questions.length);
    for (const [i, question] of questions.entries()) {
      expect(screen.getByText(question)).toBeVisible();
      await user.click(copies[i] as HTMLElement);
      expect(await navigator.clipboard.readText()).toBe(question);
    }
  });
});

describe("a sample answer below the fold", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** Every answer `top` px down the window, and a way to reach them. */
  function placed(top: number, reduced = false) {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, top, 100, 100),
    );
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: reduced && query.includes("reduced-motion"),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const seen: ((entries: object[]) => void)[] = [];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(see: (entries: object[]) => void) {
          seen.push(see);
        }
        observe() {}
        disconnect() {}
      },
    );
    return () =>
      act(() => {
        for (const see of seen) see([{ isIntersecting: true }]);
      });
  }
  const answers = async () => {
    await screen.findByRole("heading", { name: "Try asking" });
    return [...document.querySelectorAll("[data-sample-answer]")];
  };

  it("waits to be reached, then settles in", async () => {
    const reach = placed(5000);
    renderInRouter(<AgentsPage />);
    for (const a of await answers()) expect(a).toHaveClass("opacity-0");
    reach();
    for (const a of await answers()) expect(a).not.toHaveClass("opacity-0");
  });

  it("is simply there when it's on screen, and under Reduce Motion", async () => {
    placed(100);
    const page = renderInRouter(<AgentsPage />);
    for (const a of await answers()) expect(a).not.toHaveClass("opacity-0");
    page.unmount();
    placed(5000, true);
    renderInRouter(<AgentsPage />);
    for (const a of await answers()) expect(a).not.toHaveClass("opacity-0");
  });
});
