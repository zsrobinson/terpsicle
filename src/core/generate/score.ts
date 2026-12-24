import {
  DAYS,
  type PlanStats,
  type RankBy,
  type RankFactor,
  RankFactorSchema,
  type ScoreBreakdown,
} from "../schema";
import type { SectionGroup } from "./candidates";

// Ranking (SPEC §3.9 "Preferences"). Every factor maps to 0–1, higher is better,
// with fixed, explainable scales rather than scales relative to the result
// set, so a plan's score doesn't change when other results come and go.

export const RANK_FACTORS = RankFactorSchema.options;

// Read once: imported bindings can cost a lookup per read in some module runners.
const DAY_COUNT = DAYS.length;

/** Scales: a week with 20 idle hours between classes scores 0 for compactness. */
export const WORST_GAP_MINUTES = 20 * 60;
/** Starts: 8am scores 0, noon scores 1. */
export const EARLY = 8 * 60;
export const LATE = 12 * 60;
/** Seats: 30 or more open in the tightest section is as safe as it gets. */
const SAFE_SEATS = 30;
/**
 * What each full section takes off a schedule's score, whatever it's ranked by:
 * about what 12 more minutes of gaps a week do. A full section is still a
 * choice, so this only settles which of two near-equal schedules comes first.
 */
export const FULL_SECTION_COST = 0.01;
/** Neutral when there's nothing to go on (no ratings, no seat counts). */
const NEUTRAL = 0.5;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * How much of `start`–`end` none of a day's `n` classes covers (`spans`: each
 * one's start, then its end). Two half-term classes can share an hour, one in
 * each half: it's still one busy hour.
 */
function freshMinutes(
  start: number,
  end: number,
  spans: readonly number[],
  n: number,
): number {
  // Run for every step of a search: nothing's allocated until an hour is
  // shared, which is rare.
  let shared = false;
  for (let i = 0; i < 2 * n && !shared; i += 2)
    shared = (spans[i] as number) < end && start < (spans[i + 1] as number);
  if (!shared) return end - start;
  let fresh = 0;
  let from = start;
  const taken = Array.from({ length: n }, (_, i) => ({
    start: spans[2 * i] as number,
    end: spans[2 * i + 1] as number,
  })).sort((x, y) => x.start - y.start);
  for (const t of taken) {
    fresh += Math.max(0, Math.min(t.start, end) - from);
    from = Math.max(from, t.end);
  }
  return fresh + Math.max(0, end - from);
}

/**
 * Running totals for a plan being built: added and removed a group at a time
 * as the search moves, so scoring a finished plan costs a few additions
 * instead of a pass over its meetings.
 */
export class ScoreTally {
  private readonly first = new Array<number>(DAY_COUNT).fill(Infinity);
  private readonly last = new Array<number>(DAY_COUNT).fill(-Infinity);
  private readonly busy = new Array<number>(DAY_COUNT).fill(0);
  private readonly count = new Array<number>(DAY_COUNT).fill(0);
  /**
   * Each day's classes, `count` of them: a start, then its end, and so on.
   * Kept only while classes may share an hour.
   */
  private readonly spans: number[][] = Array.from(
    { length: DAY_COUNT },
    () => [],
  );
  private readonly inPerson = new Array<number>(DAY_COUNT).fill(0);
  /** The day's first, last and busy minutes before each added item, to undo. */
  private readonly saved: number[] = [];
  private readonly fewestStack: (number | null)[] = [];
  private ratingSum = 0;
  private ratingN = 0;
  private gpaSum = 0;
  private gpaN = 0;
  private fewest: number | null = null;
  /** Sections with no open seat. */
  private full = 0;
  credits = 0;

  /**
   * `halves`: whether some section meets for part of the term, so two may
   * share an hour. The search says no when none does, and skips looking.
   */
  constructor(private readonly halves = true) {}

