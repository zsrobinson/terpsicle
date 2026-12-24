import type {
  CourseCode,
  GenEdCode,
  GenEdGroup,
  GenEdOption,
  LocalId,
} from "../schema";
import type {
  FourYearDoc,
  FourYearEntry,
  FourYearTermStatus,
} from "../schema/four-year";
import {
  countsAsCode,
  courseDetails,
  type FourYearCourses,
} from "./course-lookup";
import {
  countedEntries,
  earnedNothing,
  tooLowForWriting,
  writingAttempts,
} from "./credits";
import { meetsGroup } from "./prereqs";
import type { StatusOf } from "./status";
import { compareFourYearTerms } from "./terms";

// GenEd progress (docs/V3.md §2.7) from Testudo's GenEd codes. Not an audit:
// the panel says so, and the degree audit is the official check.

export type GenEdRequirement = {
  /** A code for one-code categories; "DSN" and "DV" for the two with a mix. */
  readonly id: string;
  readonly group:
    | "Fundamental Studies"
    | "Distributive Studies"
    | "I-Series"
    | "Diversity";
  readonly label: string;
  /** The codes that count toward it. */
  readonly codes: readonly GenEdCode[];
  /** How many courses it needs. */
  readonly needed: number;
  /** Of those, at least this many with this code. */
  readonly atLeast: { readonly code: GenEdCode; readonly count: number } | null;
};

/**
 * UMD's General Education requirements, as courses per category. Source:
 * the GenEd checklist at gened.umd.edu ("Requirements", for students who
 * entered in 2012 or later). Kept by hand: it changes rarely. Fundamental
 * Studies exemptions (a math placement, say) aren't modeled.
 */
export const GEN_ED_REQUIREMENTS: readonly GenEdRequirement[] = [
  one("FSAW", "Academic Writing"),
  one("FSPW", "Professional Writing"),
  one("FSOC", "Oral Communication"),
  one("FSMA", "Math"),
  one("FSAR", "Analytic Reasoning"),
  {
    id: "DSN",
    group: "Distributive Studies",
    label: "Natural Sciences",
    codes: ["DSNL", "DSNS"],
    needed: 2,
    atLeast: { code: "DSNL", count: 1 },
  },
  two("DSHS", "History and Social Sciences"),
  two("DSHU", "Humanities"),
  two("DSSP", "Scholarship in Practice"),
  {
    id: "SCIS",
    group: "I-Series",
    label: "I-Series",
    codes: ["SCIS"],
    needed: 2,
    atLeast: null,
  },
  {
    id: "DV",
    group: "Diversity",
    label: "Diversity",
    codes: ["DVUP", "DVCC"],
    needed: 2,
    atLeast: { code: "DVUP", count: 1 },
  },
];

function one(code: GenEdCode, label: string): GenEdRequirement {
  return {
    id: code,
    group: "Fundamental Studies",
    label,
    codes: [code],
    needed: 1,
    atLeast: null,
  };
}

function two(code: GenEdCode, label: string): GenEdRequirement {
  return {
    id: code,
    group: "Distributive Studies",
    label,
    codes: [code],
    needed: 2,
    atLeast: null,
  };
}

/** The category a code counts toward; undefined for a code UMD doesn't use now. */
export function genEdRequirementOf(
  code: GenEdCode,
): GenEdRequirement | undefined {
  return GEN_ED_REQUIREMENTS.find((r) => r.codes.includes(code));
}

const COURSE_IN_TEXT = /\b([A-Z]{4}) ?(\d{3}[A-Z]?)\b/g;

/**
 * Whether a conditional option holds: "if taken with GEOL110" holds when
 * GEOL110, or credit that counts as it, is in the same or an earlier
 * semester, and not failed, as for a prerequisite. A condition that names no
 * course can't be checked, so it doesn't hold.
 */
