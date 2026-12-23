import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { KEY_HOLD_MS } from "~/core/keys";
import { isApple } from "~/lib/shortcuts";
import { TooltipProvider, WithTooltip } from "~/ui/tooltip";
import { KeysLayer } from "./keys-layer";

const MOD = isApple ? "Meta" : "Control";
const badges = () => document.querySelector("[data-testid=key-badges]");

function Page() {
  return (
    <TooltipProvider>
      <WithTooltip label="Undo" shortcut="Ctrl+Z">
        <button type="button">Undo</button>
      </WithTooltip>
      <WithTooltip label="Rename">
        <button type="button">Rename</button>
      </WithTooltip>
      <input aria-label="Name" />
      <KeysLayer />
    </TooltipProvider>
  );
}

/** happy-dom lays nothing out: give the control a box. */
function layOut() {
  vi.spyOn(
    screen.getByRole("button", { name: "Undo" }),
    "getBoundingClientRect",
  ).mockReturnValue(new DOMRect(100, 100, 60, 32));
}

const hold = (target: Element = document.body) =>
  fireEvent.keyDown(target, { key: MOD, ctrlKey: !isApple, metaKey: isApple });
const release = () => fireEvent.keyUp(window, { key: MOD });
/** Past the hold, with room for the badges' code to load on a busy machine. */
const SHOWN = { timeout: 3000 };
const wait = (ms: number) =>
  act(() => new Promise((resolve) => setTimeout(resolve, ms)));

// The badges and the list load on first use; load them up front, so a busy
// machine's first import doesn't count against a wait.
beforeAll(async () => {
  await Promise.all([import("./key-badges"), import("./shortcuts-dialog")]);
});

afterEach(() => {
  vi.restoreAllMocks();
  release();
});

describe("KeysLayer", () => {
  it("shows each shortcut's key after the modifier is held, and hides it on release", async () => {
    render(<Page />);
    layOut();
    hold();
    await wait(KEY_HOLD_MS / 2);
    expect(badges()).toBeNull();
    await waitFor(() => expect(badges()).toHaveTextContent("Ctrl+Z"), SHOWN);
    // One badge: the control without a shortcut has none.
    expect(badges()?.children).toHaveLength(1);
    expect(badges()).toHaveAttribute("aria-hidden", "true");
    release();
    expect(badges()).toBeNull();
  });

  it("takes them away at once when another key is pressed", async () => {
    render(<Page />);
    layOut();
    hold();
    await waitFor(() => expect(badges()).not.toBeNull(), SHOWN);
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(badges()).toBeNull();
  });

  it("never shows them while typing in a field", async () => {
    render(<Page />);
    layOut();
    hold(screen.getByRole("textbox", { name: "Name" }));
    await wait(KEY_HOLD_MS + 100);
    expect(badges()).toBeNull();
  });

  it("opens every shortcut on ?, and Esc closes it", async () => {
    render(<Page />);
    fireEvent.keyDown(document.body, { key: "?", shiftKey: true });
    const list = await screen.findByRole(
      "dialog",
      { name: "Keyboard shortcuts" },
      SHOWN,
    );
    // On its one control, where the focus ring shows.
    await waitFor(() =>
      expect(within(list).getByRole("button", { name: "Done" })).toHaveFocus(),
    );
    expect(screen.getByRole("heading", { name: "Todo" })).toBeInTheDocument();
    expect(screen.getByText("Back a week")).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("leaves ? to a text field", async () => {
    render(<Page />);
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Name" }), {
      key: "?",
      shiftKey: true,
    });
    await wait(50);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

it("closes the list when the page changes under it", async () => {
  const history = createMemoryHistory({ initialEntries: ["/todo", "/chat"] });
  const root = createRootRoute({ component: Page });
  const router = createRouter({ routeTree: root, history });
  render(<RouterProvider router={router as never} />);
  await screen.findByRole("button", { name: "Rename" });
  fireEvent.keyDown(document.body, { key: "?", shiftKey: true });
  await screen.findByRole("dialog", { name: "Keyboard shortcuts" });
  // The page writing its own state into its address isn't a change of page.
  act(() => history.replace("/chat?term=202701"));
  expect(
    screen.getByRole("dialog", { name: "Keyboard shortcuts" }),
  ).toBeInTheDocument();
  act(() => history.back());
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});
