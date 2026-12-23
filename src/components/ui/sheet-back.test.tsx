import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewsPopup } from "~/features/reviews/popup";
import { ActionMenu, ActionMenuItem, ActionMenuSub } from "./action-menu";
import { Sheet, SheetTitle } from "./sheet";
import { pressBack, renderInRouter } from "./test-utils";

// A phone's Back over a sheet, both ways it comes: through the page's history
// (an iPhone, and a browser without CloseWatcher), and on Android straight to
// the sheet, which leaves the history alone.

vi.hoisted(() => {
  // Before Base UI looks: only Android's sheets listen for a CloseWatcher.
  Object.defineProperty(navigator, "userAgent", {
    value: "Mozilla/5.0 (Linux; Android 16) Chrome/140 Mobile",
    configurable: true,
  });
});

/** The browser's CloseWatcher: Back closes the newest one, once. */
const watchers: FakeCloseWatcher[] = [];
class FakeCloseWatcher extends EventTarget {
  constructor() {
    super();
    watchers.push(this);
  }
  destroy() {
    const at = watchers.indexOf(this);
    if (at >= 0) watchers.splice(at, 1);
  }
}

beforeEach(() => {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches: true,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
});

afterEach(() => {
  watchers.length = 0;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Way = "history" | "CloseWatcher";

/** Presses Back; true when the page would have gone with it. */
async function back(
  way: Way,
  router: ReturnType<typeof renderInRouter>["router"],
): Promise<boolean> {
  let left = false;
  await act(async () => {
    const watcher = way === "CloseWatcher" ? watchers.pop() : undefined;
    if (watcher) watcher.dispatchEvent(new Event("close"));
    else left = (await pressBack(router.history)) === "leaves";
  });
  return left;
}

function Plain({ guard = () => true }: { guard?: () => boolean }) {
  const [open, setOpen] = useState(true);
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (next || guard()) setOpen(next);
      }}
    >
      <SheetTitle>Add a reaction</SheetTitle>
    </Sheet>
  );
}

describe.each<Way>(["history", "CloseWatcher"])("Back, by %s", (way) => {
  beforeEach(() => {
    vi.stubGlobal(
      "CloseWatcher",
      way === "CloseWatcher" ? FakeCloseWatcher : undefined,
    );
  });

  it("closes a sheet and leaves the page where it was", async () => {
    const { router } = renderInRouter(<Plain />);
    await screen.findByRole("dialog", { name: "Add a reaction" });
    expect(router.history._getBlockers()).toHaveLength(1);
    expect(await back(way, router)).toBe(false);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // With nothing open it's the page's own again.
    expect(await back(way, router)).toBe(true);
  });

  it("leaves a sheet open that won't close over unsaved work", async () => {
    const guard = vi.fn(() => false);
    const { router } = renderInRouter(<Plain guard={guard} />);
    await screen.findByRole("dialog", { name: "Add a reaction" });
    expect(await back(way, router)).toBe(false);
    expect(guard).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog")).toBeVisible();
    // It asks again, and still doesn't leave the page.
    expect(await back(way, router)).toBe(false);
    expect(guard).toHaveBeenCalledTimes(2);
  });

  it("steps out of a menu's submenu, then closes the menu", async () => {
    const user = userEvent.setup();
    const { router } = renderInRouter(
      <ActionMenu
        title="CMSC216"
        tooltip="Move CMSC216"
        trigger={<button type="button">Options</button>}
      >
        <ActionMenuItem>About CMSC216</ActionMenuItem>
        <ActionMenuSub label="Move to…">
          <ActionMenuItem>Fall 2026</ActionMenuItem>
        </ActionMenuSub>
      </ActionMenu>,
    );
    await user.click(await screen.findByRole("button", { name: "Options" }));
    await screen.findByRole("dialog", { name: "CMSC216" });
    expect(router.history._getBlockers()).toHaveLength(1);
    await user.click(screen.getByRole("menuitem", { name: "Move to…" }));
    expect(screen.getByRole("menuitem", { name: "Fall 2026" })).toBeVisible();
    expect(await back(way, router)).toBe(false);
    expect(
      screen.getByRole("menuitem", { name: "About CMSC216" }),
    ).toBeVisible();
    expect(await back(way, router)).toBe(false);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await back(way, router)).toBe(true);
  });

  it("closes a review's popup once", async () => {
    const onClose = vi.fn();
    const { router } = renderInRouter(
      <ReviewsPopup title="Write a review" about="CMSC216" onClose={onClose}>
        <p>Stars</p>
      </ReviewsPopup>,
    );
    await screen.findByRole("dialog", { name: "Write a review" });
    expect(router.history._getBlockers()).toHaveLength(1);
    expect(await back(way, router)).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
