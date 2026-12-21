import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { privateBoxes, screenshotScale } from "~/core/feedback/redact";
import { captureViewport } from "./screenshot";

// modern-screenshot can't draw in happy-dom: a stand-in that walks a few
// nodes through the hooks the real one calls, in its order, with `between`
// run before each node (where the page may change under the copy).
type Hooks = {
  onCloneEachNode: (node: Node) => Promise<void> | void;
  onCloneNode: (node: Node) => Promise<void> | void;
  onCreateForeignObjectSvg: (svg: unknown) => Promise<void> | void;
};
const lib = vi.hoisted(() => ({
  createContext: vi.fn(),
  destroyContext: vi.fn(),
  domToCanvas: vi.fn(),
}));
vi.mock("modern-screenshot", () => lib);

let between: (attempt: number, node: number) => Promise<void> | void;
let painted: { x: number; y: number; width: number; height: number }[];
let order: string[];

function fakeCanvas() {
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    getContext: () => ({
      fillStyle: "",
      fillRect: (x: number, y: number, width: number, height: number) =>
        painted.push({ x, y, width, height }),
    }),
  } as unknown as HTMLCanvasElement;
}

/** A `data-private` element whose box the test moves. */
function privateAt(box: { left: number; top: number }) {
  const el = document.createElement("span");
  el.dataset.private = "";
  el.textContent = "Avery";
  el.getBoundingClientRect = () =>
    ({ ...box, width: 40, height: 16 }) as unknown as DOMRect;
  document.body.append(el);
  return {
    moveTo(left: number, top: number) {
      box.left = left;
      box.top = top;
      // React moves it by changing the page: a style, here.
      el.style.transform = `translate(${left}px, ${top}px)`;
    },
  };
}

beforeEach(() => {
  painted = [];
  order = [];
  between = () => {};
  let attempt = -1;
  lib.createContext.mockImplementation(async (_node, options: Hooks) => {
    attempt += 1;
    order.push(`create ${attempt}`);
    return { options, attempt };
  });
  lib.destroyContext.mockImplementation((context: { attempt: number }) =>
    order.push(`destroy ${context.attempt}`),
  );
  lib.domToCanvas.mockImplementation(
    async ({ options, attempt }: { options: Hooks; attempt: number }) => {
      for (let node = 0; node < 3; node++) {
        await between(attempt, node);
        await options.onCloneEachNode(document.createElement("div"));
      }
      await options.onCloneNode(document.createElement("div"));
      await options.onCreateForeignObjectSvg({});
      return fakeCanvas();
    },
  );
});

afterEach(() => {
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

const viewport = () => ({
  width: window.innerWidth,
  height: window.innerHeight,
});

describe("the feedback screenshot", () => {
  it("boxes a private element where it ends up when it moves mid-copy", async () => {
    const name = privateAt({ left: 10, top: 10 });
    between = (attempt, node) => {
      if (attempt === 0 && node === 1) name.moveTo(300, 200);
    };
    const { scale } = await captureViewport();
    // The copy that saw it move was thrown away, and one more taken.
    expect(lib.createContext).toHaveBeenCalledTimes(2);
    expect(lib.destroyContext).toHaveBeenCalledTimes(2);
    const at = { x: 300, y: 200, width: 40, height: 16 };
    expect(painted).toEqual(privateBoxes([at], viewport(), scale));
    expect(scale).toBe(screenshotScale(viewport(), window.devicePixelRatio));
  });

  it("takes it in one go once the page keeps moving, boxing both places", async () => {
    const name = privateAt({ left: 10, top: 10 });
    between = (attempt, node) => {
      if (node === 1) name.moveTo(110 + attempt * 100, 10);
    };
    const { scale } = await captureViewport();
    // Two sliced tries, then one in one go.
    expect(lib.createContext).toHaveBeenCalledTimes(3);
    expect(painted).toEqual(
      privateBoxes(
        [
          // Where it was as the last copy began, and where it ended up.
          { x: 210, y: 10, width: 40, height: 16 },
          { x: 310, y: 10, width: 40, height: 16 },
        ],
        viewport(),
        scale,
      ),
    );
  });

  it("starts again when the page scrolled before the copy began", async () => {
    const name = privateAt({ left: 10, top: 110 });
    const scroll = vi.spyOn(window, "scrollY", "get").mockReturnValue(0);
    lib.createContext.mockImplementationOnce(async (_node, options: Hooks) => {
      // Scrolled 100px while it waited for the page's images.
      scroll.mockReturnValue(100);
      name.moveTo(10, 10);
      return { options, attempt: -1 };
    });
    const { scale } = await captureViewport();
    expect(lib.createContext).toHaveBeenCalledTimes(2);
    expect(lib.destroyContext).toHaveBeenCalledTimes(2);
    // The copy that was drawn sits at the scroll its boxes were measured at.
    expect(lib.domToCanvas).toHaveBeenCalledTimes(1);
    expect(lib.createContext.mock.calls[1]?.[1]).toMatchObject({
      style: { transform: "translate(0px, -100px)" },
    });
    const at = { x: 10, y: 10, width: 40, height: 16 };
    expect(painted).toEqual(privateBoxes([at], viewport(), scale));
    scroll.mockRestore();
  });

  it("stops at its next slice when the sheet closes", async () => {
    privateAt({ left: 10, top: 10 });
    const stopped = new AbortController();
    between = (_attempt, node) => {
      if (node === 1) stopped.abort();
    };
    await expect(
      captureViewport({ signal: stopped.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(lib.destroyContext).toHaveBeenCalledTimes(1);
    expect(painted).toEqual([]);
  });

  it("takes one copy at a time", async () => {
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    between = (attempt, node) =>
      attempt === 0 && node === 0 ? held : undefined;
    const first = captureViewport();
    const second = captureViewport();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(order).toEqual(["create 0"]);
    release();
    await Promise.all([first, second]);
    expect(order).toEqual(["create 0", "destroy 0", "create 1", "destroy 1"]);
  });

  it("stops waiting for a pause in typing once Send is pressed", async () => {
    const hurry = new AbortController();
    let typing = 0;
    between = (_attempt, node) => {
      if (node === 2) {
        // Keys pressed all along: the last step would wait for a pause.
        typing = window.setInterval(
          () => window.dispatchEvent(new KeyboardEvent("keydown")),
          50,
        );
        window.setTimeout(() => hurry.abort(), 200);
      }
    };
    const started = performance.now();
    await captureViewport({ hurry: hurry.signal });
    window.clearInterval(typing);
    expect(performance.now() - started).toBeLessThan(700);
  });
});
