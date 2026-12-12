import type { CourseCode } from "~/core/schema";

// A course's actions go by the same names, in the same order, wherever they
// show: the calendar's tool strip (a click on a block), the ⋯ menu on its
// row in Courses, and the right-click (or long-press) menu on either. The
// right-click menu may hold one more (Copy section number), never fewer
// (docs/COHESION.md, "Click first, right-click as a shortcut").

export const COURSE_ACTIONS = {
  sections: {
    label: "Sections",
    tooltip: (code: CourseCode) => `See ${code}'s sections and details`,
  },
  color: {
    label: "Color",
    tooltip: (code: CourseCode) => `Change ${code}'s color`,
  },
  bookmark: {
    label: "Bookmark instead",
    tooltip: (code: CourseCode) =>
      `Take its section off the calendar and keep ${code} bookmarked`,
  },
  copy: {
    label: "Copy section number",
    tooltip: () => "For Testudo's registration form",
  },
  remove: {
    label: "Remove",
    tooltip: (code: CourseCode) =>
      `Remove ${code} from this schedule. You can undo this`,
  },
} as const;
