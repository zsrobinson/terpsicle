import { act, render, screen } from "@testing-library/react";
import { type ComponentType, lazy, useEffect } from "react";
import { expect, it, vi } from "vitest";
import { Workbench } from "./layout";

it("keeps a phone's canvas as it is when the drawer's code arrives", async () => {
  let arrive = (_: { default: ComponentType }) => {};
  const Drawer = lazy(
    () =>
      new Promise<{ default: ComponentType }>((resolve) => {
        arrive = resolve;
      }),
  );
  const mounted = vi.fn();
  function Canvas() {
    useEffect(() => {
      mounted();
    }, []);
    return <button type="button">Tue</button>;
  }
  render(
    <Workbench
      mobile
      bar={null}
      rail={null}
      sidebar={null}
      drawer={<Drawer />}
      canvas={<Canvas />}
      canvasId="canvas"
    />,
  );
  const day = screen.getByRole("button", { name: "Tue" });
  act(() => day.focus());

  await act(async () => arrive({ default: () => <p>The drawer</p> }));
  expect(screen.getByText("The drawer")).toBeInTheDocument();
  // The same element, so its scroll, focus and state are too.
  expect(screen.getByRole("button", { name: "Tue" })).toBe(day);
  expect(day).toHaveFocus();
  expect(mounted).toHaveBeenCalledTimes(1);
});
