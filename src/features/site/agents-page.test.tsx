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
    // The sample schedule's link is said in words anyone can see.
    expect(screen.getByText("A link that opens it in Schedule")).toBeVisible();
    const found = screen.getByRole("list", { name: "Courses that fit" });
    expect(within(found).getAllByRole("listitem")).toHaveLength(4);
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
  });

  /** An observer that says what it's told, when it's told. */
  function observed({ reduced = false } = {}) {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: reduced && query.includes("reduced-motion"),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const watching = new Set<(entries: object[]) => void>();
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        see: (entries: object[]) => void;
        constructor(see: (entries: object[]) => void) {
          this.see = see;
        }
        observe(el: Element) {
          // The answers' alone: the page's title has one of its own.
          if (el.matches("[data-sample-answer]")) watching.add(this.see);
        }
        disconnect() {
          watching.delete(this.see);
        }
      },
    );
    return (...reached: boolean[]) =>
      act(() => {
        for (const see of [...watching])
          see(reached.map((isIntersecting) => ({ isIntersecting })));
      });
  }
  const answers = async () => {
    await screen.findByRole("heading", { name: "Try asking" });
    const all = [...document.querySelectorAll("[data-sample-answer]")];
    expect(all).toHaveLength(Object.keys(PROMPTS).length);
    return all;
  };

  it("waits to be reached, then settles in once", async () => {
    const see = observed();
    renderInRouter(<AgentsPage />);
    for (const a of await answers()) expect(a).not.toHaveClass("opacity-0");
    see(false);
    for (const a of await answers()) {
      expect(a).toHaveClass("opacity-0");
      // Tab gets to a link in it before the scroll does: drawn at once.
      expect(a).toHaveClass("focus-within:opacity-100");
    }
    see(true);
    for (const a of await answers()) expect(a).not.toHaveClass("opacity-0");
    // Scrolled away again: nothing's watching, so nothing replays.
    see(false);
    for (const a of await answers()) expect(a).not.toHaveClass("opacity-0");
  });

  it("is reached when one fast scroll passes both", async () => {
    const see = observed();
    renderInRouter(<AgentsPage />);
    await answers();
    see(false, true);
    for (const a of await answers()) expect(a).not.toHaveClass("opacity-0");
  });

  // What Back does: the page is drawn at its top, then the router puts the
  // scroll back, and only then does the observer speak (e2e/agents.spec.ts).
  it("is never hidden when it's on screen by the observer's first word", async () => {
    const see = observed();
    renderInRouter(<AgentsPage />);
    const hidden: string[] = [];
    const watch = new MutationObserver((changes) => {
      for (const { target } of changes)
        if (target instanceof Element && target.matches(".opacity-0"))
          hidden.push(target.className);
    });
    for (const a of await answers()) watch.observe(a, { attributes: true });
    see(true);
    await answers();
    watch.disconnect();
    expect(hidden).toEqual([]);
    for (const a of await answers()) expect(a).not.toHaveClass("opacity-0");
  });

  it("is simply there under Reduce Motion", async () => {
    const see = observed({ reduced: true });
    renderInRouter(<AgentsPage />);
    await answers();
    see(false);
    for (const a of await answers()) expect(a).not.toHaveClass("opacity-0");
  });
});
