import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { CourseIndexEntry, GenEdGroup } from "~/core/schema";
import type { FourYearEntry } from "~/core/schema/four-year";
import {
  aCourseIndexEntry,
  aFourYear,
  aFourYearCreditEntry,
  aFourYearEntry,
  aFourYearWildcardEntry,
} from "~/fixtures";
import { fourYearCourses } from "./course-lookup";
import { creditTotals } from "./credits";
import {
  allocateGenEds,
  conditionMet,
  GEN_ED_REQUIREMENTS,
  type GenEdProgress,
  genEdNeeded,
  genEdRequirementOf,
  genEdStatus,
  genEdsMetLine,
  genEdTally,
  genEdTallyLine,
} from "./gen-ed";
import { detectFourYearProblems } from "./problems";
import { statusAround } from "./test-helpers";

const withGenEds = (code: string, genEds: GenEdGroup[]): CourseIndexEntry =>
  aCourseIndexEntry({
    code,
    genEds,
    prerequisite: null,
    prereqs: { groups: [], complete: true },
  });

const lookup = fourYearCourses([
  withGenEds("ENGL101", [[{ code: "FSAW" }]]),
  withGenEds("GEOL100", [
    [{ code: "DSNL", condition: "if taken with GEOL110" }, { code: "DSNS" }],
  ]),
  withGenEds("GEOL110", [[{ code: "DSNL" }]]),
  withGenEds("GEOL120", [[{ code: "DSNS" }]]),
  withGenEds("HIST200", [[{ code: "DSHS" }, { code: "DSHU" }]]),
  withGenEds("HIST201", [[{ code: "DSHS" }, { code: "DSHU" }]]),
  withGenEds("HIST202", [[{ code: "DSHS" }, { code: "DSHU" }]]),
  withGenEds("ANTH260", [[{ code: "DSHS" }], [{ code: "DVUP" }]]),
  withGenEds("AAAS100", [[{ code: "DVUP" }], [{ code: "DVCC" }]]),
  withGenEds("CMSC131", []),
]);
const statusOf = statusAround("202608");

const course = (
  id: string,
  code: string,
  term = "202701",
  extra: Partial<Extract<FourYearEntry, { kind: "course" }>> = {},
) => aFourYearEntry({ id: `entry_${id}`, code, term, ...extra });

function row(progress: readonly GenEdProgress[], id: string): GenEdProgress {
  const found = progress.find((p) => p.requirement.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
}

describe("GEN_ED_REQUIREMENTS", () => {
  it("has every category once, with the counts UMD asks for", () => {
    const codes = GEN_ED_REQUIREMENTS.flatMap((r) => r.codes);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes).toHaveLength(13);
    expect(GEN_ED_REQUIREMENTS.reduce((n, r) => n + r.needed, 0)).toBe(17);
    expect(genEdRequirementOf("DSNL")?.atLeast).toEqual({
      code: "DSNL",
      count: 1,
    });
    expect(genEdRequirementOf("CORE")).toBeUndefined();
  });
});

