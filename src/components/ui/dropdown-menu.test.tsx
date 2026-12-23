import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import { TooltipProvider, WithTooltip } from "./tooltip";

function PlanMenu({
  onRename = () => undefined,
  onKeep = () => undefined,
}: {
  onRename?: () => void;
  onKeep?: () => void;
}) {
  return (
    <TooltipProvider delayDuration={0}>
      <DropdownMenu>
        <WithTooltip label="Schedule options">
          <DropdownMenuTrigger render={<Button variant="outline" />}>
            Schedule A
          </DropdownMenuTrigger>
        </WithTooltip>
        <DropdownMenuContent>
          <DropdownMenuLabel>Spring 2027</DropdownMenuLabel>
          <DropdownMenuItem onClick={onRename}>Rename</DropdownMenuItem>
          <DropdownMenuItem closeOnClick={false} onClick={onKeep}>
            Sign in again
          </DropdownMenuItem>
          <DropdownMenuItem render={<a href="/settings" />}>
            Settings
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </TooltipProvider>
  );
}

const trigger = () => screen.getByRole("button", { name: "Schedule A" });

describe("DropdownMenu", () => {
  it("opens from its trigger, whose tooltip it leaves alone, and marks it open", async () => {
    render(<PlanMenu />);
    const user = userEvent.setup();
    expect(trigger()).toHaveAttribute("aria-expanded", "false");
    // Hovering first opens the trigger's tooltip; the press still opens
    // the menu on the same button.
    await user.hover(trigger());
    await screen.findByRole("tooltip");
    await user.click(trigger());
    expect(await screen.findByRole("menu")).toBeInTheDocument();
    expect(trigger()).toHaveAttribute("aria-expanded", "true");
  });

  it("runs onClick and closes, handing focus back to the trigger", async () => {
    const onRename = vi.fn();
    render(<PlanMenu onRename={onRename} />);
    const user = userEvent.setup();
    await user.click(trigger());
    await user.click(await screen.findByRole("menuitem", { name: "Rename" }));
    expect(onRename).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(trigger()).toHaveFocus();
    expect(trigger()).toHaveAttribute("aria-expanded", "false");
  });

  it("stays open after a pick with closeOnClick off", async () => {
    const onKeep = vi.fn();
    render(<PlanMenu onKeep={onKeep} />);
    const user = userEvent.setup();
    await user.click(trigger());
    await user.click(
      await screen.findByRole("menuitem", { name: "Sign in again" }),
    );
    expect(onKeep).toHaveBeenCalledOnce();
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("moves with the arrows and picks with Enter; Escape closes it", async () => {
    const onKeep = vi.fn();
    render(<PlanMenu onKeep={onKeep} />);
    const user = userEvent.setup();
    trigger().focus();
    await user.keyboard("{Enter}");
    const rename = await screen.findByRole("menuitem", { name: "Rename" });
    await waitFor(() => expect(rename).toHaveFocus());
    await user.keyboard("{ArrowDown}");
    const keep = screen.getByRole("menuitem", { name: "Sign in again" });
    await waitFor(() => expect(keep).toHaveFocus());
    await user.keyboard("{Enter}");
    expect(onKeep).toHaveBeenCalledOnce();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(trigger()).toHaveFocus();
  });

  it("ticks on an iPhone's tap: one overlay per item, none on a destructive one", async () => {
    const values = {
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 26_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.5 Mobile/15E148 Safari/604.1",
      maxTouchPoints: 5,
      vibrate: undefined,
    };
    for (const [key, value] of Object.entries(values))
      Object.defineProperty(navigator, key, { value, configurable: true });
    try {
      const onRename = vi.fn();
      render(
        <DropdownMenu defaultOpen>
          <DropdownMenuTrigger>Schedule A</DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onClick={onRename}>Rename</DropdownMenuItem>
            <DropdownMenuItem render={<a href="/settings" />}>
              Settings
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive">Delete</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>,
      );
      const tap = (name: string) =>
        screen
          .getByRole("menuitem", { name })
          .querySelectorAll(":scope > input[data-haptic-tap]");
      await screen.findByRole("menu");
      expect(tap("Rename")).toHaveLength(1);
      expect(tap("Settings")).toHaveLength(1);
      expect(tap("Delete")).toHaveLength(0);
      // The finger lands on the overlay; the item gets the click.
      const [overlay] = tap("Rename");
      await userEvent.setup().click(overlay as HTMLElement);
      expect(onRename).toHaveBeenCalledOnce();
    } finally {
      for (const key of Object.keys(values))
        Reflect.deleteProperty(navigator, key);
    }
  });

  it("renders an item as the link its render prop gives", async () => {
    render(<PlanMenu />);
    const user = userEvent.setup();
    await user.click(trigger());
    const settings = await screen.findByRole("menuitem", { name: "Settings" });
    expect(settings.tagName).toBe("A");
    expect(settings).toHaveAttribute("href", "/settings");
  });
});