export function conditionMet(
  condition: string,
  entry: Pick<FourYearEntry, "id" | "term">,
  doc: Pick<FourYearDoc, "entries" | "grades">,
  lookup: FourYearCourses,
): boolean {
  const codes = [...condition.matchAll(COURSE_IN_TEXT)].map(
    (m): CourseCode => `${m[1]}${m[2]}`,
  );
  return doc.entries.some((other) => {
    const code = countsAsCode(lookup, other);
    return (
      code !== null &&
      meetsGroup(code, codes, lookup) &&
      other.id !== entry.id &&
      !earnedNothing(doc, other) &&
      compareFourYearTerms(other.term, entry.term) <= 0
    );
  });
}

/** What one of a course's GenEd groups counts for. */
export type GenEdPick = {
  /** Index into the course's `genEds`. */
  readonly group: number;
  /** The option it counts as; null when no option can. */
  readonly code: GenEdCode | null;
  /** The person picked it (`genEdChoices`); never overridden. */
  readonly chosen: boolean;
  /** The picked option's condition, for its chip ("if taken with GEOL110"). */
  readonly condition: string | null;
  /** False when its condition doesn't hold, the course doesn't count (a replaced attempt, an F, a D in Academic Writing), or it already counts for this category. */
  readonly counts: boolean;
};

export type GenEdProgress = {
  readonly requirement: GenEdRequirement;
  readonly done: number;
  readonly inProgress: number;
  readonly planned: number;
  /** Entries that count, in allocation order. */
  readonly entryIds: readonly LocalId[];
  /** Met by courses you've finished alone, its "at least" rule included. */
  readonly finished: boolean;
  /** Met by those and the ones in progress, its "at least" rule included. */
  readonly underWay: boolean;
  /** How many more courses it needs, counting planned ones; 0 when met. */
  readonly short: number;
  /** Of those, how many must be its `atLeast` code; 0 with no such rule. */
  readonly shortAtLeast: number;
  /** What "Find a course" filters by; empty when met. */
  readonly searchCodes: readonly GenEdCode[];
};

export type GenEdAllocation = {
  /** Per course entry, one pick per GenEd group. Placeholders and credit entries have none. */
  readonly picks: ReadonlyMap<LocalId, readonly GenEdPick[]>;
  /** One row per `GEN_ED_REQUIREMENTS` category, in its order. */
  readonly progress: readonly GenEdProgress[];
};

type Contributor = {
  readonly entry: FourYearEntry;
  readonly status: FourYearTermStatus;
  readonly groups: readonly GenEdGroup[];
  readonly choices: Readonly<Record<string, GenEdCode>>;
  readonly counted: boolean;
};

const STATUS_RANK: Record<FourYearTermStatus, number> = {
  done: 0,
  "in-progress": 1,
  planned: 2,
};

function contributors(
  doc: Pick<FourYearDoc, "entries" | "grades">,
  lookup: FourYearCourses,
  statusOf: StatusOf,
): Contributor[] {
  const counted = new Set(
    countedEntries(doc, lookup, statusOf).map((e) => e.id),
  );
  const out: Contributor[] = [];
  for (const entry of doc.entries) {
    const base = { entry, counted: counted.has(entry.id) };
    if (entry.kind === "course")
      out.push({
        ...base,
        status: statusOf(entry.term),
        groups:
          lookup.courses.get(entry.code)?.genEds ??
          // What the person said it covered: each one applies.
          courseDetails(lookup, entry)?.genEds.map((code) => [{ code }]) ??
          [],
        choices: entry.genEdChoices,
      });
    else if (entry.kind === "credit")
      out.push({
        ...base,
        status: "done",
        groups: entry.genEds.map((code) => [{ code }]),
        choices: {},
      });
    // A GenEd placeholder counts as planned for its category, wherever it sits.
    else if (entry.wildcard.kind === "gen-ed")
      out.push({
        ...base,
        status: "planned",
        groups: [[{ code: entry.wildcard.code }]],
        choices: {},
      });
  }
  // Done courses first, then in term order; `sort` is stable, so position breaks ties.
  return out.sort(
    (a, b) =>
      STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
      compareFourYearTerms(a.entry.term, b.entry.term),
  );
}

/** One group of a course that counts: what for, and what it could count for instead. */
type Seat = {
  pick: GenEdOption;
  readonly options: readonly GenEdOption[];
  /** The place it fills (`fillPlaces`); null when its category has enough. */
  place: number | null;
};