describe("Academic Writing", () => {
  // Testudo on ENGL101: "Students must complete this course with a minimum
  // grade of C- in order to fulfill the … Academic Writing requirement."
  const writing = (grade: "D+" | "C-", term = "202601") =>
    allocateGenEds(
      aFourYear({
        entries: [course("engl", "ENGL101", term)],
        grades: { entry_engl: grade },
      }),
      lookup,
      statusOf,
    );
  it("isn't met by a D, which still earns credit", () => {
    expect(row(writing("D+").progress, "FSAW").short).toBe(1);
    expect(writing("D+").picks.get("entry_engl")?.[0]?.counts).toBe(false);
    expect(row(writing("C-").progress, "FSAW").short).toBe(0);
  });
  it("isn't met by a D in a course Testudo no longer lists", () => {
    const { progress } = allocateGenEds(
      aFourYear({
        entries: [
          course("engl", "ENGL101Q", "202601", {
            details: { title: null, genEds: ["FSAW"] },
          }),
        ],
        grades: { entry_engl: "D" },
      }),
      lookup,
      statusOf,
    );
    expect(row(progress, "FSAW").short).toBe(1);
  });
  it("is met by the attempt that will do, whichever came first", () => {
    const twice = (first: "D" | "C-", again?: "D") => {
      const doc = aFourYear({
        entries: [
          course("one", "ENGL101", "202601"),
          course("two", "ENGL101", again ? "202605" : "202701"),
        ],
        grades: { entry_one: first, ...(again ? { entry_two: again } : {}) },
      });
      const { progress } = allocateGenEds(doc, lookup, statusOf);
      return {
        writing: row(progress, "FSAW").entryIds,
        credits: creditTotals(doc, lookup, statusOf).total,
        repeats: detectFourYearProblems({
          doc,
          lookup,
          statusOf,
          latestTermId: "202701",
        }).filter((p) => p.kind === "repeated-course").length,
      };
    };
    // The credits count once either way.
    expect(twice("D")).toEqual({
      writing: ["entry_two"],
      credits: 3,
      repeats: 0,
    });
    expect(twice("C-", "D")).toEqual({
      writing: ["entry_one"],
      credits: 3,
      repeats: 1,
    });
  });
  it("takes a planned course's grade as a guess", () => {
    expect(row(writing("D+", "202701").progress, "FSAW").short).toBe(0);
  });
  it("is the only category that asks for it", () => {
    const { progress } = allocateGenEds(
      aFourYear({
        entries: [course("geol", "GEOL110", "202601")],
        grades: { entry_geol: "D" },
      }),
      lookup,
      statusOf,
    );
    expect(row(progress, "DSN").done).toBe(1);
  });
});

describe("conditionMet", () => {
  const doc = aFourYear({
    entries: [
      course("geol100", "GEOL100", "202608"),
      course("geol110", "GEOL110", "202701"),
    ],
  });
  it("holds when the named course is in the same or an earlier semester", () => {
    const [geol100, geol110] = doc.entries;
    if (!geol100 || !geol110) throw new Error("fixture");
    expect(conditionMet("if taken with GEOL110", geol100, doc, lookup)).toBe(
      false,
    );
    expect(
      conditionMet(
        "if taken with GEOL 110",
        { ...geol100, term: "202701" },
        doc,
        lookup,
      ),
    ).toBe(true);
    expect(
      conditionMet(
        "if taken with GEOL110",
        { ...geol100, term: "202708" },
        doc,
        lookup,
      ),
    ).toBe(true);
  });
  it("doesn't hold for a condition naming no course, or the course itself", () => {
    const [geol100] = doc.entries;
    if (!geol100) throw new Error("fixture");
    expect(
      conditionMet("with departmental approval", geol100, doc, lookup),
    ).toBe(false);
    expect(conditionMet("if taken with GEOL100", geol100, doc, lookup)).toBe(
      false,
    );
  });
  it("holds for an honors version of the course", () => {
    const honors = fourYearCourses([
      aCourseIndexEntry({ code: "GEOL110", title: "Geology Lab" }),
      aCourseIndexEntry({ code: "GEOL110H", title: "Geology Lab" }),
    ]);
    const geol100 = course("geol100", "GEOL100", "202608");
    const partner = course("geol110", "GEOL110H", "202608");
    expect(
      conditionMet(
        "if taken with GEOL110",
        geol100,
        aFourYear({ entries: [partner, geol100] }),
        honors,
      ),
    ).toBe(true);
  });
  it("holds for credit that counts as the course, and not for one that earned nothing", () => {
    const geol100 = course("geol100", "GEOL100", "202608");
    const met = (partner: FourYearEntry, grade?: "F" | "D") =>
      conditionMet(
        "if taken with GEOL110",
        geol100,
        aFourYear({
          entries: [partner, geol100],
          grades: grade ? { [partner.id]: grade } : {},
        }),
        lookup,
      );
    expect(met(aFourYearCreditEntry({ countsAs: "GEOL110" }))).toBe(true);
    expect(met(aFourYearCreditEntry({ countsAs: "GEOL120" }))).toBe(false);
    expect(met(aFourYearCreditEntry())).toBe(false);
    const geol110 = course("geol110", "GEOL110", "202608");
    expect(met(geol110, "F")).toBe(false);
    expect(met(geol110, "D")).toBe(true);
    expect(met(geol110)).toBe(true);
  });
});

