import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parsePrerequisite } from "./prereqs";

// Every saved prerequisite sentence is snapshotted by the golden test in
// src/ingest/course-index.test.ts; these pin the rules one at a time.

describe("parsePrerequisite", () => {
  it("reads no sentence as no prerequisites", () => {
    expect(parsePrerequisite(null)).toEqual({ groups: [], complete: true });
    expect(parsePrerequisite("  ")).toEqual({ groups: [], complete: true });
  });

  it("reads a plain course, and joins a code written with a space", () => {
    expect(parsePrerequisite("CMSC330.")).toEqual({
      groups: [["CMSC330"]],
      complete: true,
    });
    expect(parsePrerequisite("Minimum grade of C- in CMSC 131.")).toEqual({
      groups: [["CMSC131"]],
      complete: true,
    });
  });

  it("splits clauses on ; and `and` into groups that all apply, with `or` inside one", () => {
    expect(
      parsePrerequisite(
        "Minimum grade of C- in CMSC132; and minimum grade of C- in MATH141.",
      ),
    ).toEqual({ groups: [["CMSC132"], ["MATH141"]], complete: true });
    expect(
      parsePrerequisite("MATH115 or MATH140; and (GEOL100 or GEOL120)."),
    ).toEqual({
      groups: [
        ["MATH115", "MATH140"],
        ["GEOL100", "GEOL120"],
      ],
      complete: true,
    });
  });

  it("gives commas the list's own conjunction", () => {
    expect(
      parsePrerequisite(
        "Minimum grade of C- in CMSC320, CMSC330, and CMSC351.",
      ),
    ).toEqual({
      groups: [["CMSC320"], ["CMSC330"], ["CMSC351"]],
      complete: true,
    });
    expect(parsePrerequisite("AMST655, ANTH655, or HIST610.")).toEqual({
      groups: [["AMST655", "ANTH655", "HIST610"]],
      complete: true,
    });
  });

  it("splits a list at its commas before the words inside an item", () => {
    // COMM363 on Testudo: one of COMM107 or COMM200, then COMM130 and COMM250.
    expect(
      parsePrerequisite("COMM107 or COMM200, COMM130, and COMM250."),
    ).toEqual({
      groups: [["COMM107", "COMM200"], ["COMM130"], ["COMM250"]],
      complete: true,
    });
    expect(parsePrerequisite("MATH140 or MATH120, and STAT100.")).toEqual({
      groups: [["MATH140", "MATH120"], ["STAT100"]],
      complete: true,
    });
    // "C- or better in" isn't filler, so the reading is partial.
    expect(
      parsePrerequisite(
        "C- or better in BSCI207, BSCI331 or BSCI330, and MATH140.",
      ),
    ).toEqual({
      groups: [["BSCI207"], ["BSCI331", "BSCI330"], ["MATH140"]],
      complete: false,
    });
    expect(parsePrerequisite("CMSC131, and MATH140 or MATH141.")).toEqual({
      groups: [["CMSC131"], ["MATH140", "MATH141"]],
      complete: true,
    });
    // BSCI425 on Testudo: square brackets nest like parentheses, and the bare
    // "332" is BSCI332.
    expect(
      parsePrerequisite(
        "Minimum grade of C- in [BSCI330 or (BSCI 331 and 332)] AND minimum grade of C- in (BSCI222 or HLSC322), AND minimum grade of C- in [CHEM237 or (CHEM231 and CHEM232)].",
      ),
    ).toEqual({
      groups: [
        ["BSCI330", "BSCI331"],
        ["BSCI330", "BSCI332"],
        ["BSCI222", "HLSC322"],
        ["CHEM237", "CHEM231"],
        ["CHEM237", "CHEM232"],
      ],
      complete: true,
    });
    // Unchanged where every op sits at a comma, or none does.
    expect(parsePrerequisite("CMSC131 and CMSC132, or CMSC133.")).toEqual({
      groups: [
        ["CMSC131", "CMSC133"],
        ["CMSC132", "CMSC133"],
      ],
      complete: true,
    });
    expect(parsePrerequisite("BMGT190, ENES190, ENED290 or BMGT290.")).toEqual({
      groups: [["BMGT190", "ENES190", "ENED290", "BMGT290"]],
      complete: true,
    });
  });

  it("reads `1 course from (…)` as a choice", () => {
    expect(
      parsePrerequisite(
        "1 course with a minimum grade of C- from (MATH240, MATH341); and 1 course from (CMSC106, CMSC131).",
      ),
    ).toEqual({
      groups: [
        ["MATH240", "MATH341"],
        ["CMSC106", "CMSC131"],
      ],
      complete: true,
    });
  });

  // Testudo's own sentences (Spring 2027), shortened.
  const groups = (sentence: string) => parsePrerequisite(sentence).groups;

  it("asks for all of a list with no conjunction, and one of a list that's a choice", () => {
    expect(groups("AOSC200, MATH140.")).toEqual([["AOSC200"], ["MATH140"]]);
    expect(
      groups("COMM130, COMM250; and one of COMM107, COMM200, or COMM230"),
    ).toEqual([["COMM130"], ["COMM250"], ["COMM107", "COMM200", "COMM230"]]);
    expect(
      groups("C- from one of the following: (INST201, INST301, BSOS233)"),
    ).toEqual([["INST201", "INST301", "BSOS233"]]);
  });

  it("keeps `either` and `one of the following:` to one item", () => {
    expect(
      groups("Minimum grade of C- in BIOE120 and either BSCI330 or BSCI331"),
    ).toEqual([["BIOE120"], ["BSCI330", "BSCI331"]]);
    expect(
      groups("BSCI222 and either CHEM237 or both CHEM231 and CHEM232."),
    ).toEqual([["BSCI222"], ["CHEM237", "CHEM231"], ["CHEM237", "CHEM232"]]);
    expect(
      groups("BIOE120 and either (BSCI330 and BSCI331) or BSCI222."),
    ).toEqual([["BIOE120"], ["BSCI330", "BSCI222"], ["BSCI331", "BSCI222"]]);
    expect(
      groups("BIOE120 and either both BSCI330 and BSCI331, or BSCI222."),
    ).toEqual([["BIOE120"], ["BSCI330", "BSCI222"], ["BSCI331", "BSCI222"]]);
    expect(groups("either CHEM237 or (CHEM231; and CHEM232).")).toEqual([
      ["CHEM237", "CHEM231"],
      ["CHEM237", "CHEM232"],
    ]);
    expect(groups("MATH140 and one of CHEM131, CHEM135, or CHEM146.")).toEqual([
      ["MATH140"],
      ["CHEM131", "CHEM135", "CHEM146"],
    ]);
    expect(
      groups("Completion of the following courses: CMSC216, CMSC250."),
    ).toEqual([["CMSC216"], ["CMSC250"]]);
    expect(
      groups("MATH241, PHYS273, and one of the following: PHYS274, MATH246."),
    ).toEqual([["MATH241"], ["PHYS273"], ["PHYS274", "MATH246"]]);
    expect(
      groups(
        "one of the following two-course physics sequences: PHYS131 and 132; or PHYS171 and PHYS272.",
      ),
    ).toEqual([
      ["PHYS131", "PHYS171"],
      ["PHYS131", "PHYS272"],
      ["PHYS132", "PHYS171"],
      ["PHYS132", "PHYS272"],
    ]);
  });

  it("reads clauses inside parentheses", () => {
    expect(
      groups(
        "(CMSC106, CMSC131, or ENEE150; or equivalent programming experience)",
      ),
    ).toEqual([["CMSC106", "CMSC131", "ENEE150"]]);
    expect(
      groups(
        "Must have completed the requirements (COMM250; and one of STAT100 or SOCY201; and one of COMM107 or COMM230). COMM130.",
      ),
    ).toEqual([
      ["COMM250"],
      ["STAT100", "SOCY201"],
      ["COMM107", "COMM230"],
      ["COMM130"],
    ]);
  });

  it("writes out the second code of `BSCI331 and 332`, but no other number", () => {
    expect(groups("BSCI331 and 332")).toEqual([["BSCI331"], ["BSCI332"]]);
    expect(groups("CMSC330 and 400 level coursework")).toEqual([["CMSC330"]]);
    expect(groups("CMSC330 and 120 credits.")).toEqual([["CMSC330"]]);
  });

  it("reads codes joined by a slash as either, and one run into the next word", () => {
    const { groups } = parsePrerequisite("JOUR347 and JOUR361/JOUR368T.");
    expect(groups).toEqual([["JOUR347"], ["JOUR361", "JOUR368T"]]);
    expect(
      parsePrerequisite("BSCI207, BSCI331or BSCI330, and MATH140").groups,
    ).toEqual([["BSCI207"], ["BSCI331", "BSCI330"], ["MATH140"]]);
  });

  it("reads a code with its title after it", () => {
    expect(parsePrerequisite("SURV605: AI Assisted Surveys I.")).toEqual({
      groups: [["SURV605"]],
      complete: false,
    });
  });

  it("ends the requirement at a note with no full stop before it", () => {
    expect(
      parsePrerequisite(
        "ENAE455 or ENAE457 Jointly offered with: ENAE665 Credit only granted for ENAE488B or ENAE665.",
      ),
    ).toEqual({ groups: [["ENAE455", "ENAE457"]], complete: false });
  });

  it("asks nobody for what only some majors need", () => {
    expect(
      parsePrerequisite(
        "All students must have earned a minimum grade of C- in ENGL101; KNES majors must have earned a minimum grade of C- in KNES350; non-KNES majors must have earned a minimum grade of C- in either PSYC 100 or KNES 350.",
      ),
    ).toEqual({ groups: [["ENGL101"]], complete: false });
    expect(
      parsePrerequisite("Computer Science majors must have CMSC216.").groups,
    ).toEqual([]);
    expect(
      parsePrerequisite("All majors must have completed ENGL101.").groups,
    ).toEqual([["ENGL101"]]);
  });

  it("doesn't take a list's word from its `or equivalent`", () => {
    expect(
      parsePrerequisite(
        "ENME472 or equivalent (undergraduate engineering capstone course), basic programming course (Python preferred), ENAE202/ENME202, or equivalent.",
      ).groups,
    ).toEqual([["ENME472"], ["ENAE202", "ENME202"]]);
    expect(
      parsePrerequisite("Minimum grade of C- in CMSC131, INST126 or equivalent")
        .groups,
    ).toEqual([["CMSC131", "INST126"]]);
  });

  it("joins `or` inside a sentence only to that sentence", () => {
    expect(groups("MATH141. And PHYS260 and PHYS261; or PHYS142.")).toEqual([
      ["MATH141"],
      ["PHYS260", "PHYS142"],
      ["PHYS261", "PHYS142"],
    ]);
  });

  it("never asks for a course named as excluded or recommended", () => {
    const read = parsePrerequisite;
    expect(
      read("MATH141; and one 400-level course (not to include MATH461)."),
    ).toEqual({ groups: [["MATH141"]], complete: false });
    expect(read("CMSC216. Must not have completed DATA200.")).toEqual({
      groups: [["CMSC216"]],
      complete: false,
    });
    expect(groups("CMSC216; and must not have completed DATA200.")).toEqual([
      ["CMSC216"],
    ]);
    expect(groups("Must not have completed DATA200; and CMSC216.")).toEqual([
      ["CMSC216"],
    ]);
    expect(groups("CMSC131; and one MATH course excluding MATH461.")).toEqual([
      ["CMSC131"],
    ]);
    expect(groups("One MATH course excluding MATH461, and CMSC216.")).toEqual([
      ["CMSC216"],
    ]);
    expect(read("GVPT201 Recommended prerequisite: GVPT200")).toEqual({
      groups: [["GVPT201"]],
      complete: false,
    });
  });

  it("turns `; or` alternatives into groups that all apply", () => {
    // GEOG276, or both CMSC330 and CMSC351.
    expect(
      parsePrerequisite(
        "GEOG276; or a minimum grade of C- in CMSC330 and CMSC351.",
      ),
    ).toEqual({
      groups: [
        ["GEOG276", "CMSC330"],
        ["GEOG276", "CMSC351"],
      ],
      complete: true,
    });
    // A sentence starting with "Or" joins the same way.
    expect(
      parsePrerequisite("GEOL120 or GEOL100; and GEOL110. Or GEOL200."),
    ).toEqual({
      groups: [
        ["GEOL120", "GEOL100", "GEOL200"],
        ["GEOL110", "GEOL200"],
      ],
      complete: true,
    });
  });

  it("never lets what it can't read add a requirement or meet one", () => {
    expect(
      parsePrerequisite(
        "Minimum grade of C- in CMSC131 or permission of instructor; and permission of CMNS-Computer Science department.",
      ),
    ).toEqual({ groups: [["CMSC131"]], complete: false });
    expect(
      parsePrerequisite(
        "Minimum grade of C- in CMSC351 and minimum grade of C- in any STAT400-level course; or DATA400; or ENEE324.",
      ),
    ).toEqual({
      groups: [["CMSC351", "DATA400", "ENEE324"]],
      complete: false,
    });
    expect(parsePrerequisite("Permission of instructor.")).toEqual({
      groups: [],
      complete: false,
    });
  });

  it("is incomplete for `or equivalent`, `must have completed` and programs", () => {
    for (const text of [
      "MATH410 or equivalent; or permission of instructor.",
      "Must have completed or be concurrently enrolled in GEOL423.",
      "Minimum grade of C- in CMSC330; or must be in the (Computer Science (Doctoral), Computer Science (Master's)) program.",
      "Must have earned a score of 5 on the AP exam.",
    ])
      expect(parsePrerequisite(text).complete).toBe(false);
    expect(
      parsePrerequisite(
        "Minimum grade of C- in CMSC330; or must be in the (Computer Science (Doctoral), Computer Science (Master's)) program.",
      ).groups,
    ).toEqual([["CMSC330"]]);
  });

  it("skips sentences that aren't requirements, and says so", () => {
    expect(
      parsePrerequisite(
        "ENEE620. Cross-listed with ENEE633. Credit will be only granted for CMSC828C or ENEE633.",
      ),
    ).toEqual({ groups: [["ENEE620"]], complete: false });
    expect(parsePrerequisite("Repeatable to 6 credits.")).toEqual({
      groups: [],
      complete: false,
    });
  });

  it("drops groups another group already implies, and repeats", () => {
    expect(parsePrerequisite("CMSC131; and CMSC131 or CMSC133.")).toEqual({
      groups: [["CMSC131"]],
      complete: true,
    });
    expect(parsePrerequisite("CMSC131 or CMSC131.")).toEqual({
      groups: [["CMSC131"]],
      complete: true,
    });
  });

  it("marks two codes side by side, and stray parentheses, as a partial reading", () => {
    expect(parsePrerequisite("CMSC131 CMSC132.")).toEqual({
      groups: [["CMSC131"], ["CMSC132"]],
      complete: false,
    });
    expect(parsePrerequisite("CMSC131) and (MATH140")).toEqual({
      groups: [["CMSC131"], ["MATH140"]],
      complete: true,
    });
  });

  it("gives up on a sentence whose alternatives multiply past the limit", () => {
    const all = (prefix: string, n: number) =>
      Array.from({ length: n }, (_, i) => `${prefix}${100 + i}`).join(" and ");
    expect(
      parsePrerequisite(`${all("CMSC", 8)}; or ${all("MATH", 9)}.`),
    ).toEqual({ groups: [], complete: false });
  });

  it("only ever returns codes the sentence names", () => {
    const code = fc
      .tuple(
        fc.constantFrom("CMSC", "MATH", "GEOL"),
        fc.integer({ min: 100, max: 499 }),
      )
      .map(([dept, n]) => `${dept}${n}`);
    const word = fc.constantFrom(
      "and",
      "or",
      ",",
      ";",
      "(",
      ")",
      ".",
      "permission of instructor",
      "or equivalent",
      "Minimum grade of C- in",
      "1 course from",
    );
    fc.assert(
      fc.property(
        fc.array(fc.oneof(code, word), { maxLength: 16 }),
        (parts) => {
          const text = parts.join(" ");
          const { groups } = parsePrerequisite(text);
          for (const group of groups) {
            expect(group.length).toBeGreaterThan(0);
            for (const c of group) expect(text).toContain(c);
          }
        },
      ),
    );
  });
});
