import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type DeptChunk, SCHEMA_VERSIONS, type SeatsFile } from "~/core/schema";
import { buildDeptChunk } from "~/ingest/soc/chunk";
import { parseDepartmentPage } from "~/ingest/soc/parse-department";
import { parseSectionsPage } from "~/ingest/soc/parse-sections";
import { compareDepartment, testudoMeeting } from "./compare";
import { readDepartmentPage, readSectionsPage } from "./testudo";

// The drift check's reading of Testudo against Terpsicle's ingest, on every
// saved real page (src/ingest/__fixtures__/soc): the two parsers share no
// code, so agreeing here means each reads Testudo the same way. Then the
// published side is changed one field at a time, and each change must show.

const SOC = new URL("../../../src/ingest/__fixtures__/soc/", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, SOC), "utf8");

/** Every saved department page that has its sections beside it. */
function savedDepartments(): { term: string; dept: string }[] {
  const out: { term: string; dept: string }[] = [];
  for (const term of readdirSync(SOC).filter((t) => /^\d{6}$/.test(t))) {
    let sections: string[];
    try {
      sections = readdirSync(new URL(`${term}/sections/`, SOC));
    } catch {
      continue;
    }
    for (const file of readdirSync(new URL(`${term}/dept/`, SOC))) {
      if (sections.includes(file))
        out.push({ term, dept: file.replace(/\.html$/, "") });
    }
  }
  return out;
}

function both(term: string, dept: string) {
  const deptHtml = read(`${term}/dept/${dept}.html`);
  const sectionsHtml = read(`${term}/sections/${dept}.html`);
  const built = buildDeptChunk(
    term,
    dept,
    parseDepartmentPage(deptHtml),
    parseSectionsPage(sectionsHtml),
  );
  const seats: SeatsFile = {
    schemaVersion: SCHEMA_VERSIONS.catalog,
    termId: term,
    asOf: null,
    seats: Object.fromEntries(built.seats),
  };
  return {
    chunk: built.chunk,
    seats,
    testudoCourses: readDepartmentPage(deptHtml).courses,
    testudoSections: readSectionsPage(sectionsHtml),
  };
}

function compare(
  term: string,
  dept: string,
  change?: (chunk: DeptChunk, seats: SeatsFile) => void,
) {
  const sides = both(term, dept);
  change?.(sides.chunk, sides.seats);
  return compareDepartment({ term, dept, ...sides });
}

describe("drift comparison on saved Testudo pages", () => {
  const saved = savedDepartments();

  it("finds several saved departments to compare", () => {
    expect(saved.length).toBeGreaterThanOrEqual(10);
  });

  it.each(saved)("agrees with the ingest on $term $dept", ({ term, dept }) => {
    const result = compare(term, dept);
    expect(result.mismatches).toEqual([]);
    expect(result.sections).toBeGreaterThan(0);
  });

  it("catches a changed title, credits and gen-ed", () => {
    const result = compare("202701", "GEOL", (chunk) => {
      const c = chunk.courses.find((x) => x.genEds.length > 0);
      if (!c) throw new Error("no gen-ed course");
      c.title = "Something else";
      c.credits = { min: 1, max: 6 };
      c.genEds = [[{ code: "DSHU" }]];
    });
    expect(result.mismatches.map((m) => m.field).sort()).toEqual([
      "credits",
      "gen_eds",
      "title",
    ]);
  });

  it("catches a moved meeting, a new instructor, a section gone and a course gone", () => {
    const result = compare("202701", "CMSC", (chunk) => {
      const c131 = chunk.courses.find((c) => c.code === "CMSC131");
      const meeting = c131?.sections[0]?.meetings.find((m) => m.timed);
      if (!c131 || !meeting?.timed)
        throw new Error("CMSC131 has no timed meeting");
      meeting.start += 30;
      meeting.end += 30;
      const s1 = c131.sections[1];
      if (s1) s1.instructors = ["Someone Else"];
      c131.sections.pop();
      chunk.courses = chunk.courses.filter((c) => c.code !== "CMSC132");
    });
    const fields = result.mismatches.map(
      (m) =>
        `${m.course} ${m.section ? "section" : ""} ${m.field} ${m.terpsicle}`,
    );
    expect(fields).toContainEqual(
      expect.stringMatching(/^CMSC131 section meetings /),
    );
    expect(fields).toContain("CMSC131 section instructors Someone Else");
    expect(fields).toContainEqual(
      expect.stringMatching(/^CMSC131 section section \(none\)$/),
    );
    expect(fields).toContain("CMSC132  course (none)");
  });

  it("catches seat, waitlist and holdfile counts that differ", () => {
    const result = compare("202608", "HESI", (_chunk, seats) => {
      const [key, tuple] = Object.entries(seats.seats)[0] ?? [];
      if (!key || !tuple) throw new Error("no seats");
      seats.seats[key] = [tuple[0] + 1, tuple[1], (tuple[2] ?? 0) + 2, 7];
    });
    expect(result.mismatches.map((m) => m.field).sort()).toEqual([
      "holdfile",
      "seats",
      "waitlist",
    ]);
  });

  it("catches a dropped date span and changed notes", () => {
    const result = compare("202701", "ANTH", (chunk) => {
      const dated = chunk.courses
        .flatMap((c) => c.sections)
        .find((s) => s.dates && s.notes);
      if (!dated) throw new Error("no dated section with notes");
      delete dated.dates;
      dated.notes = "Different words.";
    });
    expect(result.mismatches.map((m) => m.field).sort()).toEqual([
      "dates",
      "notes",
    ]);
  });
});

describe("a Testudo meeting row in words", () => {
  const row = {
    days: "TuTh",
    start: "2:00pm",
    end: "3:15pm",
    building: "IRB",
    room: "0324",
    type: "",
    elms: false,
    message: "",
  };
  it("reads times, place and kind", () => {
    expect(testudoMeeting(row)).toBe("Tu Th 14:00-15:15 @ IRB 0324 [lecture]");
    expect(testudoMeeting({ ...row, type: "Discussion" })).toBe(
      "Tu Th 14:00-15:15 @ IRB 0324 [discussion]",
    );
    expect(testudoMeeting({ ...row, building: "", room: "ONLINE" })).toBe(
      "Tu Th 14:00-15:15 @ ONLINE [lecture]",
    );
    expect(testudoMeeting({ ...row, days: "TBA", start: "", end: "" })).toBe(
      "no set time @ IRB 0324 [lecture]",
    );
  });
  it("skips a row that's only a message", () => {
    expect(
      testudoMeeting({
        ...row,
        days: "",
        start: "",
        end: "",
        building: "",
        room: "",
        message: "Contact department or instructor for details.",
      }),
    ).toBeNull();
  });
});
