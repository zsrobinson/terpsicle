import { describe, expect, it } from "vitest";
import {
  feedItemKind,
  matchFeedCourse,
  pickFeedCourse,
  splitFeedTitle,
} from "./feed";

describe("splitFeedTitle", () => {
  it("takes the last bracket as the course label", () => {
    expect(
      splitFeedTitle(
        "Project 2 [CMSC216-0103: Introduction to Computer Systems]",
      ),
    ).toEqual({
      title: "Project 2",
      courseLabel: "CMSC216-0103: Introduction to Computer Systems",
    });
    expect(splitFeedTitle("Office hours [moved] [CMSC216-0103: X]")).toEqual({
      title: "Office hours [moved]",
      courseLabel: "CMSC216-0103: X",
    });
  });

  it("has no label without a bracket at the end", () => {
    expect(splitFeedTitle(" Study group ")).toEqual({
      title: "Study group",
      courseLabel: null,
    });
    expect(splitFeedTitle("[draft] Essay")).toEqual({
      title: "[draft] Essay",
      courseLabel: null,
    });
    expect(splitFeedTitle("Essay []")).toEqual({
      title: "Essay []",
      courseLabel: null,
    });
  });

  it("keeps the whole summary as the title when the bracket is all there is", () => {
    expect(splitFeedTitle("[CMSC216-0103: X]")).toEqual({
      title: "[CMSC216-0103: X]",
      courseLabel: "CMSC216-0103: X",
    });
  });
});

describe("matchFeedCourse", () => {
  it("reads a code and its section", () => {
    expect(
      matchFeedCourse("CMSC216-0103: Introduction to Computer Systems"),
    ).toEqual([{ code: "CMSC216", sectionCode: "0103" }]);
    expect(matchFeedCourse("CMSC389N-FC01: Special Topics")).toEqual([
      { code: "CMSC389N", sectionCode: "FC01" },
    ]);
  });

  it("reads every code once, in order", () => {
    expect(matchFeedCourse("CMSC216/ENEE222-0101: X")).toEqual([
      { code: "CMSC216", sectionCode: null },
      { code: "ENEE222", sectionCode: "0101" },
    ]);
    expect(matchFeedCourse("MATH240-0101, MATH240-0201: X")).toEqual([
      { code: "MATH240", sectionCode: "0101" },
    ]);
  });

  it("finds nothing in a label without a code, or in no label", () => {
    expect(matchFeedCourse("Sam Testudo")).toEqual([]);
    expect(matchFeedCourse("XCMSC216 and CMSC2160")).toEqual([]);
    expect(matchFeedCourse(null)).toEqual([]);
  });
});

describe("pickFeedCourse", () => {
  it("prefers a code in the person's plan, then the first code", () => {
    expect(pickFeedCourse(["CMSC216", "ENEE222"], ["ENEE222"])).toBe("ENEE222");
    expect(pickFeedCourse(["CMSC216", "ENEE222"], new Set(["MATH240"]))).toBe(
      "CMSC216",
    );
    expect(pickFeedCourse([], ["CMSC216"])).toBeNull();
  });
});

describe("feedItemKind", () => {
  it("believes Canvas's UID", () => {
    expect(feedItemKind("event-assignment-1", "Office hours")).toEqual({
      kind: "assignment",
      from: "uid",
    });
    expect(feedItemKind("event-calendar-event-1", "Homework help")).toEqual({
      kind: "event",
      from: "uid",
    });
  });

  it("guesses from the title otherwise, and says so", () => {
    expect(feedItemKind("x@y", "HW 3")).toEqual({
      kind: "assignment",
      from: "title",
    });
    expect(feedItemKind("x@y", "Midterm 2")).toEqual({
      kind: "event",
      from: "title",
    });
  });
});
