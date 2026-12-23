import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { MOBILE_QUERY } from "~/hooks/use-media-query";
import { Toaster } from "~/ui/sonner";
import { GradePicker } from "./grade-picker";

// Its own file: here the code only arrives once `chunks.here`.
const chunks = vi.hoisted(() => ({
  here: false,
  async arriving<T>(original: () => Promise<T>): Promise<T> {
    if (!chunks.here) throw new TypeError("Failed to fetch");
    return original();
  },
}));
vi.mock("./grade-sheet", chunks.arriving);

afterEach(() => vi.restoreAllMocks());

function Cell() {
  const [open, setOpen] = useState(false);
  const cell = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={cell} type="button" onClick={() => setOpen(!open)}>
        Grade
      </button>
      <GradePicker
        course="CMSC216"
        grade={null}
        open={open}
        onOpenChange={setOpen}
        onPick={() => {}}
        anchor={cell}
        focusBack={() => cell.current}
      />
      <Toaster />
    </>
  );
}

it("on a phone, says the grades didn't load, and opens them on the next press", async () => {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches: query === MOBILE_QUERY,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
  const user = userEvent.setup();
  render(<Cell />);
  await user.click(screen.getByRole("button", { name: "Grade" }));
  expect(
    await screen.findByText(
      "The grades didn't load. Check your connection and try again.",
    ),
  ).toBeInTheDocument();

  chunks.here = true;
  await user.click(screen.getByRole("button", { name: "Grade" }));
  expect(
    await screen.findByRole("dialog", { name: "Grade for CMSC216" }),
  ).toBeInTheDocument();
});
