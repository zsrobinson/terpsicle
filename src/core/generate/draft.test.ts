import { describe, expect, it } from "vitest";
import { aPlanCourse, aSavedCourse } from "~/fixtures";
import {
  DEFAULT_MUST_HAVES,
  GenItemSchema,
  MAX_WILDCARD_COUNT,
} from "../schema";
import {
  activeMustHaves,
  addWildcard,
  draftCourseCodes,
  moreFiltersChanged,
  planCourseItems,
  relaxDraft,
  removeWildcard,
  requestItems,
  sameEntries,
  withFourYearColumn,
} from "./draft";

describe("requestItems", () => {
  it("turns half-built pick groups into valid items", () => {
    const items = requestItems([
      { kind: "course", courseCode: "CMSC351", required: true },
      { kind: "pick", id: "a", count: 1, courses: [] },
      {
        kind: "pick",
        id: "b",
        count: 2,
        courses: [{ courseCode: "MUSC130", sections: ["0201"] }],
      },
      {
        kind: "pick",
        id: "c",
        count: 3,
        courses: [{ courseCode: "PHIL140" }, { courseCode: "ENGL393" }],
      },
    ]);
    expect(items).toEqual([
      { kind: "course", courseCode: "CMSC351", required: true },
      {
        kind: "course",
        courseCode: "MUSC130",
        sections: ["0201"],
        required: true,
      },
      {
        kind: "pick",
        id: "c",
        count: 2,
        courses: [{ courseCode: "PHIL140" }, { courseCode: "ENGL393" }],
      },
    ]);
    for (const item of items)
      expect(GenItemSchema.safeParse(item).success).toBe(true);
  });
});

describe("draftCourseCodes", () => {
  it("lists each course once, first mention first", () => {
    expect(
      draftCourseCodes([
        { kind: "course", courseCode: "CMSC351", required: true },
        {
          kind: "pick",
          id: "a",
          count: 1,
          courses: [{ courseCode: "MUSC130" }, { courseCode: "CMSC351" }],
        },
      ]),
    ).toEqual(["CMSC351", "MUSC130"]);
  });
});

describe("activeMustHaves", () => {
  it("names only what narrows the search", () => {
    expect(activeMustHaves(DEFAULT_MUST_HAVES, false)).toEqual([
      "enough-travel-time",
    ]);
    expect(
      activeMustHaves(
        {
          earliestStart: 600,
          latestEnd: 1020,
          daysOff: ["F"],
          enoughTravelTime: false,
          openSeatsOnly: true,
          respectBlocks: true,
          credits: { min: 12, max: null },
        },
        true,
      ),
    ).toEqual([
      "earliest-start",
      "latest-end",
      "days-off",
      "open-seats-only",
      "respect-blocks",
      "credits",
    ]);
  });
});

describe("relaxDraft", () => {
  it("applies a relaxation to the form, leaving pick groups alone", () => {
    const pick = { kind: "pick" as const, id: "g", count: 1, courses: [] };
    const draft = {
      items: [
        {
          kind: "course" as const,
          courseCode: "CMSC351",
          required: true,
          sections: ["0101"],
        },
        pick,
      ],
      mustHaves: { ...DEFAULT_MUST_HAVES, earliestStart: 600 },
      rankBy: { preset: "compact" as const },
    };
    expect(
      relaxDraft(draft, {
        mustHaves: { earliestStart: null },
        makeOptional: "CMSC351",
        allowAllSections: "CMSC351",
      }),
    ).toEqual({
      ...draft,
      items: [{ kind: "course", courseCode: "CMSC351", required: false }, pick],
      mustHaves: DEFAULT_MUST_HAVES,
    });
  });
});

describe("wildcards in the form", () => {
  const cmsc4xx = { kind: "pattern" as const, pattern: "CMSC4XX" };
  const dshs = { kind: "gen-ed" as const, code: "DSHS" };

  it("adds a wildcard, and asks for one more course when it's added again", () => {
    const one = addWildcard([], cmsc4xx);
    expect(one).toEqual([
      { kind: "wildcard", wildcard: cmsc4xx, required: true, count: 1 },
    ]);
    const two = addWildcard(addWildcard(one, dshs), cmsc4xx);
    expect(two).toEqual([
      { kind: "wildcard", wildcard: cmsc4xx, required: true, count: 2 },
      { kind: "wildcard", wildcard: dshs, required: true, count: 1 },
    ]);
    let many = two;
    for (let i = 0; i < 10; i++) many = addWildcard(many, cmsc4xx);
    expect(many[0]).toMatchObject({ count: MAX_WILDCARD_COUNT });
    // Wildcards pass to the request as they are, and aren't courses.
    expect(requestItems(two)).toEqual(two);
    expect(draftCourseCodes(two)).toEqual([]);
  });

  it("removes a wildcard one course at a time", () => {
    const two = addWildcard(addWildcard([], cmsc4xx), cmsc4xx);
    const one = removeWildcard(two, cmsc4xx);
    expect(one).toEqual([
      { kind: "wildcard", wildcard: cmsc4xx, required: true, count: 1 },
    ]);
    expect(removeWildcard(one, cmsc4xx)).toEqual([]);
    expect(removeWildcard(one, dshs)).toEqual(one);
  });

  it("makes a wildcard optional when a relaxation says so", () => {
    const draft = {
      items: addWildcard(addWildcard([], cmsc4xx), dshs),
      mustHaves: DEFAULT_MUST_HAVES,
      rankBy: { preset: "compact" as const },
    };
    expect(
      relaxDraft(draft, { makeWildcardOptional: "gen-ed:DSHS" }).items,
    ).toEqual([
      { kind: "wildcard", wildcard: cmsc4xx, required: true, count: 1 },
      { kind: "wildcard", wildcard: dshs, required: false, count: 1 },
    ]);
  });
});

