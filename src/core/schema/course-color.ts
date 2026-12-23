import { z } from "zod";

// Apart from ./local so a page that only paints a course's color (`/`) doesn't
// load the schemas of everything the browser stores.

/**
 * Every palette id people's prefs may hold; the UI maps each to light and
 * dark tints. Append only. Pickers offer `COURSE_PALETTE` (~/core/color), six
 * of these; the other four paint as their nearest of those six.
 */
export const COURSE_COLORS = [
  "blue",
  "green",
  "amber",
  "violet",
  "cyan",
  "pink",
  "lime",
  "indigo",
  "orange",
  "teal",
] as const;
export const CourseColorSchema = z.enum(COURSE_COLORS);
export type CourseColor = z.infer<typeof CourseColorSchema>;
