import { describe, expect, it } from "vitest";
import { watchLocation } from "./labels";

describe("watchLocation", () => {
  it("opens the section's course details in its term", () => {
    expect(watchLocation("202701", "CMSC351-0101")).toMatchObject({
      to: "/schedule/course/$code",
      params: { code: "CMSC351" },
      search: { term: "202701" },
    });
  });

  it("opens the term's Courses for a key it can't read", () => {
    expect(watchLocation("202701", "nonsense")).toEqual({
      to: "/schedule/courses",
      search: { term: "202701" },
    });
  });
});
