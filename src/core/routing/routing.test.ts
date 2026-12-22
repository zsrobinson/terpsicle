import { describe, expect, it } from "vitest";
import {
  aBlock,
  aFourYear,
  aFourYearEntry,
  aPlan,
  aPlanCourse,
  aSavedCourse,
} from "~/fixtures";
import {
  hasOwnWork,
  isAdminPath,
  type SavedWork,
  shouldSkipMarketing,
  wantsToStay,
} from "./routing";

describe("isAdminPath", () => {
  it("covers /admin and everything under it, nothing else", () => {
    expect(isAdminPath("/admin")).toBe(true);
    expect(isAdminPath("/admin/")).toBe(true);
    expect(isAdminPath("/admin/decisions")).toBe(true);
    expect(isAdminPath("/administration")).toBe(false);
    expect(isAdminPath("/api/admin/health")).toBe(false);
    expect(isAdminPath("/")).toBe(false);
  });
});

describe("wantsToStay", () => {
  it("reads ?stay with or without a value", () => {
    expect(wantsToStay("?stay")).toBe(true);
    expect(wantsToStay("?utm_source=x&stay=1")).toBe(true);
    expect(wantsToStay("")).toBe(false);
    expect(wantsToStay("?stayed=1")).toBe(false);
  });
});

describe("hasOwnWork", () => {
  const nothing: SavedWork = { plans: [], blocks: [], fourYear: [] };
  const empty = aPlan({ courses: [] });

  it("isn't the empty schedule or four-year plan the app makes", () => {
    expect(hasOwnWork(nothing)).toBe(false);
    expect(hasOwnWork({ ...nothing, plans: [empty] })).toBe(false);
    // Opening Schedule on another term makes that term one too.
    expect(
      hasOwnWork({
        ...nothing,
        plans: [empty, aPlan({ id: "plan_b", termId: "202512", courses: [] })],
        fourYear: [aFourYear()],
      }),
    ).toBe(false);
  });

  it("is a course, placed or saved for later", () => {
    for (const course of [aPlanCourse(), aSavedCourse()])
      expect(
        hasOwnWork({ ...nothing, plans: [{ ...empty, courses: [course] }] }),
      ).toBe(true);
  });

  it("is a time block, or a second schedule in a term", () => {
    expect(hasOwnWork({ ...nothing, plans: [empty], blocks: [aBlock()] })).toBe(
      true,
    );
    expect(
      hasOwnWork({ ...nothing, plans: [empty, { ...empty, id: "plan_b" }] }),
    ).toBe(true);
  });

  it("is a four-year plan with something in it", () => {
    expect(
      hasOwnWork({
        ...nothing,
        fourYear: [aFourYear({ entries: [aFourYearEntry()] })],
      }),
    ).toBe(true);
  });

  it("reads rows from before a field existed", () => {
    expect(hasOwnWork({ ...nothing, plans: [{}], fourYear: [{}] })).toBe(false);
  });
});

describe("shouldSkipMarketing", () => {
  const nobody = {
    byHistory: false,
    hasSessionCookie: false,
    returningFlag: false,
    ownWork: false,
  };

  it("shows the marketing page to a first visit", () => {
    expect(shouldSkipMarketing({ ...nobody, ownWork: null })).toBe(false);
    expect(shouldSkipMarketing(nobody)).toBe(false);
  });

  it.each([
    { hasSessionCookie: true },
    { returningFlag: true },
    { ownWork: true },
  ])("skips it for %o, unless Back or Forward led there", (signal) => {
    expect(shouldSkipMarketing({ ...nobody, ...signal })).toBe(true);
    expect(shouldSkipMarketing({ ...nobody, ...signal, byHistory: true })).toBe(
      false,
    );
  });
});
