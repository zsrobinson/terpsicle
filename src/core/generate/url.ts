import {
  type Day,
  DEFAULT_RANK_BY,
  type GenerateDraft,
  RankFactorSchema,
} from "../schema";
import { type GenerateTabSearch, listItems } from "../schema/schedule-url";
import { sortDays } from "../time/format";
import { preferenceOf, rankByFor } from "./preferences";

// Generate's filters and its preference in its URL
// (`/schedule/generate?prefer=later-starts&off=F`), so a reload, a copied
// link and Back keep them. Each param is absent at its default, so a plain
// link opens the form as it was left.

/** The filters and the preference: what filters the results and what ranks them. */
export type GenerateChips = Pick<GenerateDraft, "mustHaves" | "rankBy">;

export type ChipParams = Omit<GenerateTabSearch, "view">;

/** `later-starts`, or absent at the default. */
function preferParam(chips: GenerateChips): string | undefined {
  const factor = preferenceOf(chips.rankBy);
  return factor === preferenceOf(DEFAULT_RANK_BY) ? undefined : factor;
}

/**
 * The factor a `prefer` param names. Links from before the Select can list
 * several (`compact,best-rated*2`) or `none`: the one counted double wins,
 * then the first listed; `none` is the default.
 */
function preferFrom(param: string): GenerateChips["rankBy"] {
  const items = listItems(param);
  const doubled = items.find((i) => i.endsWith("*2"));
  const factor = RankFactorSchema.safeParse(
    (doubled ?? items[0] ?? "").replace("*2", ""),
  );
  return factor.success ? rankByFor(factor.data) : DEFAULT_RANK_BY;
}

/** The params for a set of chips. */
export function chipParams(chips: GenerateChips): ChipParams {
  const m = chips.mustHaves;
  return {
    prefer: preferParam(chips),
    start: m.earliestStart ?? undefined,
    end: m.latestEnd ?? undefined,
    off: m.daysOff.length > 0 ? sortDays(m.daysOff).join(",") : undefined,
    seats: m.openSeatsOnly ? 1 : undefined,
    walk: m.enoughTravelTime ? undefined : 0,
    blocks: m.respectBlocks ? undefined : 0,
    minCredits: m.credits.min ?? undefined,
    maxCredits: m.credits.max ?? undefined,
  };
}

/** The chips validated params ask for; a missing param is its default. */
export function chipsFromParams(params: ChipParams): GenerateChips {
  return {
    rankBy:
      params.prefer === undefined ? DEFAULT_RANK_BY : preferFrom(params.prefer),
    mustHaves: {
      earliestStart: params.start ?? null,
      latestEnd: params.end ?? null,
      // The schema checked each day.
      daysOff: sortDays(listItems(params.off) as Day[]),
      enoughTravelTime: params.walk !== 0,
      openSeatsOnly: params.seats === 1,
      respectBlocks: params.blocks !== 0,
      credits: {
        min: params.minCredits ?? null,
        max: params.maxCredits ?? null,
      },
    },
  };
}

/** Two forms ask for the same plans in the same order. */
export function sameChips(a: GenerateChips, b: GenerateChips): boolean {
  return JSON.stringify(chipParams(a)) === JSON.stringify(chipParams(b));
}
