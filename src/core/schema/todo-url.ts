import { z } from "zod";
import { IsoDateSchema } from "./primitives";
import { searchParam } from "./schedule-url";

/**
 * `/todo`'s search params. As with the scheduler's, a bad value is dropped,
 * never an error.
 * - `date`: a day in the week shown; today's week without it.
 * - `day`: opens that day's week, at that day (the "Due tomorrow" push).
 * - `course`: the week narrowed to one course, by its key (`courseKey`: a
 *   code, or ELMS's name for a course without one). The page ignores one it
 *   has no row for.
 */
export const TodoSearchSchema = z.object({
  date: searchParam(IsoDateSchema),
  day: searchParam(IsoDateSchema),
  course: searchParam(z.string().min(1).max(300)),
});
export type TodoSearch = z.infer<typeof TodoSearchSchema>;
