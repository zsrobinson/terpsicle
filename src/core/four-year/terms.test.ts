import { describe, expect, it } from "vitest";
import {
  aFourYear,
  aFourYearEntry,
  anUnpublishedCalendar,
  aPublishedCalendar,
} from "~/fixtures";
import { statusResolver, termSpan, termStatus } from "./status";
import {
  academicYearLabel,
  academicYearOf,
  betweenTerms,
  compareFourYearTerms,
  defaultFirstTerm,
  defaultTargetTerm,
  entriesInTerm,
  firstSemesterOf,
  firstTermChoices,
  fourYearColumns,
  fourYearTermLabel,
  fourYearTermShortLabel,
  isSemester,
  latestTermOf,
  nextSemester,
  previousSemester,
  semesterCounts,
  semesterIds,
  yearsOf,
} from "./terms";

describe("columns", () => {
  it("sorts Before UMD first, then by date", () => {
    expect(
      ["202701", "before", "202612", "202608"].sort(compareFourYearTerms),
    ).toEqual(["before", "202608", "202612", "202701"]);
    expect(compareFourYearTerms("before", "before")).toBe(0);
  });

  it("steps through fall and spring only", () => {
    expect(nextSemester("202608")).toBe("202701");
    expect(nextSemester("202701")).toBe("202708");
    expect(nextSemester("202705")).toBe("202708");
    expect(nextSemester("202612")).toBe("202701");
    expect(previousSemester("202701")).toBe("202608");
    expect(previousSemester("202608")).toBe("202601");
    expect(previousSemester("202705")).toBe("202701");
    expect(previousSemester("202612")).toBe("202608");
    expect(isSemester("202705")).toBe(false);
    expect(isSemester("before")).toBe(false);
  });

  it("shows eight semesters from the first, starting at a fall or a spring", () => {
    expect(semesterIds("202608")).toEqual([
      "202608",
      "202701",
      "202708",
      "202801",
      "202808",
      "202901",
      "202908",
      "203001",
    ]);
    expect(semesterIds("202701", 2)).toEqual(["202701", "202708"]);
    expect(semesterIds("202705", 1)).toEqual(["202708"]);
  });

  it("adds summers, winters and later terms that have a course", () => {
    const doc = aFourYear({
      entries: [
        aFourYearEntry({ id: "entry_summer", term: "202705" }),
        aFourYearEntry({ id: "entry_late", term: "203008" }),
      ],
    });
    const columns = fourYearColumns(doc);
    expect(columns[0]).toBe("before");
    expect(columns).toContain("202705");
    expect(columns.at(-1)).toBe("203008");
    expect(columns).toHaveLength(11);
    expect(entriesInTerm(doc, "202705").map((e) => e.id)).toEqual([
      "entry_summer",
    ]);
  });

  it("names columns", () => {
    expect(fourYearTermLabel("before")).toBe("Before UMD");
    expect(fourYearTermLabel("202608")).toBe("Fall 2026");
  });

  it("finds the first fall or spring", () => {
    expect(firstSemesterOf(["before", "202705", "202801", "202708"])).toBe(
      "202708",
    );
    expect(firstSemesterOf(["before", "202705"])).toBeNull();
  });
});

describe("termStatus", () => {
  const calendars = [aPublishedCalendar()]; // Spring 2027: Jan 27 – May 11

  it("is always done before UMD", () => {
    expect(termStatus("before", "2020-01-01", calendars)).toBe("done");
  });

  it("follows the published calendar, with 14 days for finals and grades", () => {
    expect(termStatus("202701", "2027-01-26", calendars)).toBe("planned");
    expect(termStatus("202701", "2027-01-27", calendars)).toBe("in-progress");
    expect(termStatus("202701", "2027-05-25", calendars)).toBe("in-progress");
    expect(termStatus("202701", "2027-05-26", calendars)).toBe("done");
  });

  it("falls back to the season's months when the calendar isn't published", () => {
    const none = [anUnpublishedCalendar({ termId: "202608" })];
    expect(termStatus("202608", "2026-08-20", none)).toBe("planned");
    expect(termStatus("202608", "2026-10-01", none)).toBe("in-progress");
    expect(termStatus("202608", "2027-01-02", none)).toBe("done");
    expect(termStatus("202705", "2027-07-01", [])).toBe("in-progress");
  });

  it("runs winter in the January after its id's year", () => {
    expect(termSpan("202612", [])).toEqual({
      start: "2027-01-01",
      end: "2027-01-24",
    });
    expect(termStatus("202612", "2027-01-10", [])).toBe("in-progress");
    expect(termStatus("202612", "2026-12-20", [])).toBe("planned");
  });

  it("remembers answers per term", () => {
    const statusOf = statusResolver("2026-10-01", []);
    expect(statusOf("202608")).toBe("in-progress");
    expect(statusOf("202608")).toBe("in-progress");
    expect(statusOf("202701")).toBe("planned");
    expect(statusOf("202601")).toBe("done");
  });
});

