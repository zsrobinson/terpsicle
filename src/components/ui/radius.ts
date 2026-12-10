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
  control: "rounded-2xl",
  /** R2: one line of a list or menu, Rhea's item: 14px, a pill at 28px. */
  row: "rounded-xl",
  /** R2: a row of two or more lines: 10px, never a pill behind a paragraph. */
  rowMulti: "rounded-lg",
  /**
   * `row`'s corner on a row's `after:` overlay: the press target stretched
   * over a whole row, so its focus ring has the row's shape.
   */
  rowAfter: "after:rounded-xl",
  /**
   * R3: a card with Rhea's 20px padding: `min(radius-4xl, 24px)`. Only
   * for that padding; a tighter container is `denseContainer`.
   */
  container: "rounded-[min(var(--radius-4xl),24px)]",
  /** R3: a sheet rising from a phone's bottom edge: Rhea's drawer, top corners. */
  sheetTop: "rounded-t-[min(var(--radius-4xl),24px)]",
  /**
   * R3: a container with 12px of padding or less around rows, or a menu
   * panel: 18px at most, so its corner stays concentric with the rows'.
   */
  denseContainer: "rounded-2xl",
  /**
   * R3, worked out: a card with 4px of padding around blocks (8px): 12px.
   * Plan's semester cards.
   */
  aroundBlocks: "rounded-[calc(var(--radius-md)+--spacing(1))]",
  /**
   * R3, worked out: a card with 12px of padding around square cells: 12px,
   * its padding. A course's facts strip.
   */
  aroundCells: "rounded-[--spacing(3)]",
  /** `denseContainer` on phones only (a list that's a card on a phone). */
  denseContainerPhone: "max-md:rounded-2xl",
  /** `denseContainer`'s top corners alone, on phones only. */
  denseContainerTopPhone: "max-md:rounded-t-2xl",
  /** `denseContainer` from a tablet up (a page that's a card on a desktop). */
  denseContainerWide: "md:rounded-2xl",
  /**
   * R3: a box with no padding inside a container (a map, a mini calendar,
   * a table's frame): 10px, inside a container's 18px less its 8px gap.
   */
  inset: "rounded-lg",
  /**
   * A block on a calendar or a board (a meeting, a planned course, a
   * semester's cell): 8px. Blocks tile a grid; a pill would leave gaps.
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
