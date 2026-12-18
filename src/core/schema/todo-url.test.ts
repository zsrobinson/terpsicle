import { describe, expect, it } from "vitest";
import { TodoSearchSchema } from "./todo-url";

describe("TodoSearchSchema", () => {
  it("keeps the week, the day and the course", () => {
    const search = {
      date: "2026-09-28",
      day: "2026-09-29",
      course: "Terps Robotics Club",
    };
    expect(TodoSearchSchema.parse(search)).toEqual(search);
  });

  it("takes a course the router read as a number back as text", () => {
    expect(TodoSearchSchema.parse({ course: 351 })).toEqual({ course: "351" });
  });

  it("drops what it can't use, and keeps the rest", () => {
    expect(
      TodoSearchSchema.parse({
        date: "someday",
        day: "2026-09-29",
        course: "x".repeat(301),
        view: "month",
      }),
    ).toEqual({ day: "2026-09-29" });
    expect(TodoSearchSchema.parse({ course: "" })).toEqual({});
  });
});