describe("labels and defaults", () => {
  it("names terms for the phone's strip, seasons whole", () => {
    expect(fourYearTermShortLabel("before")).toBe("Before UMD");
    expect(fourYearTermShortLabel("202608")).toBe("Fall 2026");
    expect(fourYearTermShortLabel("202612")).toBe("Winter 2027");
    expect(fourYearTermShortLabel("202705")).toBe("Summer 2027");
  });

  it("groups a fall with the winter, spring and summer after it", () => {
    expect(
      ["202608", "202612", "202701", "202705", "202708"].map(academicYearOf),
    ).toEqual([2026, 2026, 2026, 2026, 2027]);
    expect(academicYearLabel(2026)).toBe("2026–27");
    expect(academicYearLabel(2099)).toBe("2099–00");
  });

  it("starts a new plan at this school year's fall, or the coming one from May", () => {
    expect(defaultFirstTerm("2026-09-25")).toBe("202608");
    expect(defaultFirstTerm("2027-02-01")).toBe("202608");
    expect(defaultFirstTerm("2027-05-20")).toBe("202708");
  });

  it("offers falls and springs back six years, newest first", () => {
    const choices = firstTermChoices("2026-09-25");
    expect(choices[0]).toBe("202608");
    expect(choices[1]).toBe("202601");
    expect(choices.at(-1)).toBe("202008");
    expect(choices).toHaveLength(13);
  });

  it("adds to the semester in progress, else the first planned one", () => {
    const columns = fourYearColumns(aFourYear());
    const statusOf = statusResolver("2026-09-25", []);
    expect(defaultTargetTerm(columns, statusOf)).toBe("202608");
    expect(defaultTargetTerm(columns, statusResolver("2027-01-10", []))).toBe(
      "202701",
    );
    expect(defaultTargetTerm(columns, statusResolver("2035-01-01", []))).toBe(
      "203001",
    );
  });
});

describe("latestTermOf", () => {
  it("is the latest term the entries are in, for a phone's strip after an import", () => {
    expect(
      latestTermOf([
        aFourYearEntry({ term: "202408" }),
        aFourYearEntry({ term: "202501" }),
        aFourYearEntry({ term: "before" }),
        aFourYearEntry({ term: "202412" }),
      ]),
    ).toBe("202501");
  });

  it("is Before UMD when that's all there is, and null for nothing", () => {
    expect(latestTermOf([aFourYearEntry({ term: "before" })])).toBe("before");
    expect(latestTermOf([])).toBeNull();
  });
});

describe("the grid's years", () => {
  const columns = fourYearColumns(aFourYear({ firstTermId: "202608" }));

  it("offers the winter and summer between each pair of semesters, not after the last", () => {
    const between = betweenTerms(columns);
    expect(between[0]).toBe("202612");
    expect(between[1]).toBe("202705");
    expect(between).toHaveLength(7);
    // Spring 2030 is the last semester: no summer after it.
    expect(between).not.toContain("203005");
  });

  it("leaves out one that's already a column", () => {
    expect(betweenTerms([...columns, "202612"])).not.toContain("202612");
    expect(betweenTerms(["before"])).toEqual([]);
  });

  it("rows the terms by school year, a winter or summer with its year", () => {
    const rows = yearsOf([...columns, "202705"]);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toEqual({
      year: 2026,
      terms: ["202608", "202701", "202705"],
    });
  });

  it("shows the term Search is adding to, though it's empty", () => {
    expect(yearsOf(columns, "202612")[0]?.terms).toEqual([
      "202608",
      "202612",
      "202701",
    ]);
    expect(yearsOf(columns, "before")[0]?.terms).toEqual(["202608", "202701"]);
  });
});

describe("semesterCounts", () => {
  const entry = (id: string, term: string) => aFourYearEntry({ id, term });

  it("counts Before UMD, then each fall and spring in order", () => {
    const doc = aFourYear({
      firstTermId: "202608",
      entries: [
        entry("a", "before"),
        entry("b", "before"),
        entry("c", "202608"),
        entry("d", "202701"),
        entry("e", "202701"),
      ],
    });
    expect(semesterCounts(doc)).toEqual({
      before: 2,
      courses: [1, 2, 0, 0, 0, 0, 0, 0],
    });
  });

  it("stops at a year that isn't a fall and a spring", () => {
    const winter = aFourYear({
      firstTermId: "202608",
      entries: [entry("a", "202608"), entry("b", "202712")],
    });
    expect(semesterCounts(winter)).toEqual({ before: 0, courses: [1, 0] });
    const spring = aFourYear({ firstTermId: "202701", entries: [] });
    expect(semesterCounts(spring).courses).toEqual([]);
  });
});
