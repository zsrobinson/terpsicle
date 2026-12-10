import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GLIDE_GROUP, GlideFill } from "./glide";

function Group() {
  return (
    <nav aria-label="Views" className={GLIDE_GROUP}>
      <GlideFill />
      <button type="button">One</button>
      <button type="button">Two</button>
      <span>Not an item</span>
    </nav>
  );
}

const fill = (container: HTMLElement) =>
  container.querySelector<HTMLElement>("[data-glide-fill]");

describe("GlideFill", () => {
  it("marks its parent as the group and starts hidden", () => {
    const { container } = render(<Group />);
    expect(screen.getByRole("navigation")).toHaveAttribute("data-glide");
    expect(fill(container)).toHaveAttribute("data-shown", "false");
    expect(fill(container)).toHaveAttribute("aria-hidden", "true");
  });

  it("follows the pointer from item to item, waits over what isn't one, and hides where it leaves", () => {
    const { container } = render(<Group />);
    fireEvent.pointerMove(screen.getByRole("button", { name: "One" }), {
      pointerType: "mouse",
    });
    expect(fill(container)).toHaveAttribute("data-shown", "true");
    // Over words that aren't an item: it stays on One.
    fireEvent.pointerMove(screen.getByText("Not an item"), {
      pointerType: "mouse",
    });
    expect(fill(container)).toHaveAttribute("data-shown", "true");
    fireEvent.pointerMove(screen.getByRole("button", { name: "Two" }), {
      pointerType: "mouse",
    });
    fireEvent.pointerLeave(screen.getByRole("navigation"), {
      pointerType: "mouse",
    });
    expect(fill(container)).toHaveAttribute("data-shown", "false");
  });

  it("never draws for a finger", () => {
    const { container } = render(<Group />);
    fireEvent.pointerMove(screen.getByRole("button", { name: "One" }), {
      pointerType: "touch",
    });
    expect(fill(container)).toHaveAttribute("data-shown", "false");
  });

  it("lets go of the group when it unmounts", () => {
    const { rerender } = render(<Group />);
    const nav = screen.getByRole("navigation");
    rerender(<nav aria-label="Views" />);
    expect(nav).not.toHaveAttribute("data-glide");
  });

  describe("an item that grows under it", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("grows with the item, and ignores the observer's first report", () => {
      const observer = { report: () => {} };
      vi.stubGlobal(
        "ResizeObserver",
        class {
          constructor(callback: () => void) {
            observer.report = callback;
          }
          observe() {}
          unobserve() {}
          disconnect() {}
        },
      );
      const { container } = render(<Group />);
      const one = screen.getByRole("button", { name: "One" });
      let width = 40;
      one.getBoundingClientRect = () =>
        ({ left: 0, top: 0, width, height: 32 }) as DOMRect;
      fireEvent.pointerMove(one, { pointerType: "mouse" });
      expect(fill(container)?.style.width).toBe("40px");
      // Unchanged: the report on observing does nothing.
      observer.report();
      expect(fill(container)?.style.width).toBe("40px");
      width = 96;
      observer.report();
      expect(fill(container)?.style.width).toBe("96px");
    });
  });

  it("gives the gap between two items to the nearer one, and waits on the last one over a label", () => {
    const { container } = render(
      <nav aria-label="Rows" className={GLIDE_GROUP}>
        <GlideFill />
        <button type="button">One</button>
        <button type="button">Two</button>
        <div data-glide-skip="">Later</div>
        <button type="button">Three</button>
      </nav>,
    );
    const box = (top: number, height = 28) =>
      ({
        left: 0,
        right: 200,
        top,
        bottom: top + height,
        width: 200,
        height,
      }) as DOMRect;
    // One 0–28, Two 32–60, the label 68–88, Three 96–124.
    screen.getByRole("button", { name: "One" }).getBoundingClientRect = () =>
      box(0);
    screen.getByRole("button", { name: "Two" }).getBoundingClientRect = () =>
      box(32);
    screen.getByText("Later").getBoundingClientRect = () => box(68, 20);
    screen.getByRole("button", { name: "Three" }).getBoundingClientRect = () =>
      box(96);
    const list = screen.getByRole("navigation");
    const move = (target: Element, clientY: number) =>
      fireEvent.pointerMove(target, {
        pointerType: "mouse",
        clientX: 100,
        clientY,
      });

    // In the gap, nearer One: the fill stays on One.
    move(list, 29);
    expect(fill(container)).toHaveAttribute("data-shown", "true");
    expect(fill(container)?.style.transform).toBe("translate(0px, 0px)");
    // Past the gap's middle: Two.
    move(list, 31);
    expect(fill(container)?.style.transform).toBe("translate(0px, 32px)");
    // Over the label, and in the gap beside it: it stays on Two.
    move(screen.getByText("Later"), 75);
    expect(fill(container)).toHaveAttribute("data-shown", "true");
    expect(fill(container)?.style.transform).toBe("translate(0px, 32px)");
    move(list, 92);
    expect(fill(container)?.style.transform).toBe("translate(0px, 32px)");
    // On to Three.
    move(list, 100);
    expect(fill(container)?.style.transform).toBe("translate(0px, 96px)");
    // Past the last item: nobody's.
    move(list, 130);
    expect(fill(container)).toHaveAttribute("data-shown", "false");
  });

  it("goes to the row, not the button inside it", () => {
    const { container } = render(
      <div className={GLIDE_GROUP}>
        <GlideFill />
        <div data-glide-item="" data-testid="row">
          <button type="button">Open</button>
        </div>
      </div>,
    );
    const row = screen.getByTestId("row");
    row.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 4,
        right: 200,
        bottom: 40,
        width: 200,
        height: 36,
      }) as DOMRect;
    fireEvent.pointerMove(screen.getByRole("button", { name: "Open" }), {
      pointerType: "mouse",
    });
    expect(fill(container)?.style.height).toBe("36px");
  });

  it("goes to an item the keyboard highlights without moving focus", async () => {
    const { container } = render(
      <div role="listbox" aria-label="Results" className={GLIDE_GROUP}>
        <GlideFill />
        <div role="option" tabIndex={-1} aria-selected="false" data-testid="a">
          A
        </div>
        <div role="option" tabIndex={-1} aria-selected="false" data-testid="b">
          B
        </div>
      </div>,
    );
    screen.getByTestId("b").getBoundingClientRect = () =>
      ({
        left: 0,
        top: 32,
        right: 200,
        bottom: 60,
        width: 200,
        height: 28,
      }) as DOMRect;
    screen.getByTestId("b").setAttribute("aria-selected", "true");
    await new Promise((r) => setTimeout(r, 0));
    expect(fill(container)).toHaveAttribute("data-shown", "true");
    expect(fill(container)?.style.transform).toBe("translate(0px, 32px)");
  });

  it("clears the moment the pointer leaves, even off a control whose tooltip is open", () => {
    // R-B: an open tooltip marks its trigger `data-popup-open`; that held
    // the fill on a top-bar tab until reload.
    const { container } = render(
      <nav aria-label="Tabs" className={GLIDE_GROUP}>
        <GlideFill />
        <a href="/a" data-popup-open="">
          A
        </a>
        <a href="/b">B</a>
      </nav>,
    );
    const nav = screen.getByRole("navigation");
    fireEvent.pointerMove(screen.getByRole("link", { name: "A" }), {
      pointerType: "mouse",
    });
    expect(fill(container)).toHaveAttribute("data-shown", "true");
    fireEvent.pointerLeave(nav, { pointerType: "mouse" });
    expect(fill(container)).toHaveAttribute("data-shown", "false");
  });

  it("clears over empty space beside an item, across the list", () => {
    const { container } = render(
      <nav aria-label="Footer" className={GLIDE_GROUP}>
        <GlideFill />
        <a href="/schedule">View schedule</a>
        <a href="/todo">View todos</a>
      </nav>,
    );
    const [one, two] = screen.getAllByRole("link");
    if (!one || !two) throw new Error("two links");
    // Two links down the list, each 120px wide in a 300px group.
    one.getBoundingClientRect = () =>
      ({
        left: 0,
        right: 120,
        top: 0,
        bottom: 28,
        width: 120,
        height: 28,
      }) as DOMRect;
    two.getBoundingClientRect = () =>
      ({
        left: 0,
        right: 120,
        top: 32,
        bottom: 60,
        width: 120,
        height: 28,
      }) as DOMRect;
    const nav = screen.getByRole("navigation");
    fireEvent.pointerMove(one, { pointerType: "mouse" });
    expect(fill(container)).toHaveAttribute("data-shown", "true");
    // Right of "View todos", in the group but beside no link.
    fireEvent.pointerMove(nav, {
      pointerType: "mouse",
      clientX: 250,
      clientY: 45,
    });
    expect(fill(container)).toHaveAttribute("data-shown", "false");
  });

  describe("the arrow keys", () => {
    it("move focus from item to item, to the ends with Home and End, and stop there", () => {
      render(
        <nav aria-label="Views" className={GLIDE_GROUP}>
          <GlideFill />
          <button type="button">One</button>
          <button type="button" disabled>
            Off
          </button>
          <button type="button">Two</button>
          <button type="button">Three</button>
        </nav>,
      );
      const [one, two, three] = ["One", "Two", "Three"].map((name) =>
        screen.getByRole("button", { name }),
      );
      one?.focus();
      // Past the disabled one.
      expect(fireEvent.keyDown(one as Element, { key: "ArrowDown" })).toBe(
        false,
      );
      expect(two).toHaveFocus();
      fireEvent.keyDown(two as Element, { key: "ArrowLeft" });
      expect(one).toHaveFocus();
      fireEvent.keyDown(one as Element, { key: "End" });
      expect(three).toHaveFocus();
      // At the end it stays, and the page doesn't scroll.
      expect(fireEvent.keyDown(three as Element, { key: "ArrowRight" })).toBe(
        false,
      );
      expect(three).toHaveFocus();
      fireEvent.keyDown(three as Element, { key: "Home" });
      expect(one).toHaveFocus();
    });

    it("go from row to row's main control, never the small ones beside it", () => {
      render(
        <ul aria-label="Courses" className={GLIDE_GROUP}>
          <GlideFill />
          {["A", "B"].map((name) => (
            <li key={name} data-glide-item="">
              <button type="button">{`${name} color`}</button>
              <button type="button" data-glide-focus="">
                {`Open ${name}`}
              </button>
              <button type="button">{`Actions for ${name}`}</button>
            </li>
          ))}
        </ul>,
      );
      const dot = screen.getByRole("button", { name: "A color" });
      dot.focus();
      fireEvent.keyDown(dot, { key: "ArrowDown" });
      expect(screen.getByRole("button", { name: "Open B" })).toHaveFocus();
    });

    it("leave fields, keys with a modifier, and keys a handler took alone", () => {
      render(
        <div className={GLIDE_GROUP}>
          <GlideFill />
          <input aria-label="Name" />
          <button
            type="button"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") e.preventDefault();
            }}
          >
            Menu
          </button>
          <button type="button">Next</button>
        </div>,
      );
      const field = screen.getByRole("textbox");
      field.focus();
      expect(fireEvent.keyDown(field, { key: "ArrowRight" })).toBe(true);
      expect(field).toHaveFocus();
      const menu = screen.getByRole("button", { name: "Menu" });
      menu.focus();
      fireEvent.keyDown(menu, { key: "ArrowDown" });
      expect(menu).toHaveFocus();
      fireEvent.keyDown(menu, { key: "ArrowRight", shiftKey: true });
      expect(menu).toHaveFocus();
      fireEvent.keyDown(menu, { key: "ArrowRight" });
      expect(screen.getByRole("button", { name: "Next" })).toHaveFocus();
    });
  });

  it("leaves a list inside its group to that list's own fill", () => {
    const { container } = render(
      <header className={GLIDE_GROUP}>
        <GlideFill deep />
        <button type="button">Outer</button>
        <nav aria-label="Inner" className={GLIDE_GROUP}>
          <GlideFill />
          <button type="button">Inner</button>
        </nav>
      </header>,
    );
    const [outer, inner] = [
      ...container.querySelectorAll<HTMLElement>("[data-glide-fill]"),
    ];
    fireEvent.pointerMove(screen.getByRole("button", { name: "Outer" }), {
      pointerType: "mouse",
    });
    expect(outer).toHaveAttribute("data-shown", "true");
    // Over the inner list's item: its fill, and only its.
    fireEvent.pointerMove(screen.getByRole("button", { name: "Inner" }), {
      pointerType: "mouse",
    });
    expect(inner).toHaveAttribute("data-shown", "true");
    expect(outer).toHaveAttribute("data-shown", "false");
  });
});
