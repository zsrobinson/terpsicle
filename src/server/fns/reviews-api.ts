// Reviews (docs/V2.md §7.4). Reading needs no sign-in.
import type { z } from "zod";
import {
  LatestReviewsSchema,
  PageReviewsSchema,
  PlanetTerpReviewsInputSchema,
  PlanetTerpReviewsResultSchema,
  PlanetTerpTotalsInputSchema,
  PlanetTerpTotalsResultSchema,
  ReviewDeleteInputSchema,
  ReviewDeleteResultSchema,
  ReviewEditInputSchema,
  ReviewListInputSchema,
  ReviewListResultSchema,
  ReviewSubmitInputSchema,
  ReviewsLatestInputSchema,
  ReviewsMineInputSchema,
  ReviewsMineResultSchema,
  ReviewsPageInputSchema,
  ReviewWriteResultSchema,
} from "~/core/schema";
import { type ApiOptions, call } from "./call";

export const reviews = {
  /** A page of an instructor's published reviews, newest first. */
  list: (input: z.input<typeof ReviewListInputSchema>, options?: ApiOptions) =>
    call(
      "reviews/list",
      ReviewListInputSchema,
      ReviewListResultSchema,
      input,
      options,
    ),
  /** A page's first reviews: all of ours and PlanetTerp's newest. */
  page: (input: z.input<typeof ReviewsPageInputSchema>, options?: ApiOptions) =>
    call(
      "reviews/page",
      ReviewsPageInputSchema,
      PageReviewsSchema,
      input,
      options,
    ),
  /** What PlanetTerp's data holds in all, for /reviews' counts. */
  totals: (options?: ApiOptions) =>
    call(
      "planetterp/totals",
      PlanetTerpTotalsInputSchema,
      PlanetTerpTotalsResultSchema,
      {},
      options,
    ),
  /** The newest reviews anywhere, ours and PlanetTerp's. */
  latest: (
    input: z.input<typeof ReviewsLatestInputSchema>,
    options?: ApiOptions,
  ) =>
    call(
      "reviews/latest",
      ReviewsLatestInputSchema,
      LatestReviewsSchema,
      input,
      options,
    ),
  /** More of PlanetTerp's reviews, after `cursor`. */
  planetTerp: (
    input: z.input<typeof PlanetTerpReviewsInputSchema>,
    options?: ApiOptions,
  ) =>
    call(
      "planetterp/reviews",
      PlanetTerpReviewsInputSchema,
      PlanetTerpReviewsResultSchema,
      input,
      options,
    ),
  /** Checked as it's sent (a few seconds): show "Checking…". */
  submit: (
    input: z.input<typeof ReviewSubmitInputSchema>,
    options?: ApiOptions,
  ) =>
    call(
      "reviews/submit",
      ReviewSubmitInputSchema,
      ReviewWriteResultSchema,
      input,
      options,
    ),
  edit: (input: z.input<typeof ReviewEditInputSchema>, options?: ApiOptions) =>
    call(
      "reviews/edit",
      ReviewEditInputSchema,
      ReviewWriteResultSchema,
      input,
      options,
    ),
  /** Call after the Undo toast is gone: a delete is final. */
  delete: (
    input: z.input<typeof ReviewDeleteInputSchema>,
    options?: ApiOptions,
  ) =>
    call(
      "reviews/delete",
      ReviewDeleteInputSchema,
      ReviewDeleteResultSchema,
      input,
      options,
    ),
  mine: (options?: ApiOptions) =>
    call(
      "reviews/mine",
      ReviewsMineInputSchema,
      ReviewsMineResultSchema,
      {},
      options,
    ),
} as const;
