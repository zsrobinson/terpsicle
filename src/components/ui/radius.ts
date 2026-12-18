// Corners by role (docs/RULES.md, R1–R5). Rhea's scale (`--radius: 0.625rem`;
// sm 6, md 8, lg 10, xl 14, 2xl 18, 3xl 22, 4xl 26) stays; what a corner is
// depends on what the thing is, never on taste. Features and routes take
// their corners from here or from a kit component, never a `rounded-*` of
// their own (src/components/design-tokens.test.ts).
//
// Each value is one class, so a caller can't half-apply it. A corner that
// only some sides get (a sheet's top, a column's first cell) has its own
// entry. Tailwind reads these strings from this file, so a variant of one
// (`md:rounded-xl`) is written out here as its own entry, never built from
// a template at the call site, where Tailwind couldn't see it.

export const RADIUS = {
  /**
   * R1: a control the kit draws (button, input, select trigger, chip,
   * tab, badge). Rhea's `rounded-2xl`, a pill at a control's height. For a
   * control the kit's components can't draw: a calendar's resize grip, a
   * map's label. A real button is the kit's `Button`.
   */
  control: "rounded-lg",
  /** A tag or a badge: 20px tall and under. */
  tag: "rounded-md",
  /**
   * R2: every row of a list and every item of a menu or select, one line or
   * several: 10px (`rounded-lg`). One corner for all of them, so lists side
   * by side never show two radii.
   */
  row: "rounded-lg",
  /** `row`, kept as a name for call sites that say they're multi-line. */
  rowMulti: "rounded-lg",
  /**
   * `row`'s corner on a row's `after:` overlay: the press target stretched
   * over a whole row, so its focus ring has the row's shape.
   */
  rowAfter: "after:rounded-lg",
  /**
   * R3: a card or panel: 14px (`rounded-xl`), app-wide, whatever its
   * padding. A container holding rows is concentric (its padding + the
   * rows' 10px): with 4px of padding, this same 14px.
   */
  container: "rounded-xl",
  /**
   * `container`, forced over a library's own corner: sonner's toast, whose
   * stylesheet sets one (review r8: toasts were 24px pills, a two-line one
   * too). A toast is a small card, not a control.
   */
  containerForced: "rounded-xl!",
  /**
   * R3: a sheet rising from a phone's bottom edge, its top corners
   * concentric with what it holds: rows (10px) 8px in, so 18px
   * (`rounded-2xl`), not Rhea's 24px drawer around 10px rows (review r7).
   */
  sheetTop: "rounded-t-2xl",
  /**
   * R3: a container holding rows with 4px of padding (a menu panel, a
   * semester's list): 4 + 10 = 14px.
   */
  denseContainer: "rounded-xl",
  /** `denseContainer` on phones only (a list that's a card on a phone). */
  denseContainerPhone: "max-md:rounded-xl",
  /** `denseContainer`'s top corners alone, on phones only. */
  denseContainerTopPhone: "max-md:rounded-t-xl",
  /** `denseContainer` from a tablet up (a page that's a card on a desktop). */
  denseContainerWide: "md:rounded-xl",
  /**
   * R3: a box with no padding inside a container (a map, a mini calendar,
   * a table's frame): 10px, inside a container's 14px less its 4px gap.
   */
  inset: "rounded-lg",
  /**
   * A block on a calendar (a meeting, a class, a draft): 8px. Blocks tile
   * a time grid. A list's row, Plan's courses included, is `row`.
   */
  block: "rounded-md",
  /** A block's top-left corner alone (a thread's elbow in a chat reply). */
  blockTopLeft: "rounded-tl-md",
  /**
   * A small mark: a color swatch, a bar of a chart, a meter's track and
   * fill, a highlight behind a word. 6px, which a mark 12px tall or less
   * renders as fully round without being `rounded-full` (R4).
   */
  mark: "rounded-sm",
  /** A bar's top alone (a column chart's bar). */
  markTop: "rounded-t-sm",
  /** The left end of a split bar. */
  markLeft: "rounded-l-sm",
  /** The right end of a split bar. */
  markRight: "rounded-r-sm",
  /**
   * R4: round. Only an avatar, a status dot (a course's color, a save
   * state), a scroll thumb or a drawer's handle.
   */
  dot: "rounded-full",
  /** Square: a cell inside a container that already clips its corners. */
  none: "rounded-none",
} as const;

export type Radius = keyof typeof RADIUS;
