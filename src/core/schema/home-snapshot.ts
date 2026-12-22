import { z } from "zod";
import { AcademicCalendarSchema } from "./calendar";
import { TermSchema } from "./catalog";

// Home's own snapshot (docs/PRODUCT-MODEL.md §3, "/home"), next to the
// frame's (~/lib/boot-hints): what the last visit settled on, so this one
// paints in that shape before anything loads: how many rows each part that
// loads late had (This week's 0: Todo had no ELMS calendar). Counts, never
// what's in the rows. Kept in `localStorage` on this device only, and read
// back through this schema, since anything on the device can write there.
// Out of the schema barrel: only Home reads it.

const RowCountSchema = z.number().int().min(0).max(24);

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
      /** What isn't set up: with Next and beyond, it decides the columns. */
      setup: RowCountSchema,
    })
    .partial()
    .optional(),
  /**
   * The columns every part asked for, once they'd all answered: this
   * visit's first paint takes them, since it's before the device's plans
   * and the terms are read, and the columns are kept for the visit.
   */
  columns: z.union([z.literal(1), z.literal(2)]).optional(),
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
