import { z } from "zod";
import { AcademicCalendarSchema } from "./calendar";
import { TermSchema } from "./catalog";
import { SEAT_WATCH_MAX_PER_USER } from "./seat-watches";

// What Home's last visit settled on, next to the frame's (~/lib/boot-hints), so
// this one paints in that shape before anything loads (docs/PRODUCT-MODEL.md
// §3, "/home"): how many rows each part that loads late had. Counts, never
// what's in the rows. Kept in `localStorage` on this device only, and read back
// through this schema, since anything on the device can write there. Out of the
// schema barrel: only Home reads it.

/**
 * A part's rows, up to the most any holds by its own limit: every seat watch
 * open at once. A bigger count (a week of many ELMS courses) reads as that
 * many: refusing it would drop the whole snapshot, terms and all, each visit.
 */
const RowCountSchema = z
  .number()
  .int()
  .min(0)
  .transform((rows) => Math.min(rows, SEAT_WATCH_MAX_PER_USER));

export const HomeSnapshotSchema = z.object({
  rows: z
    .object({
      /** This week's classes. */
      week: RowCountSchema,
      /** Courses with unread messages. */
      chat: RowCountSchema,
      /** Instructors to review. */
      review: RowCountSchema,
      /** Watched sections with a seat open. */
      watches: RowCountSchema,
    })
    .partial()
    .optional(),
  /**
   * The terms Testudo listed and their calendars, as the last visit read
   * them: this visit works out Now, Next and Today's term from them at its
   * first paint, instead of waiting for them again. Published facts, the
   * same for everyone.
   */
  terms: z
    .object({
      terms: z.array(TermSchema.pick({ id: true, status: true })).max(40),
      calendars: z.array(AcademicCalendarSchema).max(12),
    })
    .optional(),
});
export type HomeSnapshot = z.infer<typeof HomeSnapshotSchema>;

/** The parts whose rows a snapshot remembers. */
export type HomeRowsPart = keyof NonNullable<HomeSnapshot["rows"]>;
