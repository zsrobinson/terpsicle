import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  CHIP_COLUMN,
  CHIP_ROWS,
  CHIP_SELECTED,
  CHIP_TOUCH,
  Chip,
  chipClass,
} from "./chip";

// One chip, one size, one selected look: Rhea's toggle (sm), the hover
// surface and a check when on, never a darker fill (docs/RULES.md, C1).

const SOURCES = import.meta.glob<string>(
  ["/src/{features,components,routes}/**/*.tsx", "!/src/**/*.test.tsx"],
  { query: "?raw", import: "default", eager: true },
);

/** Every `<Chip …>` opening tag in a file, its attributes as written. */
function chipTags(source: string): string[] {
  const tags: string[] = [];
  for (const match of source.matchAll(/<Chip(?=[\s/>])/g)) {
    // The tag ends at the first `>` outside braces (an arrow's `=>` is in
    // an attribute's braces).
    let depth = 0;
    let end = match.index + match[0].length;
    for (; end < source.length; end++) {
      const c = source[end];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === ">" && depth === 0) break;
    }
    tags.push(source.slice(match.index, end + 1));
  }
  return tags;
}

describe("chipClass", () => {
  it("is the hover's own fill and medium when selected, never a darker fill", () => {
    const on = chipClass(true).split(" ");
    expect(on).toContain("bg-hover-weak");
    expect(on).toContain("font-medium");
    expect(on).not.toContain("bg-hover");
    expect(chipClass(false).split(" ")).toContain("font-normal");
    expect(on).toContain("text-fg");
    expect(on).not.toContain("bg-accent-soft");
    expect(on).not.toContain("bg-fg");
    for (const c of CHIP_SELECTED.split(" ")) expect(on).toContain(c);
  });

  it("is Rhea's toggle at sm either way: 28px, its padding, its radius", () => {
    for (const selected of [true, false]) {
      const classes = chipClass(selected).split(" ");
      for (const c of ["h-7", "rounded-2xl", "text-sm"])
        expect(classes).toContain(c);
      expect(classes).not.toContain("rounded-full");
    }
    // Rhea's `has-data-[icon=inline-start]:pl-1.5`: the check's side.
    expect(chipClass(true).split(" ")).toContain("pl-1.5");
    expect(chipClass(false).split(" ")).toContain("px-2.5");
    expect(chipClass(false).split(" ")).toContain("border-hairline");
  });

  it("is 44px to hit under a finger: 32px to see, 6px of margin each side", () => {
    // The owner, 2026-10-05, on 44px chips on phones: "do whatever makes
    // sense".
    const classes = chipClass(false).split(" ");
    for (const c of CHIP_TOUCH.split(" ")) expect(classes).toContain(c);
    expect(classes).toContain("pointer-coarse:h-8");
    expect(classes).toContain("pointer-coarse:after:-inset-y-1.5");
    expect(classes).toContain("relative");
    // Lines of chips leave room for both margins: 12px apart.
    expect(CHIP_ROWS.split(" ")).toContain("pointer-coarse:gap-y-3");
  });
});

describe("Chip", () => {
  it("opens its check when on and closes it when off", () => {
    const { rerender, container } = render(
      <Chip on={false} aria-pressed={false}>
        Open seats
      </Chip>,
    );
    // The visible face, not the unseen copy that holds the width.
    const check = () =>
      container.querySelector(":not(.invisible) > [data-chip-check]");
    expect(check()).toHaveAttribute("data-chip-check", "off");
    expect(check()).toHaveAttribute("aria-hidden", "true");
    rerender(
      <Chip on aria-pressed>
        Open seats
      </Chip>,
    );
    expect(check()).toHaveAttribute("data-chip-check", "on");
    expect(
      screen.getByRole("button", { name: "Open seats", pressed: true }),
    ).toBeInTheDocument();
  });
});

describe("Chip's width", () => {
  it("keeps its on face's width, so toggling it moves nothing after it", () => {
    const { container, rerender } = render(<Chip on={false}>Mon</Chip>);
    // An unseen copy of the "on" face (check and medium words) sets it.
    const copy = () =>
      container.querySelector('[aria-hidden="true"].invisible');
    expect(copy()).not.toBeNull();
    expect(copy()?.querySelector("[data-chip-check='on']")).not.toBeNull();
    rerender(<Chip on>Mon</Chip>);
    expect(copy()).not.toBeNull();
  });

  it("reserves it in check and medium words", () => {
    const { container } = render(<Chip on={false}>Fits my schedule</Chip>);
    const copy = container.querySelector('[aria-hidden="true"].invisible');
    expect(copy?.className).toContain("font-medium");
    expect(copy?.querySelector("[data-chip-check='on']")).not.toBeNull();
  });
});

describe("Chip's one size", () => {
  // The owner, 2026-12: Search's 24px chips with 12px words were too tiny.
  // Every chip is Rhea's toggle sm: 28px, text-sm.
  it("is 28px with text-sm, on or off, and takes no size", () => {
    for (const on of [true, false]) {
      const { getByRole, unmount } = render(<Chip on={on}>Level</Chip>);
      const classes = getByRole("button").className.split(" ");
      expect(classes).toContain("h-7");
      expect(classes).toContain("text-sm");
      expect(classes).not.toContain("h-6");
      expect(classes).not.toContain("text-xs");
      unmount();
    }
  });

  it("is what every chip in the app is: none passes a size or its own height or type", () => {
    const found: string[] = [];
    let count = 0;
    for (const [file, source] of Object.entries(SOURCES)) {
      if (file.endsWith("/ui/chip.tsx")) continue;
      for (const tag of chipTags(source)) {
        count++;
        if (/\bsize=/.test(tag)) found.push(`${file}: size on ${tag}`);
        if (/\b(?:h|min-h|size)-\d|\btext-(?:2xs|xs|base|lg)\b/.test(tag))
          found.push(`${file}: own height or type on ${tag}`);
      }
    }
    // The scan sees the chips it guards (Search's filters, Blocks' days…).
    expect(count).toBeGreaterThan(4);
    expect(found).toEqual([]);
  });

  it("is marked a chip where a tooltip takes its data-slot, for the row check", () => {
    // e2e/interaction/chip-rows.spec.ts finds every chip by `data-chip` and
    // holds every other control in its row to the chip's size.
    const { getByRole } = render(<Chip on={false}>Only fits</Chip>);
    expect(getByRole("button")).toHaveAttribute("data-chip");
  });

  it("fills its column in a row of equal columns, keeping the one size", () => {
    const { getByRole } = render(
      <Chip on={false} className={CHIP_COLUMN}>
        Wed
      </Chip>,
    );
    const classes = getByRole("button").className.split(" ");
    expect(classes).toContain("w-full");
    expect(classes).toContain("h-7");
    expect(classes).toContain("text-sm");
  });
});
