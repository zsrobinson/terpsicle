import { z } from "zod";

// Home's own snapshot (docs/PRODUCT-MODEL.md §3, "/home"), next to the
// frame's (~/lib/boot-hints): what the last visit settled on, so this one
// paints in that shape before anything loads. The setup callout it chose,
// and how many rows each part that loads late had. Counts and an id, never
// what's in the rows. Kept in `localStorage` on this device only, and read
// back through this schema, since anything on the device can write there.
// Out of the schema barrel: only Home reads it.

const RowCountSchema = z.number().int().min(0).max(24);

export const HomeSnapshotSchema = z.object({
  /** A `SetupCalloutId` (~/core/home), or none; a plain string, checked on use. */
  callout: z.string().min(1).max(40).nullable().optional(),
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
});
export type HomeSnapshot = z.infer<typeof HomeSnapshotSchema>;

/** The parts whose rows a snapshot remembers. */
export type HomeRowsPart = keyof NonNullable<HomeSnapshot["rows"]>;