  add(g: SectionGroup): void {
    for (let k = 0; k < g.items.length; k++) {
      const item = g.items[k] as SectionGroup["items"][number];
      const d = g.dayIndexes[k] as number;
      const { start, end } = item;
      const first = this.first[d] as number;
      const last = this.last[d] as number;
      const busy = this.busy[d] as number;
      const n = this.count[d] as number;
      this.saved.push(first, last, busy);
      if (this.halves) {
        const spans = this.spans[d] as number[];
        this.busy[d] = busy + freshMinutes(start, end, spans, n);
        spans[2 * n] = start;
        spans[2 * n + 1] = end;
      } else this.busy[d] = busy + end - start;
      this.first[d] = Math.min(first, start);
      this.last[d] = Math.max(last, end);
      this.count[d] = n + 1;
      if (item.source.inPerson)
        this.inPerson[d] = (this.inPerson[d] as number) + 1;
    }
    if (g.rating !== null) {
      this.ratingSum += g.rating;
      this.ratingN++;
    }
    if (g.gpa !== null) {
      this.gpaSum += g.gpa;
      this.gpaN++;
    }
    this.fewestStack.push(this.fewest);
    if (g.openSeats === 0) this.full++;
    if (g.openSeats !== null)
      this.fewest =
        this.fewest === null ? g.openSeats : Math.min(this.fewest, g.openSeats);
    this.credits += g.course.credits.min;
  }

  /** Undoes the most recent `add` (groups come off in reverse order). */
  remove(g: SectionGroup): void {
    this.credits -= g.course.credits.min;
    this.fewest = this.fewestStack.pop() ?? null;
    if (g.openSeats === 0) this.full--;
    if (g.gpa !== null) {
      this.gpaSum -= g.gpa;
      this.gpaN--;
    }
    if (g.rating !== null) {
      this.ratingSum -= g.rating;
      this.ratingN--;
    }
    for (let k = g.items.length - 1; k >= 0; k--) {
      const item = g.items[k] as SectionGroup["items"][number];
      const d = g.dayIndexes[k] as number;
      if (item.source.inPerson)
        this.inPerson[d] = (this.inPerson[d] as number) - 1;
      this.count[d] = (this.count[d] as number) - 1;
      this.busy[d] = this.saved.pop() as number;
      this.last[d] = this.saved.pop() as number;
      this.first[d] = this.saved.pop() as number;
    }
  }

  stats(): PlanStats {
    let first: number | null = null;
    let last: number | null = null;
    let onCampus = 0;
    for (let d = 0; d < DAY_COUNT; d++) {
      if ((this.count[d] as number) === 0) continue;
      first = Math.min(first ?? Infinity, this.first[d] as number);
      last = Math.max(last ?? -Infinity, this.last[d] as number);
      if ((this.inPerson[d] as number) > 0) onCampus++;
    }
    return {
      credits: this.credits,
      daysOnCampus: onCampus,
      firstClass: first,
      lastClass: last,
      avgRating: this.ratingN ? this.ratingSum / this.ratingN : null,
      avgGpa: this.gpaN ? this.gpaSum / this.gpaN : null,
      fewestOpenSeats: this.fewest,
    };
  }

  /** The factors in `RANK_FACTORS` order, written into `out` (no allocation). */
  factors(out: Float64Array): Float64Array {
    let gaps = 0;
    let startSum = 0;
    let days = 0;
    let onCampus = 0;
    for (let d = 0; d < DAY_COUNT; d++) {
      if ((this.count[d] as number) === 0) continue;
      const first = this.first[d] as number;
      gaps += Math.max(
        0,
        (this.last[d] as number) - first - (this.busy[d] as number),
      );
      startSum += first;
      days++;
      if ((this.inPerson[d] as number) > 0) onCampus++;
    }
    out[0] = 1 - clamp01(gaps / WORST_GAP_MINUTES);
    // Five days on campus scores 0; one day scores 1; none (all online) too.
    out[1] = clamp01((5 - onCampus) / 4);
    out[2] = days ? clamp01((startSum / days - EARLY) / (LATE - EARLY)) : 1;
    out[3] = this.ratingN
      ? clamp01((this.ratingSum / this.ratingN - 1) / 4)
      : NEUTRAL;
    // GPAs mostly fall between 2 and 4, so that range spans the scale.
    out[4] = this.gpaN ? clamp01((this.gpaSum / this.gpaN - 2) / 2) : NEUTRAL;
    out[5] = this.fewest === null ? NEUTRAL : clamp01(this.fewest / SAFE_SEATS);
    return out;
  }