/**
 * Moves open groups so as few places as possible stay empty, by augmenting
 * paths: a category needing two courses with at least one DSNL is a place for
 * a DSNL and one for either. An empty place takes a group that can fill it,
 * whose own place another can fill in turn; one that already counts for the
 * category first, then planned courses before done ones.
 */
function fillPlaces(seats: Seat[]): void {
  const places = GEN_ED_REQUIREMENTS.flatMap((r) =>
    Array.from({ length: r.needed }, (_, i) =>
      r.atLeast && i < r.atLeast.count ? [r.atLeast.code] : r.codes,
    ),
  );
  const filled = new Set<number>();
  for (const seat of seats) {
    const at = places.findIndex(
      (codes, i) => !filled.has(i) && codes.includes(seat.pick.code),
    );
    if (at < 0) continue;
    seat.place = at;
    filled.add(at);
  }
  const lastFirst = [...seats].reverse();
  const fill = (at: number, tried: Set<number>): boolean => {
    tried.add(at);
    const fits = (o: GenEdOption) => places[at]?.includes(o.code) ?? false;
    for (const seat of [
      ...lastFirst.filter((s) => fits(s.pick)),
      ...lastFirst.filter((s) => !fits(s.pick)),
    ]) {
      const option = fits(seat.pick) ? seat.pick : seat.options.find(fits);
      if (!option) continue;
      if (seat.place !== null)
        if (tried.has(seat.place) || !fill(seat.place, tried)) continue;
      seat.pick = option;
      seat.place = at;
      return true;
    }
    return false;
  };
  places.forEach((_, at) => {
    if (!filled.has(at)) fill(at, new Set());
  });
}

/**
 * Which category each course counts for. Every group applies; within a
 * group a course counts for one option: the person's choice where they made
 * one, else the option whose category is furthest from done, deciding done
 * courses first and then in term order. Choices and one-option groups are
 * placed before any open group, so an open option sees the whole plan. Where
 * that leaves a category short that another way of splitting the open groups
 * would meet, they're moved to it, planned courses before done ones, so a
 * category isn't called short when the plan can meet it. Deterministic: the same doc always
 * allocates the same way.
 */