describe("planCourseItems", () => {
  it("makes placed courses required and bookmarked ones optional", () => {
    expect(
      planCourseItems([
        aPlanCourse({ courseCode: "CMSC351", sectionCode: "0101" }),
        aSavedCourse("MUSC130"),
      ]),
    ).toEqual([
      { kind: "course", courseCode: "CMSC351", required: true },
      { kind: "course", courseCode: "MUSC130", required: false },
    ]);
  });
});

describe("withFourYearColumn", () => {
  const dshs = { kind: "gen-ed" as const, code: "DSHS" };
  const cmsc4 = { kind: "pattern" as const, pattern: "CMSC4XX" };

  it("adds the semester's courses required and its placeholders as wildcards", () => {
    expect(
      withFourYearColumn([], {
        courses: ["CMSC351", "MATH240"],
        placeholders: [dshs, cmsc4, dshs],
      }),
    ).toEqual([
      { kind: "course", courseCode: "CMSC351", required: true },
      { kind: "course", courseCode: "MATH240", required: true },
      { kind: "wildcard", wildcard: dshs, required: true, count: 2 },
      { kind: "wildcard", wildcard: cmsc4, required: true, count: 1 },
    ]);
  });

  it("keeps what's there and asks for nothing twice", () => {
    const items = [
      { kind: "course" as const, courseCode: "CMSC351", required: false },
      { kind: "wildcard" as const, wildcard: dshs, required: false, count: 1 },
    ];
    const next = withFourYearColumn(items, {
      courses: ["CMSC351", "ENGL393"],
      placeholders: [dshs],
    });
    expect(next).toEqual([
      ...items,
      { kind: "course", courseCode: "ENGL393", required: true },
    ]);
    // Again: nothing more.
    expect(
      withFourYearColumn(next, {
        courses: ["CMSC351", "ENGL393"],
        placeholders: [dshs],
      }),
    ).toEqual(next);
  });
});

describe("sameEntries", () => {
  const list = withFourYearColumn(
    [
      { kind: "course", courseCode: "CMSC351", required: true },
      { kind: "course", courseCode: "MUSC130", required: false },
    ],
    { courses: [], placeholders: [{ kind: "pattern", pattern: "CMSC4XX" }] },
  );

  it("is the courses listed, whatever their order or what each asks", () => {
    expect(sameEntries(list, [...list].reverse())).toBe(true);
    expect(
      sameEntries(
        list,
        list.map((i) =>
          i.kind === "pick" ? i : { ...i, required: !i.required },
        ),
      ),
    ).toBe(true);
  });

  it("isn't a list with one more, one fewer, or another in its place", () => {
    expect(sameEntries(list, list.slice(1))).toBe(false);
    expect(sameEntries(list.slice(0, 2), list)).toBe(false);
    expect(
      sameEntries(list, [
        ...list.slice(1),
        { kind: "course", courseCode: "CMSC330", required: true },
      ]),
    ).toBe(false);
    expect(
      sameEntries(list, [
        ...list,
        { kind: "pick", id: "a", count: 1, courses: [] },
      ]),
    ).toBe(false);
  });
});

describe("moreFiltersChanged", () => {
  it("is empty at the defaults", () => {
    expect(moreFiltersChanged(DEFAULT_MUST_HAVES, true)).toEqual([]);
  });

  it("names the hidden filters that moved, and only those", () => {
    expect(
      moreFiltersChanged(
        {
          ...DEFAULT_MUST_HAVES,
          // Shown filters don't count.
          earliestStart: 600,
          openSeatsOnly: true,
          latestEnd: 17 * 60,
          credits: { min: 12, max: null },
          enoughTravelTime: false,
          respectBlocks: false,
        },
        true,
      ),
    ).toEqual([
      "latest-end",
      "credits",
      "enough-travel-time",
      "respect-blocks",
    ]);
  });

  it("leaves blocks out when the term has none", () => {
    expect(
      moreFiltersChanged(
        { ...DEFAULT_MUST_HAVES, respectBlocks: false },
        false,
      ),
    ).toEqual([]);
  });
});
