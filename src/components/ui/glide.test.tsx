import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GLIDE_GROUP, GlideFill, SLIDE_MS } from "./glide";
import { ROW_COVER } from "./list-row";

const STYLES =
  import.meta.glob<string>("/src/styles.css", {
    query: "?raw",
    import: "default",
    eager: true,
  })["/src/styles.css"] ?? "";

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

  it("follows the pointer from item to item, and hides where it leaves", () => {
    const { container } = render(<Group />);
    fireEvent.pointerMove(screen.getByRole("button", { name: "One" }), {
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

  it("lets go over a row that does nothing, which the arrow keys still reach", () => {
    const { container } = render(
      <ul className={GLIDE_GROUP}>
        <GlideFill />
        <li data-glide-item="">
          <button type="button">Opens</button>
        </li>
        <li data-glide-item="" data-glide-still="">
          <span>Any level</span>
          <button type="button">Required</button>
        </li>
      </ul>,
    );
    const opens = screen.getByRole("button", { name: "Opens" });
    fireEvent.pointerMove(opens, { pointerType: "mouse" });
    expect(fill(container)).toHaveAttribute("data-shown", "true");
    fireEvent.pointerMove(screen.getByText("Any level"), {
      pointerType: "mouse",
    });
    expect(fill(container)).toHaveAttribute("data-shown", "false");
    opens.focus();
    fireEvent.keyDown(opens, { key: "ArrowDown" });
    expect(screen.getByRole("button", { name: "Required" })).toHaveFocus();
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

  it("holds through the gap between two items, and goes over a label", () => {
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

    move(screen.getByRole("button", { name: "Two" }), 40);
    // In the gap under it: still Two.
    move(list, 62);
    expect(fill(container)).toHaveAttribute("data-shown", "true");
    expect(fill(container)?.style.transform).toBe("translate(0px, 32px)");
    // Well over the label: nobody's.
    move(screen.getByText("Later"), 78);
    expect(fill(container)).toHaveAttribute("data-shown", "false");
    // Three, at once.
    move(screen.getByRole("button", { name: "Three" }), 100);
    expect(fill(container)).toHaveAttribute("data-shown", "true");
    expect(fill(container)?.style.transform).toBe("translate(0px, 96px)");
  });

  it("rests over an item that already wears its look", () => {
    const { container } = render(
      <nav aria-label="Rail" className={GLIDE_GROUP}>
        <GlideFill />
        <button type="button" className="bg-hover-weak">
          Open
        </button>
      </nav>,
    );
    fireEvent.pointerMove(screen.getByRole("button", { name: "Open" }), {
      pointerType: "mouse",
    });
    expect(fill(container)).toHaveAttribute("data-resting");
  });

  it("rests over an open submenu's parent, which wears its look", () => {
    const { container } = render(
      <div className={GLIDE_GROUP}>
        <GlideFill />
        <button
          type="button"
          aria-expanded="true"
          className="data-popup-open:bg-hover-weak"
        >
          Color
        </button>
      </div>,
    );
    fireEvent.pointerMove(screen.getByRole("button", { name: "Color" }), {
      pointerType: "mouse",
    });
    expect(fill(container)).toHaveAttribute("data-resting");
  });

  it("is on the first match as a search's results are drawn, and again as they change", async () => {
    const Results = ({ codes }: { codes: string[] }) => (
      <div role="listbox" aria-label="Courses" className={GLIDE_GROUP}>
        <GlideFill />
        {codes.map((code, i) => (
          <div
            key={code}
            role="option"
            tabIndex={-1}
            aria-selected={i === 0}
            data-glide-item=""
            data-state={i === 0 ? "previewed" : undefined}
          >
            {code}
          </div>
        ))}
      </div>
    );
    const { container, rerender } = render(<Results codes={["CMSC131"]} />);
    expect(fill(container)).toHaveAttribute("data-shown", "true");
    rerender(<Results codes={["MATH140", "MATH141"]} />);
    await new Promise((r) => setTimeout(r, 0));
    expect(fill(container)).toHaveAttribute("data-shown", "true");
    // Nothing matches: no fill over nothing.
    rerender(<Results codes={[]} />);
    await new Promise((r) => setTimeout(r, 0));
    expect(fill(container)).toHaveAttribute("data-shown", "false");
  });

  // A search field's suggestions: focus stays in the field, outside the
  // list, and what Enter picks is marked by nothing but the fill.
  const Picks = ({ order, picked }: { order: string[]; picked: string }) => (
    <div role="listbox" aria-label="Courses" className={GLIDE_GROUP}>
      <GlideFill />
      {order.map((code) => (
        <div
          key={code}
          role="option"
          tabIndex={-1}
          aria-selected={code === picked}
          data-glide-item=""
          data-state={code === picked ? "previewed" : undefined}
        >
          {code}
        </div>
      ))}
    </div>
  );
  /** Gives each option a place, 32px a row in the order they're in now. */
  const layOut = () => {
    for (const [i, el] of screen.getAllByRole("option").entries())
      el.getBoundingClientRect = () => new DOMRect(0, i * 32, 200, 32);
  };
  const top = (container: HTMLElement) =>
    /translate\(\S+ (\d+)px\)/.exec(
      fill(container)?.style.transform ?? "",
    )?.[1];

  it("stays on what Enter picks as the pointer leaves", () => {
    const codes = ["CMSC131", "CMSC132"];
    const { container } = render(<Picks order={codes} picked="CMSC132" />);
    layOut();
    fireEvent.pointerMove(screen.getByRole("option", { name: "CMSC131" }), {
      pointerType: "mouse",
      clientY: 10,
    });
    expect(top(container)).toBe("0");
    fireEvent.pointerLeave(screen.getByRole("listbox"), {
      pointerType: "mouse",
    });
    expect(fill(container)).toHaveAttribute("data-shown", "true");
    expect(top(container)).toBe("32");
  });

  it("isn't taken from what Enter picks by rows drawn under a resting pointer", () => {
    const codes = ["CMSC131", "CMSC132"];
    const { container } = render(<Picks order={codes} picked="CMSC131" />);
    layOut();
    const second = screen.getByRole("option", { name: "CMSC132" });
    const list = screen.getByRole("listbox");
    const at = { pointerType: "mouse", clientX: 10, clientY: 40 };
    fireEvent.pointerMove(document.body, at);
    fireEvent.pointerOver(second, at);
    expect(top(container)).not.toBe("32");
    // Some browsers send a move too. The pointer is where it was.
    fireEvent.pointerMove(second, at);
    expect(top(container)).not.toBe("32");
    fireEvent.pointerMove(second, { ...at, clientY: 41 });
    expect(top(container)).toBe("32");
    // Nor does it go back to that row on the way to the next: each crossing
    // is a `pointerover`, then its move.
    const first = screen.getByRole("option", { name: "CMSC131" });
    fireEvent.pointerLeave(list, at);
    fireEvent.pointerMove(second, { ...at, clientY: 42 });
    fireEvent.pointerOver(first, { ...at, clientY: 20 });
    expect(top(container)).toBe("32");
    fireEvent.pointerMove(first, { ...at, clientY: 20 });
    expect(top(container)).toBe("0");
  });

  it("goes to the row Enter picks however that row came to be it", async () => {
    // The pointer is on the second; typing draws a new first row, picked.
    const { container, rerender } = render(
      <Picks order={["CMSC131", "CMSC132"]} picked="CMSC132" />,
    );
    layOut();
    fireEvent.pointerMove(screen.getByRole("option", { name: "CMSC132" }), {
      pointerType: "mouse",
      clientY: 50,
    });
    expect(fill(container)).toHaveAttribute("data-shown", "true");
    rerender(
      <Picks order={["CMSC133", "CMSC131", "CMSC132"]} picked="CMSC133" />,
    );
    layOut();
    await new Promise((r) => setTimeout(r, 0));
    expect(fill(container)).toHaveAttribute("data-shown", "true");
    expect(top(container)).toBe("0");
  });

  it("follows a pen held over the list, and no finger or pen on the glass", () => {
    const { container } = render(
      <Picks order={["CMSC131", "CMSC132"]} picked="CMSC131" />,
    );
    layOut();
    const second = screen.getByRole("option", { name: "CMSC132" });
    const pen = { pointerType: "pen", clientX: 1, clientY: 45 };
    fireEvent.pointerMove(second, { ...pen, pointerType: "touch" });
    fireEvent.pointerMove(second, { ...pen, buttons: 1 });
    expect(top(container)).not.toBe("32");
    fireEvent.pointerMove(second, { ...pen, clientY: 46 });
    expect(top(container)).toBe("32");
  });

  it("goes with its row when the rows change order", async () => {
    const { container, rerender } = render(
      <Picks order={["CMSC131", "CMSC132"]} picked="CMSC131" />,
    );
    rerender(<Picks order={["CMSC132", "CMSC131"]} picked="CMSC131" />);
    layOut();
    await new Promise((r) => setTimeout(r, 0));
    expect(top(container)).toBe("32");
  });

  it.each([
    // Home's rows reach 8px past their list each side, and so does the fill.
    ["visible", "376px"],
    // In a scroller it would make a sideways scrollbar of its own.
    ["auto", "368px"],
  ])(
    "is as wide as its row in a group whose overflow is %s",
    (overflow, width) => {
      const { container } = render(<Group />);
      const group = screen.getByRole("navigation", { name: "Views" });
      group.style.overflowX = overflow;
      group.getBoundingClientRect = () => new DOMRect(0, 0, 360, 100);
      Object.defineProperty(group, "clientWidth", { value: 360 });
      Object.defineProperty(group, "scrollWidth", { value: 368 });
      const one = screen.getByRole("button", { name: "One" });
      one.getBoundingClientRect = () => new DOMRect(-8, 0, 376, 32);
      fireEvent.pointerOver(one, { pointerType: "mouse" });
      expect(fill(container)?.style.width).toBe(width);
    },
  );

  it("slides for as long as the token says", () => {
    const token = /--dur-glide:\s*(\d+)ms;/.exec(STYLES)?.[1];
    expect(Number(token)).toBe(SLIDE_MS);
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
    // An open tooltip marks its trigger `data-popup-open`; that held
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
              <button type="button" className={ROW_COVER}>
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

    it("move past a menu's button in a row, and open the menu of one that's an item itself", () => {
      const opened = vi.fn();
      // As Base UI's menu button does: ArrowDown is its own, and opens it.
      const menuButton = (name: string) => (
        <button
          type="button"
          aria-haspopup="menu"
          onKeyDown={(e) => {
            if (e.key !== "ArrowDown") return;
            e.preventDefault();
            opened(name);
          }}
        >
          {name}
        </button>
      );
      render(
        <div className={GLIDE_GROUP}>
          <GlideFill />
          <div data-glide-item="">{menuButton("CMSC351: required")}</div>
          <div data-glide-item="">
            {/* A select's, which is a combobox to a screen reader. */}
            <button
              type="button"
              role="combobox"
              aria-haspopup="listbox"
              aria-expanded={false}
            >
              CMSC330: required
            </button>
          </div>
          {menuButton("More")}
        </div>,
      );
      const [first, more] = screen.getAllByRole("button");
      const second = screen.getByRole("combobox");
      first?.focus();
      fireEvent.keyDown(first as Element, { key: "ArrowDown" });
      expect(second).toHaveFocus();
      fireEvent.keyDown(second, { key: "ArrowUp" });
      expect(first).toHaveFocus();
      expect(opened).not.toHaveBeenCalled();
      more?.focus();
      fireEvent.keyDown(more as Element, { key: "ArrowDown" });
      expect(opened).toHaveBeenCalledWith("More");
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