  /**
   * What the plan ranks by: its factors, weighed, less its full sections.
   * `out` is left holding the factors.
   */
  score(weights: Float64Array, out: Float64Array): number {
    return dot(this.factors(out), weights) - this.full * FULL_SECTION_COST;
  }

  breakdown(): ScoreBreakdown {
    return breakdownOf(this.factors(new Float64Array(RANK_FACTORS.length)));
  }
}

/** Factor values (in `RANK_FACTORS` order) as a breakdown object. */
export function breakdownOf(factors: Float64Array): ScoreBreakdown {
  const out = {} as Record<RankFactor, number>;
  RANK_FACTORS.forEach((f, i) => {
    out[f] = factors[i] ?? 0;
  });
  return out;
}

function tallyOf(groups: readonly SectionGroup[]): ScoreTally {
  const tally = new ScoreTally();
  for (const g of groups) tally.add(g);
  return tally;
}

/** The plain stats a result shows ("4 days · first class 10am · ★ 4.1"). */
export function planStats(groups: readonly SectionGroup[]): PlanStats {
  return tallyOf(groups).stats();
}

/** Each factor, 0–1, higher is better. */
export function scoreBreakdown(
  groups: readonly SectionGroup[],
): ScoreBreakdown {
  return tallyOf(groups).breakdown();
}

/**
 * One weight per factor (in `RANK_FACTORS` order) so a score is a dot
 * product. A preset ranks by its factor, with the other factors as a faint
 * tie-breaker so equal plans still come in a sensible order; custom weights
 * are a weighted mean (an even mean when every weight is 0).
 */
export function rankWeights(rankBy: RankBy): Float64Array {
  const n = RANK_FACTORS.length;
  const w = new Float64Array(n);
  if (rankBy.preset !== "custom") {
    RANK_FACTORS.forEach((f, i) => {
      w[i] = (f === rankBy.preset ? 1 : 0) + 0.01 / n;
    });
    return w;
  }
  const total = RANK_FACTORS.reduce(
    (sum, f) => sum + (rankBy.weights[f] ?? 0),
    0,
  );
  RANK_FACTORS.forEach((f, i) => {
    w[i] = total > 0 ? (rankBy.weights[f] ?? 0) / total : 1 / n;
  });
  return w;
}

/**
 * Whether ratings or GPAs weigh more than a tie-breaker in this ranking, so
 * they're worth fetching for every course a gen-ed wildcard could pick.
 */
export function ranksByQuality(rankBy: RankBy): boolean {
  if (rankBy.preset !== "custom")
    return rankBy.preset === "best-rated" || rankBy.preset === "higher-gpa";
  const w = rankWeights(rankBy);
  return (
    (w[RANK_FACTORS.indexOf("best-rated")] ?? 0) > 0 ||
    (w[RANK_FACTORS.indexOf("higher-gpa")] ?? 0) > 0
  );
}

export function dot(factors: Float64Array, weights: Float64Array): number {
  let score = 0;
  for (let i = 0; i < weights.length; i++)
    score += (factors[i] ?? 0) * (weights[i] ?? 0);
  return score;
}

/** The factors as one number (see `rankWeights`); a full section costs more on top. */
export function totalScore(breakdown: ScoreBreakdown, rankBy: RankBy): number {
  return dot(
    Float64Array.from(RANK_FACTORS, (f) => breakdown[f]),
    rankWeights(rankBy),
  );
}
