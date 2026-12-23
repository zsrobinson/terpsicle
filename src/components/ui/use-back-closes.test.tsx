import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  type RouterHistory,
  RouterProvider,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { writesAtOnce } from "~/lib/writes-at-once";
import { useBackCloses } from "./use-back-closes";

function Layer({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  useBackCloses(open, () => setOpen(false));
  return (
    <button type="button" onClick={() => setOpen(true)}>
      {`${name} ${open ? "open" : "closed"}`}
    </button>
  );
}

async function show() {
  const history = createMemoryHistory();
  writesAtOnce(history);
  const root = createRootRoute({
    component: () => (
      <>
        <Layer name="under" />
        <Layer name="top" />
      </>
    ),
  });
  const router = createRouter({ routeTree: root, history });
  render(<RouterProvider router={router} />);
  fireEvent.click(await screen.findByText("under closed"));
  fireEvent.click(screen.getByText("top closed"));
  return history;
}

/** A Back, as the browser's history takes it: asks each blocker, oldest first. */
async function back(history: RouterHistory): Promise<"stays" | "leaves"> {
  const at = history.location;
  for (const { blockerFn } of history._getBlockers())
    if (
      await blockerFn({ currentLocation: at, nextLocation: at, action: "BACK" })
    )
      return "stays";
  return "leaves";
}

describe("useBackCloses", () => {
  it("closes one thing for each Back, the topmost first, whichever the router asks first", async () => {
    const history = await show();
    const press = () => act(() => back(history));
    expect(await press()).toBe("stays");
    expect(screen.getByText("top closed")).toBeInTheDocument();
    expect(screen.getByText("under open")).toBeInTheDocument();
    expect(await press()).toBe("stays");
    expect(screen.getByText("under closed")).toBeInTheDocument();
    expect(await press()).toBe("leaves");
  });

  it("leaves a move the page makes itself in the address at once", async () => {
    const history = await show();
    act(() => {
      history.push("/?term=202701");
      expect(history.location.search).toBe("?term=202701");
      history.replace("/?term=202708");
      expect(history.location.search).toBe("?term=202708");
    });
  });
});
