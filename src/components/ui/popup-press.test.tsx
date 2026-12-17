import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { isDismissingPress, useDismissOnly } from "./popup-press";

// docs/RULES.md, P5: a press outside an open kit popup only closes it.

function Page({ open, onPage }: { open: boolean; onPage: () => void }) {
  const popup = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useDismissOnly(popup, () => toggle.current);
  return (
    <>
      <button type="button" onClick={onPage}>
        Under
      </button>
      <button type="button" ref={toggle}>
        Toggle
      </button>
      <div ref={popup} data-open={open ? "" : undefined}>
        <button type="button">Inside</button>
      </div>
      <div data-floating="">
        <button type="button">Another layer</button>
      </div>
    </>
  );
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("isDismissingPress", () => {
  it("is a press outside an open popup, its toggle and every floating layer", () => {
    render(<Page open onPage={() => {}} />);
    const button = (name: string) => screen.getByRole("button", { name });
    expect(isDismissingPress(button("Under"))).toBe(true);
    expect(isDismissingPress(button("Inside"))).toBe(false);
    expect(isDismissingPress(button("Toggle"))).toBe(false);
    expect(isDismissingPress(button("Another layer"))).toBe(false);
  });

  it("is nothing while the popup is closed or closing", () => {
    render(<Page open={false} onPage={() => {}} />);
    expect(
      isDismissingPress(screen.getByRole("button", { name: "Under" })),
    ).toBe(false);
  });
});

describe("useDismissOnly", () => {
  it("stops the dismissing press before the page sees it", async () => {
    let pressed = 0;
    const { rerender } = render(<Page open onPage={() => pressed++} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Under" }));
    expect(pressed).toBe(0);
    rerender(<Page open={false} onPage={() => pressed++} />);
    await user.click(screen.getByRole("button", { name: "Under" }));
    expect(pressed).toBe(1);
  });
});
