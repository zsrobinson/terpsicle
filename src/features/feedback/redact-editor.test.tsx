import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "~/ui/tooltip";
import { RedactEditor } from "./redact-editor";
import { editShot, type Shot } from "./screenshot";

// The screenshot's editor, opened again on what it made. happy-dom draws
// nothing, so each canvas keeps the black boxes painted on it.

const painted = new WeakMap<HTMLCanvasElement, number[][]>();
/** What each image was made from, in the order they were encoded. */
let encoded: { width: number; height: number; boxes: number[][] }[];

beforeEach(() => {
  encoded = [];
  URL.createObjectURL = () => "blob:shot";
  HTMLElement.prototype.setPointerCapture = () => {};
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    function (this: HTMLCanvasElement) {
      const boxes = painted.get(this) ?? [];
      painted.set(this, boxes);
      const ctx = {
        fillStyle: "",
        clearRect: () => {},
        drawImage: () => {},
        strokeRect: () => {},
        setLineDash: () => {},
        fillRect: (...box: number[]) => {
          if (ctx.fillStyle === "#000") boxes.push(box);
        },
      };
      return ctx as never;
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
    this: HTMLCanvasElement,
    done,
    type,
  ) {
    encoded.push({
      width: this.width,
      height: this.height,
      boxes: painted.get(this) ?? [],
    });
    done(new Blob(["x"], { type }));
  });
  vi.spyOn(
    HTMLCanvasElement.prototype,
    "getBoundingClientRect",
  ).mockReturnValue({ left: 0, top: 0, width: 200, height: 100 } as DOMRect);
});

afterEach(() => vi.restoreAllMocks());

async function aShot(): Promise<Shot> {
  const source = document.createElement("canvas");
  source.width = 200;
  source.height = 100;
  return editShot({ source, fromFile: false } as Shot, null, []);
}

/** Opens the editor on `shot`, does `act`, presses Done; the new shot. */
async function edit(
  shot: Shot,
  act: (user: ReturnType<typeof userEvent.setup>) => unknown = () => {},
): Promise<Shot> {
  const onDone = vi.fn<(next: Shot) => void>();
  render(
    <TooltipProvider>
      <RedactEditor shot={shot} onClose={() => {}} onDone={onDone} />
    </TooltipProvider>,
  );
  const user = userEvent.setup();
  await act(user);
  await user.click(screen.getByRole("button", { name: "Done" }));
  await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
  cleanup();
  const next = onDone.mock.calls[0]?.[0];
  if (!next) throw new Error("no shot");
  return next;
}

function drag(from: [number, number], to: [number, number]) {
  const image = screen.getByRole("img", { name: /^The screenshot/ });
  const at = ([clientX, clientY]: [number, number]) => ({
    clientX,
    clientY,
    pointerId: 1,
  });
  fireEvent.pointerDown(image, at(from));
  fireEvent.pointerMove(image, at(to));
  fireEvent.pointerUp(image, at(to));
}

describe("editing a screenshot again", () => {
  it("keeps what was blacked out", async () => {
    const hidden = await edit(await aShot(), () => drag([10, 10], [60, 30]));
    expect(encoded.at(-1)?.boxes).toEqual([[10, 10, 50, 20]]);
    // Opened again for one more box: the first still covers what it did.
    const more = await edit(hidden, () => drag([100, 50], [120, 60]));
    expect(encoded.at(-1)?.boxes).toEqual([
      [10, 10, 50, 20],
      [100, 50, 20, 10],
    ]);
    // And opened only to look.
    const looked = await edit(more);
    expect(encoded.at(-1)?.boxes).toHaveLength(2);
    expect(looked.edited).toBe(true);
  });

  it("keeps the crop, and Start over takes every edit off", async () => {
    const cropped = await edit(await aShot(), async (user) => {
      await user.click(screen.getByRole("button", { name: "Crop" }));
      drag([20, 20], [120, 80]);
    });
    expect(encoded.at(-1)).toMatchObject({ width: 100, height: 60 });
    const again = await edit(cropped);
    expect(encoded.at(-1)).toMatchObject({ width: 100, height: 60 });
    const whole = await edit(again, (user) =>
      user.click(screen.getByRole("button", { name: "Start over" })),
    );
    expect(encoded.at(-1)).toMatchObject({ width: 200, height: 100 });
    expect(whole.edited).toBe(false);
  });
});
