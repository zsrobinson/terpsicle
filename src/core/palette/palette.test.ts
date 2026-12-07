import { describe, expect, it } from "vitest";
import {
  courseSeats,
  courseSeatsWords,
  matchNames,
  matchPages,
  namedCourse,
  seatsByCourse,
  seatsWords,
} from "./palette";

describe("seatsByCourse", () => {
  const seats = {
    "CMSC131-0201": [0, 30, 4, null],
    "CMSC131-0101": [3, 30, 0, null],
    "MATH140-0111": [12, 25, null, null],
  } as const;

  it("groups sections by course, in section order", () => {
    const map = seatsByCourse(seats as never);
    expect(map.get("CMSC131")?.map((s) => s.section)).toEqual(["0101", "0201"]);
  });

  it("adds a course's open seats", () => {
    const map = seatsByCourse(seats as never);
    expect(courseSeats(map, "CMSC131")).toEqual({ open: 3, sections: 2 });
    expect(courseSeats(map, "ENGL101")).toBeNull();
  });

  it("is built once per file", () => {
    expect(seatsByCourse(seats as never)).toBe(seatsByCourse(seats as never));
  });
});

describe("seat words", () => {
  it("says full, one seat and many", () => {
    expect(seatsWords(0)).toBe("Full");
    expect(seatsWords(1)).toBe("1 open seat");
    expect(courseSeatsWords({ open: 12, sections: 4 })).toBe(
      "12 open seats · 4 sections",
    );
    expect(courseSeatsWords({ open: 0, sections: 1 })).toBe("Full · 1 section");
  });
});

describe("namedCourse", () => {
  it("reads a code as people type it", () => {
    expect(namedCourse("cmsc 131")).toBe("CMSC131");
    expect(namedCourse(" CMSC351H ")).toBe("CMSC351H");
    expect(namedCourse("cmsc")).toBeNull();
    expect(namedCourse("intro psych")).toBeNull();
  });
});

describe("matchNames", () => {
  const people = [
    "David Mount",
    "Mount Everest",
    "Clyde Kruskal",
    "Ilchul Yoon",
  ];

  it("needs every word as a prefix, accents ignored", () => {
    expect(matchNames("mou", people, (p) => p, 5)).toEqual([
      "Mount Everest",
      "David Mount",
    ]);
    expect(matchNames("dav mou", people, (p) => p, 5)).toEqual(["David Mount"]);
    expect(matchNames("ilchül", people, (p) => p, 5)).toEqual(["Ilchul Yoon"]);
  });

  it("finds nothing for nothing typed, and stops at the limit", () => {
    expect(matchNames("  ", people, (p) => p, 5)).toEqual([]);
    expect(matchNames("m", people, (p) => p, 1)).toHaveLength(1);
  });
});

describe("matchPages", () => {
  it("finds pages by their name and other words", () => {
    expect(matchPages("sett", 4)[0]?.to).toBe("/settings");
    expect(matchPages("alerts", 4).map((p) => p.to)).toEqual([
      "/settings/notifications",
    ]);
    expect(matchPages("gen", 4)[0]?.to).toBe("/schedule/generate");
  });
});
