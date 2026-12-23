import {
  createBrowserHistory,
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { writesAtOnce } from "~/lib/writes-at-once";
import { pressBack } from "./test-utils";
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

describe("useBackCloses", () => {
  it("closes one thing for each Back, the topmost first, whichever the router asks first", async () => {
    const history = await show();
    const press = () => act(() => pressBack(history));
    expect(await press()).toBe("stays");
    expect(screen.getByText("top closed")).toBeInTheDocument();
    expect(screen.getByText("under open")).toBeInTheDocument();
    expect(await press()).toBe("stays");
    expect(screen.getByText("under closed")).toBeInTheDocument();
    expect(await press()).toBe("leaves");
  });

  it("writes what closing changes over its own page, not the one before", async () => {
    const history = createBrowserHistory();
    writesAtOnce(history);
    // Two entries: moves in the same moment are written as one.
    history.push("/list");
    history.flush();
    history.push("/form?write=1");
    history.flush();
    function Form() {
      const [open, setOpen] = useState(true);
      useBackCloses(open, () => {
        setOpen(false);
        history.replace("/form");
      });
      return <p>{open ? "open" : "closed"}</p>;
    }
    const router = createRouter({
      routeTree: createRootRoute({ component: Form }),
      history,
    });
    render(<RouterProvider router={router} />);
    await screen.findByText("open");
    act(() => window.history.back());
    await screen.findByText("closed");
    await vi.waitFor(() => expect(window.location.search).toBe(""));
    expect(window.location.pathname).toBe("/form");
    act(() => window.history.back());
    await vi.waitFor(() => expect(window.location.pathname).toBe("/list"));
    history.destroy();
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