describe("allocateGenEds", () => {
  it("counts one-option groups, every group of a course, and credit entries", () => {
    const doc = aFourYear({
      entries: [
        aFourYearCreditEntry({ id: "entry_ap", genEds: ["FSMA", "DSNS"] }),
        course("engl", "ENGL101", "202601"),
        course("anth", "ANTH260", "202608"),
      ],
    });
    const { progress, picks } = allocateGenEds(doc, lookup, statusOf);
    expect(row(progress, "FSAW")).toMatchObject({
      done: 1,
      short: 0,
      searchCodes: [],
    });
    expect(row(progress, "FSMA").done).toBe(1);
    expect(row(progress, "DSHS")).toMatchObject({ inProgress: 1, short: 1 });
    expect(row(progress, "DV")).toMatchObject({ inProgress: 1, short: 1 });
    expect(picks.get("entry_anth")?.map((p) => p.code)).toEqual([
      "DSHS",
      "DVUP",
    ]);
    expect(picks.has("entry_ap")).toBe(false);
  });

  it("counts the GenEds someone gave a code Testudo doesn't list, each of them", () => {
    const details = { title: "Democratic Habits", genEds: ["DSHS", "SCIS"] };
    const doc = aFourYear({
      entries: [
        course("hnuh", "HNUH278B", "202601", { credits: 3, details }),
        // Testudo's GenEds win once it lists the code.
        course("anth", "ANTH260", "202601", {
          details: { title: null, genEds: ["FSAW"] },
        }),
      ],
    });
    const withHnuh = fourYearCourses([...lookup.courses.values()], ["HNUH"]);
    const { progress, picks } = allocateGenEds(doc, withHnuh, statusOf);
    expect(picks.get("entry_hnuh")?.map((p) => p.code)).toEqual([
      "DSHS",
      "SCIS",
    ]);
    expect(row(progress, "SCIS").done).toBe(1);
    expect(row(progress, "DSHS").done).toBe(2);
    expect(row(progress, "FSAW").done).toBe(0);
  });

  it("gives an open choice to the category furthest from done", () => {
    const doc = aFourYear({
      entries: [course("anth", "ANTH260", "202601"), course("h200", "HIST200")],
    });
    // ANTH260 already has a DSHS; DSHU still needs two.
    const { picks, progress } = allocateGenEds(doc, lookup, statusOf);
    expect(picks.get("entry_h200")?.[0]).toMatchObject({
      code: "DSHU",
      chosen: false,
      counts: true,
    });
    expect(row(progress, "DSHU").planned).toBe(1);
  });

  it("never overrides the person's choice", () => {
    const doc = aFourYear({
      entries: [
        course("anth", "ANTH260", "202601"),
        course("h200", "HIST200", "202701", { genEdChoices: { "0": "DSHS" } }),
      ],
    });
    const { picks, progress } = allocateGenEds(doc, lookup, statusOf);
    expect(picks.get("entry_h200")?.[0]).toMatchObject({
      code: "DSHS",
      chosen: true,
      counts: true,
    });
    expect(row(progress, "DSHS")).toMatchObject({
      done: 1,
      planned: 1,
      short: 0,
    });
  });

  it("ignores a stale choice that isn't one of the group's options", () => {
    const doc = aFourYear({
      entries: [
        course("h200", "HIST200", "202701", { genEdChoices: { "0": "FSAW" } }),
      ],
    });
    expect(
      allocateGenEds(doc, lookup, statusOf).picks.get("entry_h200")?.[0],
    ).toMatchObject({
      code: "DSHS",
      chosen: false,
    });
  });

  it("counts a conditional DSNL only with its partner in the same or an earlier semester", () => {
    const alone = aFourYear({ entries: [course("g100", "GEOL100")] });
    const aloneResult = allocateGenEds(alone, lookup, statusOf);
    expect(aloneResult.picks.get("entry_g100")?.[0]).toMatchObject({
      code: "DSNS",
      counts: true,
      condition: null,
    });
    const dsn = row(aloneResult.progress, "DSN");
    expect(dsn).toMatchObject({ planned: 1, short: 1, searchCodes: ["DSNL"] });

    const paired = aFourYear({
      entries: [course("g110", "GEOL110", "202608"), course("g100", "GEOL100")],
    });
    const pairedPick = allocateGenEds(paired, lookup, statusOf).picks.get(
      "entry_g100",
    )?.[0];
    // With GEOL110 before it, the DSNL option holds; it ties with DSNS, so the first option wins.
    expect(pairedPick).toMatchObject({ code: "DSNL", counts: true });
    // Chosen as DSNL, it counts too.
    const chosen = aFourYear({
      entries: [
        course("g110", "GEOL110", "202608"),
        course("g100", "GEOL100", "202701", { genEdChoices: { "0": "DSNL" } }),
      ],
    });
    const chosenResult = allocateGenEds(chosen, lookup, statusOf);
    expect(chosenResult.picks.get("entry_g100")?.[0]).toMatchObject({
      code: "DSNL",
      condition: "if taken with GEOL110",
      counts: true,
    });
    expect(row(chosenResult.progress, "DSN").short).toBe(0);
  });

  it("keeps a chosen option whose condition fails, but doesn't count it", () => {
    const doc = aFourYear({
      entries: [
        course("g100", "GEOL100", "202701", { genEdChoices: { "0": "DSNL" } }),
      ],
    });
    const { picks, progress } = allocateGenEds(doc, lookup, statusOf);
    expect(picks.get("entry_g100")?.[0]).toMatchObject({
      code: "DSNL",
      chosen: true,
      counts: false,
    });
    expect(row(progress, "DSN").entryIds).toEqual([]);
  });

  it("counts a course once per category", () => {
    const doc = aFourYear({ entries: [course("aaas", "AAAS100")] });
    const { picks, progress } = allocateGenEds(doc, lookup, statusOf);
    expect(picks.get("entry_aaas")?.map((p) => p.counts)).toEqual([
      true,
      false,
    ]);
    expect(row(progress, "DV")).toMatchObject({ planned: 1, short: 1 });
  });

  it("counts a GenEd placeholder as planned, and a pattern placeholder for nothing", () => {
    const doc = aFourYear({
      entries: [
        aFourYearWildcardEntry({
          id: "entry_w1",
          term: "202601",
          wildcard: { kind: "gen-ed", code: "DSSP" },
        }),
        aFourYearWildcardEntry({ id: "entry_w2" }),
      ],
    });
    const { progress, picks } = allocateGenEds(doc, lookup, statusOf);
    expect(row(progress, "DSSP")).toMatchObject({
      done: 0,
      planned: 1,
      short: 1,
    });
    expect(picks.size).toBe(0);
  });

  it("doesn't count a failed course or an attempt a retake replaced", () => {
    const doc = aFourYear({
      entries: [
        course("e1", "ENGL101", "202601"),
        course("e2", "ENGL101", "202608"),
        course("anth", "ANTH260", "202601"),
      ],
      grades: { entry_anth: "F" },
    });
    const { progress, picks } = allocateGenEds(doc, lookup, statusOf);
    expect(row(progress, "FSAW")).toMatchObject({
      done: 0,
      inProgress: 1,
      entryIds: ["entry_e2"],
    });
    expect(row(progress, "DSHS").entryIds).toEqual([]);
    expect(picks.get("entry_anth")?.[0]?.counts).toBe(false);
  });

  it("doesn't count a failed course while its semester's still in progress", () => {
    const doc = aFourYear({
      entries: [course("anth", "ANTH260", "202608")],
      grades: { entry_anth: "F" },
    });
    const { progress, picks } = allocateGenEds(doc, lookup, statusOf);
    expect(row(progress, "DSHS").entryIds).toEqual([]);
    expect(picks.get("entry_anth")?.[0]?.counts).toBe(false);
  });

  it("decides done courses before planned ones", () => {
    // Planned HIST200 comes first in the doc's order only if sorted wrong.
    const doc = aFourYear({
      entries: [
        course("h201", "HIST201", "202601"),
        course("h200", "HIST200", "202701"),
      ],
    });
    const { picks } = allocateGenEds(doc, lookup, statusOf);
    // The done one picks first (DSHS, tie → first option), the planned one then leans DSHU.
    expect(picks.get("entry_h201")?.[0]?.code).toBe("DSHS");
    expect(picks.get("entry_h200")?.[0]?.code).toBe("DSHU");
  });

  it("is short only when no way of splitting the open groups does better", () => {
    // The oracle tries every split. Groups as Testudo has them: a
    // Distributive Studies one, with I-Series or Diversity beside it.
    const options = (codes: string[]) =>
      fc.subarray(codes, { minLength: 1, maxLength: 3 });
    const groups = fc
      .tuple(
        options(["DSNL", "DSNS", "DSHS", "DSHU", "DSSP"]),
        fc.option(options(["SCIS", "DVUP", "DVCC"])),
      )
      .map(([main, beside]) => (beside ? [main, beside] : [main]));
    const shortWith = (courses: (string | null)[][]) => {
      const taken = courses.map((codes) => {
        const seen = new Set<string>();
        return codes.filter((code) => {
          const id = code && genEdRequirementOf(code)?.id;
          if (!id || seen.has(id)) return false;
          seen.add(id);
          return true;
        });
      });
      return GEN_ED_REQUIREMENTS.reduce((n, r) => {
        const have = taken.flat().filter((c) => c && r.codes.includes(c));
        const sub = have.filter((c) => c === r.atLeast?.code).length;
        return (
          n + Math.max(0, r.needed - have.length, (r.atLeast?.count ?? 0) - sub)
        );
      }, 0);
    };
    const splits = (open: string[][]): string[][] =>
      open.reduce<string[][]>(
        (all, codes) => all.flatMap((s) => codes.map((c) => [...s, c])),
        [[]],
      );
    fc.assert(
      fc.property(
        fc.array(fc.tuple(groups, fc.constantFrom("202601", "202701")), {
          maxLength: 5,
        }),
        (plan) => {
          const codeOf = (i: number) => `TEST10${i}`;
          const { progress } = allocateGenEds(
            aFourYear({
              entries: plan.map(([, term], i) =>
                course(`e${i}`, codeOf(i), term),
              ),
            }),
            fourYearCourses(
              plan.map(([gs], i) =>
                withGenEds(
                  codeOf(i),
                  gs.map((g) => g.map((code) => ({ code }))),
                ),
              ),
            ),
            statusOf,
          );
          const best = splits(plan.flatMap(([gs]) => gs)).reduce(
            (least, split) => {
              const rest = [...split];
              return Math.min(
                least,
                shortWith(plan.map(([gs]) => rest.splice(0, gs.length))),
              );
            },
            Number.POSITIVE_INFINITY,
          );
          expect(progress.reduce((n, p) => n + p.short, 0)).toBe(best);
        },
      ),
      { numRuns: 200 },
    );
  });

  it("moves several courses along to fill the last place", () => {
    // DSSP takes the first course only once another gives up Humanities.
    const plan: string[][] = [
      ["DSNS", "DSHU", "DSSP"],
      ["DSHS"],
      ["DSNL", "DSSP"],
      ["DSHS", "DSHU"],
      ["DSHS"],
      ["DSNS"],
      ["DSHS", "DSHU"],
    ];
    const { progress } = allocateGenEds(
      aFourYear({
        entries: plan.map((_, i) => course(`e${i}`, `TEST10${i}`, "202601")),
      }),
      fourYearCourses(
        plan.map((codes, i) =>
          withGenEds(`TEST10${i}`, [codes.map((code) => ({ code }))]),
        ),
      ),
      statusOf,
    );
    const short = (id: string) =>
      progress.find((p) => p.requirement.id === id)?.short;
    expect(["DSN", "DSHS", "DSHU", "DSSP"].map(short)).toEqual([0, 0, 0, 1]);
  });

  it("is deterministic and counts each course at most once per group", () => {
    const codes = [
      "ENGL101",
      "GEOL100",
      "GEOL110",
      "HIST200",
      "HIST201",
      "HIST202",
      "ANTH260",
      "AAAS100",
      "CMSC131",
    ];
    const terms = ["before", "202601", "202608", "202701", "202708"];
    const entry = fc.record({
      code: fc.constantFrom(...codes),
      term: fc.constantFrom(...terms),
      choose: fc.option(fc.constantFrom("DSHS", "DSHU", "DSNL"), {
        nil: undefined,
      }),
    });
    fc.assert(
      fc.property(fc.array(entry, { maxLength: 12 }), (list) => {
        const doc = aFourYear({
          entries: list.map((e, i) =>
            course(`p${i}`, e.code, e.term, {
              genEdChoices: e.choose ? { "0": e.choose } : {},
            }),
          ),
        });
        const a = allocateGenEds(doc, lookup, statusOf);
        const b = allocateGenEds(structuredClone(doc), lookup, statusOf);
        expect(b.progress).toEqual(a.progress);
        expect([...b.picks]).toEqual([...a.picks]);
        const counted = a.progress.flatMap((p) => p.entryIds);
        for (const [id, picks] of a.picks) {
          const inCategories = counted.filter((c) => c === id).length;
          expect(inCategories).toBe(picks.filter((p) => p.counts).length);
        }
        for (const e of doc.entries) {
          if (e.kind !== "course") continue;
          const choice = e.genEdChoices["0"];
          const pick = a.picks.get(e.id)?.[0];
          const options =
            lookup.courses.get(e.code)?.genEds[0]?.map((o) => o.code) ?? [];
          if (choice && options.includes(choice))
            expect(pick?.code).toBe(choice);
        }
      }),
    );
  });
});