export function allocateGenEds(
  doc: Pick<FourYearDoc, "entries" | "grades">,
  lookup: FourYearCourses,
  statusOf: StatusOf,
): GenEdAllocation {
  const members = new Map<string, LocalId[]>(
    GEN_ED_REQUIREMENTS.map((r) => [r.id, []]),
  );
  const statuses = new Map<LocalId, FourYearTermStatus>();
  const codeCounts = new Map<GenEdCode, number>();
  const doneCodeCounts = new Map<GenEdCode, number>();
  const startedCodeCounts = new Map<GenEdCode, number>();
  const picks = new Map<LocalId, (GenEdPick | undefined)[]>();
  const all = contributors(doc, lookup, statusOf);
  const writing = writingAttempts(
    doc,
    new Set(all.filter((c) => c.counted).map((c) => c.entry.id)),
    lookup,
    statusOf,
  );

  const usedBy = (entryId: LocalId, code: GenEdCode): boolean => {
    const req = genEdRequirementOf(code);
    return req !== undefined && (members.get(req.id) ?? []).includes(entryId);
  };
  const place = (
    c: Contributor,
    group: number,
    code: GenEdCode | null,
    chosen: boolean,
    condition: string | null,
    holds: boolean,
  ) => {
    const counts =
      code !== null &&
      holds &&
      (c.counted || (code === "FSAW" && writing.has(c.entry.id))) &&
      !usedBy(c.entry.id, code);
    if (code !== null && counts) {
      const req = genEdRequirementOf(code);
      if (req) members.get(req.id)?.push(c.entry.id);
      codeCounts.set(code, (codeCounts.get(code) ?? 0) + 1);
      if (c.status === "done")
        doneCodeCounts.set(code, (doneCodeCounts.get(code) ?? 0) + 1);
      if (c.status !== "planned")
        startedCodeCounts.set(code, (startedCodeCounts.get(code) ?? 0) + 1);
      statuses.set(c.entry.id, c.status);
    }
    if (c.entry.kind === "course") {
      const list = picks.get(c.entry.id) ?? [];
      list[group] = { group, code, chosen, condition, counts };
      picks.set(c.entry.id, list);
    }
    return counts;
  };
  /** Counts an open group's option (`by` 1), or takes it back (-1), while they're still being decided. */
  const tally = (c: Contributor, code: GenEdCode, by: 1 | -1) => {
    const list = members.get(genEdRequirementOf(code)?.id ?? "");
    if (!c.counted || !list) return;
    if (by === 1) list.push(c.entry.id);
    else list.splice(list.lastIndexOf(c.entry.id), 1);
    codeCounts.set(code, (codeCounts.get(code) ?? 0) + by);
  };
  const holds = (c: Contributor, { code, condition }: GenEdOption) =>
    !(code === "FSAW" && tooLowForWriting(doc, c.entry, lookup, statusOf)) &&
    (condition === undefined || conditionMet(condition, c.entry, doc, lookup));
  const need = (code: GenEdCode): number => {
    const req = genEdRequirementOf(code);
    if (!req) return 0;
    const have = members.get(req.id)?.length ?? 0;
    const sub =
      req.atLeast?.code === code
        ? Math.max(0, req.atLeast.count - (codeCounts.get(code) ?? 0))
        : 0;
    return Math.max(0, req.needed - have) + sub;
  };

  // Pass 1: choices and groups with one option.
  const open: { c: Contributor; group: number }[] = [];
  const seats: Seat[] = [];
  for (const c of all)
    c.groups.forEach((options, group) => {
      const choice = c.choices[String(group)];
      const chosen = options.find((o) => o.code === choice);
      const only = options.length === 1 ? options[0] : undefined;
      const fixed = chosen ?? only;
      if (!fixed) open.push({ c, group });
      else if (
        place(
          c,
          group,
          fixed.code,
          chosen !== undefined,
          fixed.condition ?? null,
          holds(c, fixed),
        )
      )
        seats.push({ pick: fixed, options: [fixed], place: null });
    });

  // Pass 2: open groups, each to the option furthest from done.
  const picked = open.map(({ c, group }): Seat | undefined => {
    const candidates = (c.groups[group] ?? []).filter(
      (o) => holds(c, o) && !usedBy(c.entry.id, o.code),
    );
    let best = candidates[0];
    for (const o of candidates.slice(1))
      if (best && need(o.code) > need(best.code)) best = o;
    if (!best) return undefined;
    tally(c, best.code, 1);
    // What it may count for instead: never a category another of the
    // course's groups could count for too, since a course counts for it once.
    const alone = (o: GenEdOption) => {
      const req = genEdRequirementOf(o.code);
      return !c.groups.some(
        (others, g) =>
          g !== group && others.some((x) => genEdRequirementOf(x.code) === req),
      );
    };
    const seat: Seat = {
      pick: best,
      options: candidates.filter(alone),
      place: null,
    };
    if (c.counted) seats.push(seat);
    return seat;
  });

  open.forEach(({ c }, i) => {
    const seat = picked[i];
    if (seat) tally(c, seat.pick.code, -1);
  });

  // Pass 3: what's still short is filled from what can be moved.
  fillPlaces(seats);

  // Decided: each is placed for good, in the order the groups came.
  open.forEach(({ c, group }, i) => {
    // Nothing can count: show the first option, with its condition.
    const pick = picked[i]?.pick;
    const shown = pick ?? c.groups[group]?.[0];
    place(
      c,
      group,
      shown?.code ?? null,
      false,
      shown?.condition ?? null,
      pick !== undefined,
    );
  });

  const progress = GEN_ED_REQUIREMENTS.map((requirement): GenEdProgress => {
    const entryIds = members.get(requirement.id) ?? [];
    const by = { done: 0, "in-progress": 0, planned: 0 };
    for (const id of entryIds) by[statuses.get(id) ?? "planned"]++;
    const sub = requirement.atLeast
      ? Math.max(
          0,
          requirement.atLeast.count -
            (codeCounts.get(requirement.atLeast.code) ?? 0),
        )
      : 0;
    const atLeastIn = (counts: ReadonlyMap<GenEdCode, number>) =>
      requirement.atLeast === null ||
      (counts.get(requirement.atLeast.code) ?? 0) >= requirement.atLeast.count;
    const overall = Math.max(0, requirement.needed - entryIds.length);
    const short = Math.max(overall, sub);
    const searchCodes =
      short === 0
        ? []
        : requirement.atLeast && sub >= overall
          ? [requirement.atLeast.code]
          : [...requirement.codes];
    return {
      requirement,
      done: by.done,
      finished: by.done >= requirement.needed && atLeastIn(doneCodeCounts),
      underWay:
        by.done + by["in-progress"] >= requirement.needed &&
        atLeastIn(startedCodeCounts),
      inProgress: by["in-progress"],
      planned: by.planned,
      entryIds,
      short,
      shortAtLeast: sub,
      searchCodes,
    };
  });

  const dense = new Map<LocalId, readonly GenEdPick[]>();
  for (const [id, list] of picks)
    dense.set(
      id,
      list.filter((p): p is GenEdPick => p !== undefined),
    );
  return { picks: dense, progress };
}

