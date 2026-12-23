// Reports of a review or a chat message (docs/V2.md §9.3).
import type { z } from "zod";
import {
  ReportCreateInputSchema,
  ReportCreateResultSchema,
  ReportWithdrawInputSchema,
  ReportWithdrawResultSchema,
} from "~/core/schema";
import { type ApiOptions, call } from "./call";

export const reports = {
  /** One report per person per item (V2 §9.3). */
  create: (
    input: z.input<typeof ReportCreateInputSchema>,
    options?: ApiOptions,
  ) =>
    call(
      "reports/create",
      ReportCreateInputSchema,
      ReportCreateResultSchema,
      input,
      options,
    ),
  /** A chat report's Undo: the message comes back. */
  withdraw: (
    input: z.input<typeof ReportWithdrawInputSchema>,
    options?: ApiOptions,
  ) =>
    call(
      "reports/withdraw",
      ReportWithdrawInputSchema,
      ReportWithdrawResultSchema,
      input,
      options,
    ),
} as const;