describe("genEdNeeded", () => {
  const of = (code: Parameters<typeof genEdRequirementOf>[0]) => {
    const requirement = genEdRequirementOf(code);
    if (!requirement) throw new Error(`no ${code}`);
    return requirement;
  };

  it("says what's still needed, and nothing once it's met", () => {
    const requirement = of("SCIS");
    expect(genEdNeeded({ requirement, short: 2, shortAtLeast: 0 })).toBe(
      "2 needed",
    );
    expect(genEdNeeded({ requirement, short: 1, shortAtLeast: 0 })).toBe(
      "1 needed",
    );
    expect(genEdNeeded({ requirement, short: 0, shortAtLeast: 0 })).toBeNull();
  });

  it("names an at-least rule only while it's still short", () => {
    const requirement = of("DSNL");
    const lab = (short: number, shortAtLeast: number) =>
      genEdNeeded({ requirement, short, shortAtLeast });
    expect(lab(2, 1)).toBe("2 needed, 1 DSNL");
    expect(lab(1, 1)).toBe("1 DSNL needed");
    // The lab is planned: either kind is left.
    expect(lab(1, 0)).toBe("1 needed");
  });

  it("isn't met by finished courses that miss the lab, until one's planned", () => {
    const noLab = [
      course("g100", "GEOL100", "202508"),
      course("g120", "GEOL120", "202601"),
    ];
    const none = [{ finished: false, underWay: false, short: 1 }];
    const dsn = (entries: FourYearEntry[]) => {
      const { progress } = allocateGenEds(
        aFourYear({ entries }),
        lookup,
        statusOf,
      );
      const p = row(progress, "DSN");
      return {
        needed: genEdNeeded(p),
        met: genEdsMetLine([p, ...none]),
        tally: genEdTally([p]),
      };
    };
    expect(dsn(noLab)).toEqual({
      needed: "1 DSNL needed",
      met: null,
      tally: { done: 0, planned: 0, of: 1 },
    });
    expect(dsn([...noLab, course("g110", "GEOL110", "202708")])).toEqual({
      needed: null,
      met: "1 planned",
      tally: { done: 0, planned: 1, of: 1 },
    });
    expect(
      dsn([
        course("g110", "GEOL110", "202508"),
        course("g120", "GEOL120", "202601"),
      ]),
    ).toEqual({
      needed: null,
      met: "1 complete",
      tally: { done: 1, planned: 1, of: 1 },
    });
  });
});