/** The GenEd count, one way everywhere: categories met, and of how many. */
export type GenEdTally = {
  /** Met by courses you've finished. */
  readonly done: number;
  /** Met counting what's in progress and planned too (done ones included). */
  readonly planned: number;
  /** Every category (11). */
  readonly of: number;
};

/**
 * How many GenEd categories are met: with finished courses alone, and with
 * everything planned. Home's Plan section reads it.
 */
export function genEdTally(
  progress: readonly Pick<GenEdProgress, "finished" | "short">[],
): GenEdTally {
  return {
    done: progress.filter((p) => p.finished).length,
    planned: progress.filter((p) => p.short === 0).length,
    of: progress.length,
  };
}

/** The tally in words: "0 complete · 11 planned". */
export function genEdTallyLine({
  done,
  planned,
}: Pick<GenEdTally, "done" | "planned">): string {
  return `${done} complete · ${planned} planned`;
}

/**
 * What a category is as a whole, for its mark: complete once finished courses
 * meet it, in progress once the courses under way will, planned when it takes
 * the whole plan, and null while even that is short.
 */
export function genEdStatus(
  p: Pick<GenEdProgress, "finished" | "underWay" | "short">,
): FourYearTermStatus | null {
  if (p.finished) return "done";
  if (p.underWay) return "in-progress";
  return p.short === 0 ? "planned" : null;
}

/**
 * What a category still lacks: "1 needed", "2 needed, 1 DSNL" while its "at
 * least" rule is short too, "1 DSNL needed" once that's all it lacks. Null
 * when the plan meets it.
 */
export function genEdNeeded({
  requirement,
  short,
  shortAtLeast,
}: Pick<GenEdProgress, "requirement" | "short" | "shortAtLeast">):
  | string
  | null {
  if (short === 0) return null;
  const code = requirement.atLeast?.code;
  if (code === undefined || shortAtLeast === 0) return `${short} needed`;
  return shortAtLeast === short
    ? `${short} ${code} needed`
    : `${short} needed, ${shortAtLeast} ${code}`;
}

/**
 * The categories the plan meets, counted by how far along they are: "4
 * complete, 2 in progress", or "All 11 planned" once that's every one of
 * them. Null while it meets none.
 */
export function genEdsMetLine(
  progress: readonly Pick<GenEdProgress, "finished" | "underWay" | "short">[],
): string | null {
  const words = {
    done: "complete",
    "in-progress": "in progress",
    planned: "planned",
  };
  const counts = (["done", "in-progress", "planned"] as const)
    .map((status) => ({
      status,
      n: progress.filter((p) => genEdStatus(p) === status).length,
    }))
    .filter(({ n }) => n > 0);
  const [only] = counts;
  if (!only) return null;
  if (only.n === progress.length) return `All ${only.n} ${words[only.status]}`;
  return counts.map(({ status, n }) => `${n} ${words[status]}`).join(", ");
}
