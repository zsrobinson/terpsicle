import { cn } from "cn";

// A row's ⋯ stands in the place of its credits: the two trade places, so a
// row at rest has no empty column and nothing moves. The row is a
// `group/row`, pointed at, with the keyboard in it, or with its menu open.
// Touch shows both, side by side: the row leaves the room itself.

/** The ⋯: out of sight until its row is in use. */
export const SWAP_IN = cn(
  "pointer-fine:opacity-0 pointer-fine:group-hover/row:opacity-100 pointer-fine:group-has-focus-visible/row:opacity-100",
  "pointer-fine:group-data-menu-open/row:opacity-100 pointer-fine:group-has-[[aria-expanded=true]]/row:opacity-100",
);

/** What it stands in for. */
export const SWAP_OUT = cn(
  "pointer-fine:group-hover/row:opacity-0 pointer-fine:group-has-focus-visible/row:opacity-0",
  "pointer-fine:group-data-menu-open/row:opacity-0 pointer-fine:group-has-[[aria-expanded=true]]/row:opacity-0",
);
