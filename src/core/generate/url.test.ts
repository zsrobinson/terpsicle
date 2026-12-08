import { describe, expect, it } from "vitest";
import { DEFAULT_MUST_HAVES, DEFAULT_RANK_BY, type MustHaves } from "../schema";
import { GenerateTabSearchSchema } from "../schema/schedule-url";
import { chipParams, chipsFromParams, sameChips } from "./url";

const chips = (
  mustHaves: Partial<MustHaves> = {},
  rankBy = DEFAULT_RANK_BY,
) => ({ mustHaves: { ...DEFAULT_MUST_HAVES, ...mustHaves }, rankBy });

/** Through the route's schema, as the router reads what it wrote. */
const roundTrip = (c: ReturnType<typeof chips>) =>
  chipsFromParams(
    GenerateTabSearchSchema.parse(JSON.parse(JSON.stringify(chipParams(c)))),
  );

describe("Generate's chips in its URL", () => {
  it("says nothing at the defaults", () => {
    expect(
      Object.values(chipParams(chips())).filter((v) => v !== undefined),
    ).toEqual([]);
    expect(chipsFromParams({})).toEqual(chips());
  });

  it("names each filter and preference that's changed", () => {
    const c = chips(
      {
        earliestStart: 600,
        latestEnd: 1020,
        daysOff: ["M", "F"],
        openSeatsOnly: true,
        enoughTravelTime: false,
        respectBlocks: false,
        credits: { min: 12, max: 16.5 },
      },
      { preset: "best-rated" },
    );
    expect(chipParams(c)).toEqual({
      prefer: "best-rated",
      start: 600,
      end: 1020,
      off: "M,F",
      seats: 1,
      walk: 0,
      blocks: 0,
      minCredits: 12,
      maxCredits: 16.5,
    });
    expect(roundTrip(c)).toEqual(c);
  });

  it("reads a link from before the Select as its one preference", () => {
    // The one counted double wins, then the first listed.
    const parse = (prefer: string) =>
      chipsFromParams(GenerateTabSearchSchema.parse({ prefer })).rankBy;
    expect(parse("compact,best-rated*2")).toEqual({ preset: "best-rated" });
    expect(parse("later-starts,safest-seats")).toEqual({
      preset: "later-starts",
    });
    // Every one off was an even mix: the default now.
    expect(parse("none")).toEqual(DEFAULT_RANK_BY);
    expect(chipParams(chips()).prefer).toBeUndefined();
  });

  it("writes old weights as their heaviest factor", () => {
    const old = chips(
      {},
      {
        preset: "custom",
        weights: {
          compact: 0.5,
          "fewer-days": 0,
          "later-starts": 0,
          "best-rated": 0,
          "higher-gpa": 1,
          "safest-seats": 0,
        },
      },
    );
    expect(chipParams(old).prefer).toBe("higher-gpa");
  });

  it("drops a bad param and keeps the rest", () => {
    const parsed = GenerateTabSearchSchema.parse({
      prefer: "later-starts,sooner",
      start: "tea",
      off: "F",
      maxCredits: 99,
    });
    expect(chipsFromParams(parsed)).toEqual(chips({ daysOff: ["F"] }));
  });

  it("compares chips by what they ask for", () => {
    expect(
      sameChips(chips(), {
        ...chips(),
        rankBy: {
          preset: "custom",
          weights: {
            compact: 0.4,
            "fewer-days": 0,
            "later-starts": 0,
            "best-rated": 0,
            "higher-gpa": 0,
            "safest-seats": 0,
          },
        },
      }),
    ).toBe(true);
    expect(sameChips(chips(), chips({ daysOff: ["F"] }))).toBe(false);
  });
});
