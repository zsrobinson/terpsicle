import { SITE_NAME } from "./origin";

// What the browser's tab says (docs/RULES.md §11, "A page's tab title"), and
// so what history, bookmarks and a phone's app switcher say too. Every
// route's `head()` builds its title here. Only `origin` is imported: route
// files are in the tree every page carries (scripts/check-bundle.ts).

/**
 * "Problems · Schedule A · Terpsicle": the page first, then what it's in,
 * then the site. A part that isn't known is left out, and so is one that
 * only repeats the part before it.
 */
export function tabTitle(
  ...parts: readonly (string | null | undefined)[]
): string {
  const said = parts.filter((part): part is string => Boolean(part?.trim()));
  return [...said, SITE_NAME]
    .filter((part, i, all) => part !== all[i - 1])
    .join(" · ");
}

/** A course as a title names it: "CMSC351 Algorithms", or its code alone. */
export function courseName(code: string, title?: string | null): string {
  return title ? `${code} ${title}` : code;
}

/**
 * The scheduler's title, by what's open: a drill-in's own name, a tool over
 * the schedule it works on, or the schedule itself, on Courses. The routes
 * know the tool and the course; the schedule's name, its term and the
 * course's title live in this browser and join once they're read.
 */
export function scheduleTitle(at: {
  /** The open drill-in's name: "CMSC351 Algorithms", "Option 3". */
  readonly drill?: string | null | undefined;
  /** The open tool's name; left out for Courses, the schedule's own list. */
  readonly tool?: string | null | undefined;
  /** The schedule's name, or "Shared schedule". */
  readonly schedule?: string | null | undefined;
  readonly term?: string | null | undefined;
}): string {
  if (at.drill) return tabTitle(at.drill, "Schedule");
  const schedule = at.schedule ?? "Schedule";
  if (at.tool) return tabTitle(at.tool, schedule);
  return tabTitle(schedule, at.term);
}

/** Plan's title, the same way: Progress is the plan's own page. */
export function planTitle(at: {
  /** The course or credit open over the tool. */
  readonly drill?: string | null | undefined;
  /** The open tool's name; left out for Progress. */
  readonly tool?: string | null | undefined;
  /** The four-year plan's name. */
  readonly plan?: string | null | undefined;
}): string {
  if (at.drill) return tabTitle(at.drill, "Plan");
  if (at.tool) return tabTitle(at.tool, at.plan ?? "Plan");
  return tabTitle(at.plan, "Plan");
}

/**
 * "CMSC351 chat · Terpsicle" in a course's room, "Chat · Terpsicle" on the
 * list, with the unread count first when there is one: "(3) Chat · …".
 */
export function chatTabTitle(course: string | null, unread = 0): string {
  const title = tabTitle(course ? `${course} chat` : "Chat");
  return unread > 0 ? `(${unread}) ${title}` : title;
}
