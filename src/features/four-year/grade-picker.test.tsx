import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Grade } from "~/core/schema/transcript";
import { MOBILE_QUERY } from "~/hooks/use-media-query";
import { GradePicker } from "./grade-picker";

// The grade picker on its own: what it offers, its keys, and where focus
// goes. Its two callers are in src/routes/_app/plan.test.tsx.

function Cell({
  initial = null,
  onPick,
}: {
  initial?: Grade | null;
  onPick: (grade: Grade | null) => void;
}) {
  const [grade, setGrade] = useState(initial);
  const [open, setOpen] = useState(false);
  const cell = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={cell} type="button" onClick={() => setOpen(!open)}>
        {grade ?? "—"}
      </button>
      <GradePicker
        course="CMSC216"
        grade={grade}
        open={open}
        onOpenChange={setOpen}
        onPick={(next) => {
          onPick(next);
          setGrade(next);
        }}
        anchor={cell}
        focusBack={() => cell.current}
      />
    </>
  );
}

async function open(initial: Grade | null = null) {
  const onPick = vi.fn<(grade: Grade | null) => void>();
  const user = userEvent.setup();
  render(<Cell initial={initial} onPick={onPick} />);
  const cell = screen.getByRole("button", { name: initial ?? "—" });
  cell.focus();
  await user.keyboard("{Enter}");
  const picker = await screen.findByRole("dialog", {
    name: "Grade for CMSC216",
  });
  return { user, onPick, cell, picker };
}

const radio = (name: string | RegExp) => screen.getByRole("radio", { name });
const closed = () =>
  waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

describe("the grade picker", () => {
  it("offers every grade, the marks with what they mean", async () => {
    const { picker } = await open();
    expect(within(picker).getAllByRole("radio")).toHaveLength(19);
    expect(radio("P, Pass, no effect on GPA")).toBeVisible();
    // Nothing's set, so there's nothing to clear.
    expect(within(picker).queryByRole("button")).toBeNull();
    expect(within(picker).queryAllByRole("radio", { checked: true })).toEqual(
      [],
    );
  });

  it("picks at the press, closes, and gives focus back", async () => {
    const { user, onPick, cell } = await open();
    await user.click(radio("B+"));
    expect(onPick).toHaveBeenCalledExactlyOnceWith("B+");
    expect(cell).toHaveTextContent("B+");
    await closed();
    await waitFor(() => expect(cell).toHaveFocus());
  });

  it("marks the grade it has, starts on it, and clears it", async () => {
    const { user, onPick, cell } = await open("B");
    expect(radio("B")).toHaveAttribute("aria-checked", "true");
    await waitFor(() => expect(radio("B")).toHaveFocus());
    await user.click(screen.getByRole("button", { name: "No grade" }));
    expect(onPick).toHaveBeenCalledExactlyOnceWith(null);
    await closed();
    expect(cell).toHaveTextContent("—");
  });

  it("closes on the grade it already has without changing it", async () => {
    const { user, onPick } = await open("B");
    await user.click(radio("B"));
    await closed();
    expect(onPick).not.toHaveBeenCalled();
  });

  it("moves in two dimensions without picking, and says what it's on", async () => {
    const { user, onPick, picker } = await open("A");
    await waitFor(() => expect(radio("A")).toHaveFocus());
    await user.keyboard("{ArrowDown}{ArrowRight}");
    expect(radio("B-")).toHaveFocus();
    expect(picker).toHaveTextContent("B-: 2.7 grade points");
    expect(onPick).not.toHaveBeenCalled();
    // One stop for Tab: the grade the arrows are on.
    expect(radio("B-")).toHaveAttribute("tabindex", "0");
    expect(radio("A")).toHaveAttribute("tabindex", "-1");
    await user.keyboard("{Enter}");
    expect(onPick).toHaveBeenCalledExactlyOnceWith("B-");
  });

  it("goes to a typed grade, and Escape leaves it as it was", async () => {
    const { user, onPick, cell } = await open();
    await waitFor(() => expect(radio("A+")).toHaveFocus());
    await user.keyboard("b+");
    expect(radio("B+")).toHaveFocus();
    await user.keyboard("{Escape}");
    await closed();
    expect(onPick).not.toHaveBeenCalled();
    await waitFor(() => expect(cell).toHaveFocus());
  });

  it("keeps to the grade it opened on while it closes", async () => {
    const { user, picker } = await open();
    await user.click(radio("B+"));
    // Not grown by the grade just picked: no "No grade" on its way out.
    expect(within(picker).queryByRole("button")).toBeNull();
    await closed();
  });

  it("reaches No grade with the arrows, and comes back", async () => {
    const { user } = await open("P");
    await waitFor(() => expect(radio(/^P,/)).toHaveFocus());
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("button", { name: "No grade" })).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(radio(/^P,/)).toHaveFocus();
  });
});

describe("the grade picker's sheet on a phone", () => {
  afterEach(() => vi.restoreAllMocks());

  function onAPhone() {
    const real = window.matchMedia.bind(window);
    vi.spyOn(window, "matchMedia").mockImplementation((query) =>
      query === MOBILE_QUERY
        ? Object.assign(new EventTarget(), {
            matches: true,
            media: query,
            onchange: null,
            addListener: () => {},
            removeListener: () => {},
          })
        : real(query),
    );
  }

  it("has no hint before a grade's set", async () => {
    onAPhone();
    const { picker } = await open();
    expect(within(picker).getAllByRole("radio")).toHaveLength(19);
    expect(picker).not.toHaveTextContent("grade points");
  });

  it("says what the set grade means, wherever focus is", async () => {
    onAPhone();
    const { user, picker } = await open("B");
    expect(screen.getByText("B: 3.0 grade points")).toHaveAttribute(
      "data-private",
      "",
    );
    await waitFor(() => expect(radio("B")).toHaveFocus());
    await user.keyboard("{ArrowRight}");
    expect(radio("B-")).toHaveFocus();
    expect(picker).toHaveTextContent("B: 3.0 grade points");
  });
});
