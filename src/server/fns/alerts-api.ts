// Seat watches (V2.md §6.5); signed in only.
import type { z } from "zod";
import {
  SeatUnwatchResultSchema,
  SeatWatchInputSchema,
  SeatWatchListInputSchema,
  SeatWatchListResultSchema,
  SeatWatchResultSchema,
} from "~/core/schema";
import { type ApiOptions, call } from "./call";

export const alerts = {
  /** Idempotent: "watching" whether it was on already or not. */
  watch: (input: z.input<typeof SeatWatchInputSchema>, options?: ApiOptions) =>
    call(
      "alerts/watch",
      SeatWatchInputSchema,
      SeatWatchResultSchema,
      input,
      options,
    ),
  /** Idempotent: "stopped" whether it was on or not. */
  unwatch: (
    input: z.input<typeof SeatWatchInputSchema>,
    options?: ApiOptions,
  ) =>
    call(
      "alerts/unwatch",
      SeatWatchInputSchema,
      SeatUnwatchResultSchema,
      input,
      options,
    ),
  /** Every watch, newest first; "unavailable" while seat alerts are off. */
  list: (
    input: z.input<typeof SeatWatchListInputSchema> = {},
    options?: ApiOptions,
  ) =>
    call(
      "alerts/list",
      SeatWatchListInputSchema,
      SeatWatchListResultSchema,
      input,
      options,
    ),
} as const;
