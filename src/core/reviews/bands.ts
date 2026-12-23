import type { ReviewBand } from "../schema";

// The rating filter's three bands, from the best down: enough to ask "what
// did people who liked it say?" and its opposite, without five near-empty
// choices.

/** Each band's ratings: `from` and up, short of `below`. */
export const BAND_RANGE: Record<ReviewBand, { from: number; below: number }> = {
  high: { from: 4, below: 6 },
  middle: { from: 3, below: 4 },
  low: { from: 0, below: 3 },
};

export const BAND_WORDS: Record<ReviewBand, string> = {
  high: "4 stars and up",
  middle: "3 to 3.5 stars",
  low: "Under 3 stars",
};

/** Whether a rating is in a band; every rating is when none is asked for. */
export function inBand(rating: number, band: ReviewBand | undefined): boolean {
  if (band === undefined) return true;
  const { from, below } = BAND_RANGE[band];
  return rating >= from && rating < below;
}
