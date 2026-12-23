import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  AcademicCalendarSchema,
  calendarKey,
  SCHEMA_VERSIONS,
  TERMS_KEY,
} from "~/core/schema";
import { createMemoryBlobStore } from "./blob-store";
import {
  CalendarFormatError,
  parseCalendar,
  runCalendar,
  termCalendar,
} from "./calendar";
import { createHttpClient } from "./http";
import { readJson, silentLogger } from "./publish";

const read = (path: string) =>
  readFileSync(
    new URL(`./__fixtures__/provost/${path}`, import.meta.url),
    "utf8",
  );

describe("provost calendar", () => {
  const current = parseCalendar(read("calendar.md"));
  const archived = parseCalendar(read("calendar-archived.html"));

  it("finds every season of the three published years", () => {
    expect([...current.keys()].sort()).toEqual([
      "2026:fall",
      "2026:spring",
      "2026:summer",
      "2026:winter",
      "2027:fall",
      "2027:spring",
      "2027:summer",
      "2027:winter",
      "2028:fall",
      "2028:spring",
      "2028:summer",
      "2028:winter",
    ]);
  });

  it("builds fall with its breaks", () => {
    expect(termCalendar(current, "202608")).toEqual({
      classesStart: "2026-08-31",
      classesEnd: "2026-12-11",
      noClasses: [
        { name: "Labor Day", start: "2026-09-07", end: "2026-09-07" },
        { name: "Fall Break", start: "2026-10-12", end: "2026-10-13" },
        { name: "Thanksgiving Recess", start: "2026-11-25", end: "2026-11-29" },
      ],
    });
  });

  it("puts winter and spring dates in the next calendar year", () => {
    expect(termCalendar(current, "202612")).toEqual({
      classesStart: "2027-01-04",
      classesEnd: "2027-01-22",
      noClasses: [
        {
          name: "Dr. Martin Luther King Holiday",
          start: "2027-01-18",
          end: "2027-01-18",
        },
      ],
    });
    expect(termCalendar(current, "202701")).toEqual({
      classesStart: "2027-01-27",
      classesEnd: "2027-05-11",
      noClasses: [
        { name: "Spring Break", start: "2027-03-14", end: "2027-03-21" },
      ],
    });
  });

  it("spans both summer sessions", () => {
    const summer = termCalendar(current, "202705");
    expect(summer?.classesStart).toBe("2027-06-01");
    expect(summer?.classesEnd).toBe("2027-08-20");
    expect(summer?.noClasses.map((n) => n.name)).toEqual([
      "Juneteenth Holiday",
      "Independence Day Holiday",
    ]);
  });

  it("reads older years from the archived page, including a break across New Year", () => {
    expect(termCalendar(archived, "202605")?.classesStart).toBe("2026-06-01");
    const events = archived.get("2025:winter") ?? [];
    expect(events).toContainEqual({
      name: "Winter Break",
      start: "2025-12-25",
      end: "2026-01-01",
    });
  });

  it("returns null for unpublished terms", () => {
    expect(termCalendar(current, "203008")).toBeNull();
  });

  it("rejects dates whose weekday disagrees with the inferred year", () => {
    const bad =
      "Fall 2026 - Summer 2027 Events for the Fall Season Fall Date Event First Day of Classes Date August 31st (Tuesday)";
    expect(() => parseCalendar(bad)).toThrow(CalendarFormatError);
  });
});

describe("calendar job", () => {
  it("keeps a published calendar when the archived page can't be read", async () => {
    const at = "2026-12-14T06:23:00.000Z";
    const term = (id: string, name: string, season: string, year: number) => ({
      id,
      name,
      season,
      year,
      status: "archived",
      firstSeen: at,
      lastSeen: at,
    });
    const store = createMemoryBlobStore({
      [TERMS_KEY]: JSON.stringify({
        schemaVersion: SCHEMA_VERSIONS.catalog,
        generatedAt: at,
        terms: [
          term("203008", "Fall 2030", "fall", 2030),
          term("202605", "Summer 2026", "summer", 2026),
        ],
      }),
    });
    let archiveDown = false;
    const run = (now: string) =>
      runCalendar({
        http: createHttpClient({
          fetch: async (url) =>
            String(url).endsWith("/archived")
              ? archiveDown
                ? new Response("Not found", { status: 404 })
                : new Response(read("calendar-archived.html"))
              : new Response(read("calendar.md")),
          sleep: async () => {},
        }),
        store,
        now: new Date(now),
        log: silentLogger,
      });
    const calendar = (id: string) =>
      readJson(store, calendarKey(id), AcademicCalendarSchema);

    await run(at);
    const published = await calendar("202605");
    expect(published?.status).toBe("published");

    archiveDown = true;
    const result = await run("2026-12-21T06:23:00.000Z");
    expect(result.errors).toHaveLength(1);
    expect(await calendar("202605")).toEqual(published);
    // One that never was published still says so, freshly.
    expect(await calendar("203008")).toMatchObject({
      status: "not-published",
      fetchedAt: "2026-12-21T06:23:00.000Z",
    });
  });
});
