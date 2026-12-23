import { create } from "zustand";

/**
 * Asks the search box for focus: "Add a course", "Find", "Pick a
 * course" and `/` do, and so does opening the tab. Changing the semester
 * from the phone's strip doesn't, so the keyboard doesn't pop up for it.
 */
export const useSearchFocus = create<{
  asked: number;
  /**
   * The last request the box took. A request is taken once: coming back to
   * Search later (Back from Reviews) doesn't bring up a phone's keyboard,
   * and with it the drawer, over the semesters.
   */
  answered: number;
  /** The last request was the search shortcut's: select what's in the box. */
  replace: boolean;
  /** Where Search was opened from, for `four_year_course_added`. */
  via: "search" | "column";
}>()(() => ({ asked: 0, answered: 0, replace: false, via: "search" }));

export function focusSearch(
  via: "search" | "column" = "search",
  replace = false,
): void {
  useSearchFocus.setState((s) => ({ asked: s.asked + 1, via, replace }));
}
