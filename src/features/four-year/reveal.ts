import { cn } from "cn";

// A row's quiet control (a ⋯, Search's Add): out of sight until its row (the
// nearest `group/row`) is pointed at, has the keyboard or has its menu open,
// so a list at rest is only its words.

/** The control: shown while its row is in use, and always on touch. */
export const REVEALED = cn(
  "opacity-0 group-hover/row:opacity-100 group-has-focus-visible/row:opacity-100 group-data-menu-open/row:opacity-100 group-has-[[aria-expanded=true]]/row:opacity-100",
  "max-md:opacity-100 pointer-coarse:opacity-100",
);

/** What the revealed control stands over: it steps aside, in place. */
export const YIELDS = cn(
  "group-hover/row:opacity-0 group-has-focus-visible/row:opacity-0 group-data-menu-open/row:opacity-0 group-has-[[aria-expanded=true]]/row:opacity-0",
  "max-md:opacity-100! pointer-coarse:opacity-100!",
);
