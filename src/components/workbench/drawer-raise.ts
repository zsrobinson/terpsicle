// Kept out of ./drawer, which phones alone load (lazyDrawer): what calls it
// is in every screen size's bundle.

/** Asks the drawer around its target to go up at once (`focusInDrawer`). */
export const RAISE = "workbench-raise";

/**
 * Focuses a text field in the drawer from code (Search opening on its box):
 * on a phone, the drawer goes all the way up first, with no slide. Safari
 * measures where a field is when it's focused and pans the page by that
 * when its keyboard opens. Focused at half, Plan's box was under the
 * keyboard to come, and the page panned 246px over a field the drawer had
 * since raised to the top, for a frame before the workbench put it back.
 */
export function focusInDrawer(
  field: HTMLInputElement | null,
  select = false,
): void {
  if (!field) return;
  const phone = matchMedia("(pointer: coarse)").matches;
  if (phone) field.dispatchEvent(new Event(RAISE, { bubbles: true }));
  field.focus({ preventScroll: phone });
  if (select) field.select();
}
