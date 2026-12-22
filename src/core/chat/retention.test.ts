import { describe, expect, it } from "vitest";
import { anUnpublishedCalendar, aPublishedCalendar, aTerm } from "~/fixtures";
import { chatWritableOn } from "../catalog/term-tag";
import { newYorkClock } from "../todo/list";
import { chatRetention } from "./retention";

const NOW = Date.parse("2027-06-01T12:00:00.000Z");

describe("chatRetention", () => {
  it("turns rooms read-only after the 10th day past the last day of classes", () => {
    // Classes end Tuesday May 11, 2027: writable through May 21 in College
    // Park (EDT), deleted 60 days later.
    const r = chatRetention(aPublishedCalendar(), aTerm(), NOW);
    expect(r && new Date(r.readOnlyAt).toISOString()).toBe(
      "2027-05-22T04:00:00.000Z",
    );
    expect(r && new Date(r.deleteAt).toISOString()).toBe(
      "2027-07-21T04:00:00.000Z",
    );
  });

  it("uses EST in the fall", () => {
    const r = chatRetention(
      aPublishedCalendar({ classesEnd: "2026-12-10" }),
      aTerm(),
      NOW,
    );
    expect(r && new Date(r.readOnlyAt).toISOString()).toBe(
      "2026-12-21T05:00:00.000Z",
    );
  });

  it("goes read-only now for an archived term with no calendar", () => {
    expect(
      chatRetention(
        anUnpublishedCalendar(),
        aTerm({ status: "archived" }),
        NOW,
      ),
    ).toEqual({ readOnlyAt: NOW, deleteAt: NOW + 60 * 86_400_000 });
    expect(
      chatRetention(null, aTerm({ status: "archived" }), NOW)?.readOnlyAt,
    ).toBe(NOW);
  });

  it("waits while neither is known", () => {
    expect(chatRetention(anUnpublishedCalendar(), aTerm(), NOW)).toBeNull();
    expect(chatRetention(null, null, NOW)).toBeNull();
  });
});

describe("chatWritableOn", () => {
  // Fall 2026's classes end Friday December 11.
  const fall = aPublishedCalendar({
    termId: "202608",
    classesStart: "2026-08-31",
    classesEnd: "2026-12-11",
  });
  const term = aTerm({ id: "202608", name: "Fall 2026", season: "fall" });

  it("is writable through the 10th day after classes, read-only from the 11th", () => {
    const on = (day: string) => chatWritableOn(day, fall, term);
    expect(on("2026-12-11")).toBe(true);
    expect(on("2026-12-21")).toBe(true);
    expect(on("2026-12-22")).toBe(false);
    // Grades' grace (classes end + 14) has nothing to do with it.
    expect(on("2026-12-25")).toBe(false);
  });

  it("turns on the same instant as the object's read-only time", () => {
    const r = chatRetention(fall, term, NOW);
    if (!r) throw new Error("a published calendar has a retention");
    const day = (ms: number) => newYorkClock(ms).date;
    expect(chatWritableOn(day(r.readOnlyAt - 1), fall, term)).toBe(true);
    expect(chatWritableOn(day(r.readOnlyAt), fall, term)).toBe(false);
  });

  it("is read-only for an archived term with no calendar, as the object is", () => {
    const archived = aTerm({ status: "archived" });
    expect(
      chatWritableOn("2027-06-01", anUnpublishedCalendar(), archived),
    ).toBe(false);
    expect(chatWritableOn("2027-06-01", null, archived)).toBe(false);
  });

  it("is writable while neither is known", () => {
    expect(chatWritableOn("2027-06-01", anUnpublishedCalendar(), aTerm())).toBe(
      true,
    );
    expect(chatWritableOn("2027-06-01", null, aTerm())).toBe(true);
  });
});