describe("genEdsMetLine", () => {
  const met = (finished: boolean, underWay: boolean) => ({
    finished,
    underWay,
    short: 0,
  });
  const short = { finished: false, underWay: false, short: 1 };

  it("counts what the plan meets, by how far along it is", () => {
    expect(
      genEdsMetLine([
        met(true, true),
        met(false, true),
        met(true, true),
        met(false, false),
        short,
      ]),
    ).toBe("2 complete, 1 in progress, 1 planned");
  });

  it("says All once one word covers every category, and nothing for none", () => {
    expect(genEdsMetLine([met(true, true), met(true, true)])).toBe(
      "All 2 complete",
    );
    expect(genEdsMetLine([met(true, true), short])).toBe("1 complete");
    expect(genEdsMetLine([short])).toBeNull();
  });
});

describe("genEdStatus", () => {
  it("leaves out courses planned past a category that's under way", () => {
    const { progress } = allocateGenEds(
      aFourYear({
        entries: [
          course("g110", "GEOL110", "202508"),
          course("g120", "GEOL120", "202608"),
          course("g100", "GEOL100", "202708"),
        ],
      }),
      lookup,
      statusOf,
    );
    expect(genEdStatus(row(progress, "DSN"))).toBe("in-progress");
  });

  const statusOfDsn = (entries: FourYearEntry[]) =>
    genEdStatus(
      row(
        allocateGenEds(aFourYear({ entries }), lookup, statusOf).progress,
        "DSN",
      ),
    );
  const lab = (term: string) => course("g110", "GEOL110", term);
  const other = (term: string) => course("g120", "GEOL120", term);

  it("is as far along as the last course the category waits on", () => {
    expect(statusOfDsn([lab("202508"), other("202601")])).toBe("done");
    expect(statusOfDsn([lab("202508"), other("202608")])).toBe("in-progress");
    expect(statusOfDsn([lab("202608"), other("202701")])).toBe("planned");
    expect(statusOfDsn([lab("202608")])).toBeNull();
  });

  it("reads what's under way before what's planned past it", () => {
    const more = course("g100", "GEOL100", "202708");
    expect(statusOfDsn([lab("202508"), other("202608"), more])).toBe(
      "in-progress",
    );
    // Two under way, neither the lab it needs: it still waits on the plan.
    const noLab = course("g100", "GEOL100", "202608");
    expect(statusOfDsn([noLab, other("202608"), lab("202708")])).toBe(
      "planned",
    );
  });
});

describe("genEdTally", () => {
  it("counts the categories finished courses meet, and those the plan meets", () => {
    const tally = genEdTally([
      { finished: true, short: 0 },
      { finished: false, short: 0 },
      { finished: false, short: 2 },
    ]);
    expect(tally).toEqual({ done: 1, planned: 2, of: 3 });
    expect(genEdTallyLine(tally)).toBe("1 complete · 2 planned");
  });

  it("says 0 done for a plan with nothing finished", () => {
    expect(genEdTallyLine(genEdTally([{ finished: false, short: 0 }]))).toBe(
      "0 complete · 1 planned",
    );
  });
});
