import { formatGpa } from "../grades/grades";
import {
  DEFAULT_RANK_BY,
  type PlanStats,
  type RankBy,
  type RankFactor,
  type ScoreBreakdown,
} from "../schema";
import { formatDuration, formatTime } from "../time/format";
import { EARLY, LATE, RANK_FACTORS, WORST_GAP_MINUTES } from "./score";

// Generate's preference (SPEC §3.9, docs/PRODUCT-MODEL.md §3): one Select,
// "Prefer", that puts the plans in order by one factor. It replaced six
// chips that cycled off, on and "counts double" (docs/decisions.md, "Generate
// ranks by one preference"). The generator still takes a `RankBy`, which
// can carry weights (the MCP server and saved drafts from before the Select
// may have them); the form reads any ranking as its one factor and writes
// back that factor's preset.

/** The one factor a ranking puts first: its preset, or its heaviest weight. */
export function preferenceOf(rankBy: RankBy): RankFactor {
  if (rankBy.preset !== "custom") return rankBy.preset;
  let best: RankFactor | null = null;
  let most = 0;
  // Ties go to the earlier factor in the Select's order.
  for (const f of RANK_FACTORS) {
    const w = rankBy.weights[f] ?? 0;
    if (w > most) {
      best = f;
      most = w;
    }
  }
  return best ?? preferenceOf(DEFAULT_RANK_BY);
}

/** The ranking that puts one factor first (with the preset's tie-breaker). */
export function rankByFor(factor: RankFactor): RankBy {
  return { preset: factor };
}

/** A ranking as the form asks for it: one factor, never weights. */
export function normalRankBy(rankBy: RankBy): RankBy {
  return rankByFor(preferenceOf(rankBy));
}

export type PreferenceMark = {
  /** 0–1, higher is better: the factor's score in the ranking. */
  readonly score: number;
  /** What the score stands for, short enough for a result row: "4 days", "10:30am avg start". */
  readonly words: string;
};

const roundTo5 = (minutes: number) => Math.round(minutes / 5) * 5;

/**
 * Why a result ranks where it does on one factor: its score, and the plain
 * number behind it. Scores use fixed scales (score.ts), so the words are
 * read back off the same scales.
 */
export function preferenceMark(
  factor: RankFactor,
  breakdown: ScoreBreakdown,
  stats: PlanStats,
): PreferenceMark {
  const score = breakdown[factor];
  return { score, words: markWords(factor, score, stats) };
}

function markWords(factor: RankFactor, score: number, s: PlanStats): string {
  switch (factor) {
    case "compact": {
      const gaps = roundTo5((1 - score) * WORST_GAP_MINUTES);
      if (gaps === 0) return "No gaps";
      // The scale stops at 20 hours: anything more scores the same.
      return `${formatDuration(gaps)}${score <= 0 ? "+" : ""} gaps`;
    }
    case "fewer-days":
      return `${s.daysOnCampus} ${s.daysOnCampus === 1 ? "day" : "days"}`;
    case "later-starts":
      if (s.firstClass === null) return "No set times";
      // The scale stops at noon: anything later scores the same, "12pm+".
      return score >= 1
        ? `${formatTime(LATE)}+ avg start`
        : `${formatTime(roundTo5(EARLY + score * (LATE - EARLY)))} avg start`;
    case "best-rated":
      return s.avgRating === null
        ? "No ratings"
        : `★ ${s.avgRating.toFixed(1)}`;
    case "higher-gpa":
      return s.avgGpa === null ? "No grades" : `${formatGpa(s.avgGpa)} GPA`;
    case "safest-seats":
      return s.fewestOpenSeats === null
        ? "Seats unknown"
        : s.fewestOpenSeats === 0
          ? "A section is full"
          : `${s.fewestOpenSeats} ${s.fewestOpenSeats === 1 ? "seat" : "seats"} left`;
  }
}
