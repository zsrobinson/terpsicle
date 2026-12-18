// Corners by role, a 4px ladder (docs/RULES.md §3): 4 for marks, 6 for
// blocks and tags, 8 for controls and rows, 12 for containers, 16 for
// dialogs and sheets. Features and routes take their corners from here or
// from a kit component, never a `rounded-*` of their own
// (src/components/design-tokens.test.ts).
//
// Each value is one class, so a caller can't half-apply it. Tailwind reads
// these strings from this file, so a variant of one (`md:rounded-xl`) is its
// own entry, never built from a template at the call site.

export const RADIUS = {
  /** 8px: a control the kit's components can't draw (a map's label). */
  control: "rounded-lg",
  /** 6px: a tag or a badge, 20px tall and under. */
  tag: "rounded-md",
  /** 8px: every row of a list and item of a menu. */
  row: "rounded-lg",
  /** `row`, kept as a name for call sites that say they're multi-line. */
  rowMulti: "rounded-lg",
  /** `row` on a row's `after:` overlay: the press target over the whole row. */
  rowAfter: "after:rounded-lg",
  /** 8px: a small floating toolbar, 2px around its buttons. */
  toolbar: "rounded-lg",
  /** 6px: a button in one, concentric with it. */
  toolbarButton: "rounded-md",
  /** 12px: a card, a popover, a menu, a toast, the sheet. */
  container: "rounded-xl",
  /** `container`, forced over a library's own corner (sonner's toast). */
  containerForced: "rounded-xl!",
  /** 16px: a dialog. */
  dialog: "rounded-2xl",
  /** 16px: a phone's bottom sheet, its top corners. */
  sheetTop: "rounded-t-2xl",
  /** 12px: a container holding 8px rows in 4px of padding. */
  denseContainer: "rounded-xl",
  /** `denseContainer` on phones only (a list that's a card on a phone). */
  denseContainerPhone: "max-md:rounded-xl",
  /** `denseContainer`'s top corners alone, on phones only. */
  denseContainerTopPhone: "max-md:rounded-t-xl",
  /** `denseContainer` from a tablet up (a page that's a card on a desktop). */
  denseContainerWide: "md:rounded-xl",
  /** 8px: a box with no padding inside a container (a map, a table's frame). */
  inset: "rounded-lg",
  /** 6px: a block on a calendar. */
  block: "rounded-md",
  /** A block's top-left corner alone (a thread's elbow in a chat reply). */
  blockTopLeft: "rounded-tl-md",
  /** 4px: a swatch, a bar of a chart, a meter's track and fill. */
  mark: "rounded-sm",
  /** A bar's top alone (a column chart's bar). */
  markTop: "rounded-t-sm",
  /** The left end of a split bar. */
  markLeft: "rounded-l-sm",
  /** The right end of a split bar. */
  markRight: "rounded-r-sm",
  /** Round by nature: an avatar, a dot, a counter, a drawer's handle. */
  dot: "rounded-full",
  /** Square: a cell inside a container that already clips its corners. */
  none: "rounded-none",
} as const;

export type Radius = keyof typeof RADIUS;
