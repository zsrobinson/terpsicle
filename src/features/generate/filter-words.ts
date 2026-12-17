import type { Day, FilterCount, MustHaves, RankFactor } from "~/core/schema";
import { DAY_LONG_NAMES, DAY_SHORT_NAMES, sortDays } from "~/core/time";

// The words and choices Generate's filters and Prefer share between the
// form, the results and a result's details.

/** Short, so each fits Prefer's select. The tooltip says more. */
export const PREFERENCE_LABELS: Record<RankFactor, string> = {
  compact: "Compact days",
  "fewer-days": "Fewer days",
  "later-starts": "Later starts",
  "best-rated": "Best-rated",
  "higher-gpa": "Higher GPAs",
  "safest-seats": "Safest seats",
};

export const PREFERENCE_TIPS: Record<RankFactor, string> = {
  compact: "Least idle time between classes",
  "fewer-days": "Fewest days you have to come to campus",
  "later-starts": "Latest first class of the day",
  "best-rated": "Highest PlanetTerp instructor ratings",
  "higher-gpa": "Highest average GPA in past sections",
  "safest-seats": "Most open seats in the tightest section",
};

/** What a preference's card charts. */
export const PREFERENCE_AXES: Record<RankFactor, string> = {
  compact: "Gaps between classes, a week",
  "fewer-days": "Days on campus",
  "later-starts": "Average start of a class day",
  "best-rated": "Average instructor rating",
  "higher-gpa": "Average GPA in past sections",
  "safest-seats": "Open seats in the tightest section",
};

/** Plans a preference's card can't place. */
export const PREFERENCE_UNKNOWN: Partial<Record<RankFactor, string>> = {
  "best-rated": "with no ratings",
  "higher-gpa": "with no past grades",
  "safest-seats": "with no seat counts",
};

export const START_OPTIONS = [8, 9, 10, 11, 12, 13].map((h) => h * 60);
export const END_OPTIONS = [14, 15, 16, 17, 18, 19, 20, 21].map((h) => h * 60);
export const WEEKDAYS: readonly Day[] = ["M", "Tu", "W", "Th", "F"];
/**
 * "hides 38", "hides 38+": how many more plans fit with the filter off;
 * nothing when none. Not "−38", which read as a score, and not "38 out",
 * which beside the band's "Best of 620" read as a part of those 620 when
 * it's plans on top of them.
 */
export function countText(count: FilterCount | undefined): string | null {
  if (!count || count.removed === 0) return null;
  return `hides ${count.removed.toLocaleString()}${count.atLeast ? "+" : ""}`;
}

/** The tooltip's first words for a filter that's on. */
export function countTip(count: FilterCount | undefined): string {
  if (!count) return "";
  if (count.removed === 0) return "Hides no schedules. ";
  const n = count.removed.toLocaleString();
  const plans = count.removed === 1 ? "schedule" : "schedules";
  return count.atLeast
    ? `Hides at least ${n} more ${plans}. `
    : `Hides ${n} more ${plans}. `;
}

/** "No Fridays", "No Mon, Fri". */
export function daysOffLabel(days: readonly Day[]): string {
  const [only] = days;
  if (only && days.length === 1) return `No ${DAY_LONG_NAMES[only]}s`;
  return `No ${sortDays(days)
    .map((d) => DAY_SHORT_NAMES[d])
    .join(", ")}`;
}

export function creditValue(text: string): number | null {
  const n = Number.parseFloat(text);
  return Number.isFinite(n) && n >= 0 && n <= 30 ? n : null;
}

/** "12–16 credits", "12+ credits", "Up to 16 credits". */
export function creditsLabel({
  min,
  max,
}: MustHaves["credits"]): string | null {
  if (min !== null && max !== null) return `${min}–${max} credits`;
  if (min !== null) return `${min}+ credits`;
  if (max !== null) return `Up to ${max} credits`;
  return null;
}
