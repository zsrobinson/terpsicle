// Plan sync (docs/V2.md §5.3); signed in only.
import type { z } from "zod";
import {
  SyncPullInputSchema,
  SyncPullResultSchema,
  SyncPushInputSchema,
  SyncPushResultSchema,
} from "~/core/schema";
import { type ApiOptions, call } from "./call";

export const sync = {
  /** Saves docs, each only if the server's rev is still its `baseRev`. */
  push: (input: z.input<typeof SyncPushInputSchema>, options?: ApiOptions) =>
    call(
      "sync/push",
      SyncPushInputSchema,
      SyncPushResultSchema,
      input,
      options,
    ),
  /** One page of docs saved since `since`; pull again while `more`. */
  pull: (input: z.input<typeof SyncPullInputSchema>, options?: ApiOptions) =>
    call(
      "sync/pull",
      SyncPullInputSchema,
      SyncPullResultSchema,
      input,
      options,
    ),
} as const;
