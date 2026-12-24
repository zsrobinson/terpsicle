import { describe, expect, it } from "vitest";
import {
  aCourse,
  aMeeting,
  aPlan,
  aPlanCourse,
  aSeatTuple,
  aSection,
  snapshotOf,
} from "~/fixtures";
import { buildCatalogIndex } from "../catalog/catalog-index";
import { buildFitContext } from "../fit/fit";
import {
  type Course,
  type CourseSearchRow,
  DEFAULT_TRAVEL_SETTINGS,
  type PlanCourse,
  type SeatTuple,
} from "../schema";
import { EMPTY_CAMPUS } from "../travel/campus";
import {
  courseFilter,
  courseLevel,
  coversGenEds,
  isFiltering,
  matchesCredits,
  NO_FILTERS,
  type SearchFilters,
  searchRowFilter,
} from "./filters";
import {
  buildSearch,
  codeTokens,
  courseSearchDoc,
  createCourseSearch,
  createRowSearch,
  fuzziness,
  queryCourses,
  queryTokens,
  searchCourses,
  spelledCode,
} from "./search";
import { parseCourseQuery, queryFilters } from "./tokens";
import { wildcardSearchInfo } from "./wildcards";

/** A plan course placed in one of `course`'s sections, snapshotted as it is now. */
function placed(course: Course, sectionCode: string): PlanCourse {
  const section = course.sections.find((s) => s.code === sectionCode);
  if (!section) throw new Error(`${course.code} has no section ${sectionCode}`);
  return aPlanCourse({
    courseCode: course.code,
    sectionCode,
    snapshot: snapshotOf(section),
  });
}

const TERM = "202701";

const courses: Course[] = [
  aCourse({
    code: "CMSC351",
    title: "Algorithms",
    sections: [aSection({ instructors: ["Clyde Kruskal"] })],
  }),
  aCourse({
    code: "CMSC350",
    title: "Data Structures Honors",
    sections: [aSection({ instructors: ["Anwar Mamat"] })],
  }),
  aCourse({
    code: "CMSC330",
    title: "Organization of Programming Languages",
    sections: [aSection({ instructors: ["Anwar Mamat"] })],
  }),
  aCourse({
    code: "CMSC389N",
    title: "Special Topics: Algorithms in Practice",
  }),
  aCourse({ code: "MATH351", title: "Differential Equations" }),
  aCourse({ code: "STAT400", title: "Applied Probability and Statistics I" }),
  aCourse({
    code: "ENGL393",
    title: "Technical Writing",
    sections: [aSection({ instructors: ["José Pérez"] })],
  }),
  aCourse({ code: "ALGO101", title: "Cooking" }),
];
const search = createCourseSearch(courses);

describe("tokenizing", () => {
  it("indexes a code as itself, its department, number and digits", () => {
    expect(codeTokens("CMSC389N")).toEqual(["cmsc389n", "cmsc", "389n", "389"]);
    expect(codeTokens("CMSC351")).toEqual(["cmsc351", "cmsc", "351"]);
  });

  it("splits letters-then-digits in queries", () => {
    expect(queryTokens("CMSC351")).toEqual(["cmsc", "351"]);
    expect(queryTokens("cmsc 351")).toEqual(["cmsc", "351"]);
    expect(queryTokens("Pérez, algorithms")).toEqual(["perez", "algorithms"]);
  });

  it("allows typos only in words", () => {
    expect(fuzziness("algoritms")).toBe(0.2);
    expect(fuzziness("351")).toBe(false);
    expect(fuzziness("cms")).toBe(false);
  });

  it("builds a doc with every instructor once", () => {
    const c = aCourse({
      sections: [
        aSection({ instructors: ["A B"] }),
        aSection({ code: "0201", instructors: ["A B", "C D"] }),
      ],
    });
    expect(courseSearchDoc(c).instructors).toBe("A B C D");
  });
});

describe("searchCourses", () => {
  it.each([
    ["cmsc 351", "CMSC351"],
    ["CMSC351", "CMSC351"],
    ["cmsc351", "CMSC351"],
    ["cmsc35", "CMSC350"],
    ["351", "CMSC351"],
    ["algorithms", "CMSC351"],
    ["algoritms", "CMSC351"],
    ["kruskal", "CMSC351"],
    ["perez", "ENGL393"],
    ["technical wri", "ENGL393"],
    ["cmsc389n", "CMSC389N"],
  ])("%s → %s first", (query, first) => {
    expect(searchCourses(search, query)[0]).toBe(first);
  });

  it("puts exact code prefixes first, in code order", () => {
    expect(searchCourses(search, "cmsc35")).toEqual(["CMSC350", "CMSC351"]);
    expect(searchCourses(search, "cmsc").slice(0, 4)).toEqual([
      "CMSC330",
      "CMSC350",
      "CMSC351",
      "CMSC389N",
    ]);
    expect(searchCourses(search, "351")).toEqual(["CMSC351", "MATH351"]);
  });

  it("ranks code prefixes above title words", () => {
    // "algo" is a department prefix (ALGO101) and a title word (Algorithms).
    const results = searchCourses(search, "algo");
    expect(results[0]).toBe("ALGO101");
    expect(results).toContain("CMSC351");
  });

  it("ranks a department prefix's courses first", () => {
    const withFmsc = createCourseSearch([
      ...courses,
      aCourse({ code: "FMSC374", title: "Working with Diverse Families" }),
      aCourse({ code: "FMSC330", title: "Family Programs and Programming" }),
      aCourse({ code: "FMSC101", title: "Intro" }),
      aCourse({ code: "CMSC100", title: "Introduction to Computing" }),
    ]);
    // A text query that starts with a department: without the department
    // first, FMSC101's short, exact "Intro" outscores CMSC100.
    expect(searchCourses(withFmsc, "cmsc intro")[0]).toBe("CMSC100");
    const cmsc3 = searchCourses(withFmsc, "cmsc3");
    expect(cmsc3.slice(0, 3)).toEqual(["CMSC330", "CMSC350", "CMSC351"]);
    expect(cmsc3.every((c) => c.startsWith("CMSC"))).toBe(true);
    // Words after the department: its matches still lead.
    const program = searchCourses(withFmsc, "cmsc programming");
    expect(program[0]).toBe("CMSC330");
    expect(program.indexOf("CMSC330")).toBeLessThan(
      program.includes("FMSC330") ? program.indexOf("FMSC330") : Infinity,
    );
    // A department the term doesn't have ranks by relevance alone.
    expect(searchCourses(withFmsc, "fami")[0]).toBe("FMSC330");
  });

  it("matches a department the term has as typed, never another department's code one letter off", () => {
    const withVmsc = createCourseSearch([
      ...courses,
      aCourse({ code: "VMSC660", title: "Veterinary Topics" }),
      aCourse({ code: "FMSC330", title: "Family Programs and Programming" }),
    ]);
    // "cmsc" is a department here, so VMSC and FMSC aren't typos of it.
    for (const query of ["cmsc", "CMSC", "cmsc3", "cmsc programming"]) {
      const found = searchCourses(withVmsc, query);
      expect(found.length).toBeGreaterThan(0);
      expect(found.filter((c) => !c.startsWith("CMSC"))).toEqual([]);
    }
    // A department the term lacks is still a word, typos allowed.
    expect(searchCourses(withVmsc, "cmsx")).toContain("CMSC351");
  });

  it("finds by instructor across courses", () => {
    expect(searchCourses(search, "mamat").sort()).toEqual([
      "CMSC330",
      "CMSC350",
    ]);
  });

  it("returns nothing for an empty query", () => {
    expect(searchCourses(search, "  ")).toEqual([]);
    expect(searchCourses(search, "zzzzqqq")).toEqual([]);
  });
});

describe("filters", () => {
  /** Gen-ed groups from codes: `genEds(["DSHS", "DSSP"], ["DVUP"])`. */
  const genEds = (...groups: string[][]) =>
    groups.map((codes) => codes.map((code) => ({ code })));

  it("matches gen-eds the course can count for together", () => {
    const groups = genEds(["DSHS", "DSSP"], ["DVUP"]);
    expect(coversGenEds(groups, [])).toBe(true);
    expect(coversGenEds(groups, ["DSHS"])).toBe(true);
    expect(coversGenEds(groups, ["DSSP", "DVUP"])).toBe(true);
    // One group can't count for both of its codes.
    expect(coversGenEds(groups, ["DSHS", "DSSP"])).toBe(false);
    expect(coversGenEds(groups, ["DSHU"])).toBe(false);
    expect(
      coversGenEds(genEds(["DSHU", "DSNS"], ["DSHU"]), ["DSNS", "DSHU"]),
    ).toBe(true);
    // A conditional option still matches; course details shows the condition.
    const conditional = [
      [{ code: "DSNL", condition: "if taken with GEOL110" }, { code: "DSNS" }],
    ];
    expect(coversGenEds(conditional, ["DSNL"])).toBe(true);
    expect(coversGenEds(groups, ["DSHS", "DSSP", "DVUP"])).toBe(false);
  });

  it("matches credits, with the top option meaning or more", () => {
    const three = aCourse({ credits: { min: 3, max: 3 } });
    const range = aCourse({ credits: { min: 1, max: 6 } });
    expect(matchesCredits(three, [])).toBe(true);
    expect(matchesCredits(three, [3])).toBe(true);
    expect(matchesCredits(three, [4, 5])).toBe(false);
    expect(matchesCredits(range, [5])).toBe(true);
    expect(matchesCredits(aCourse({ credits: { min: 6, max: 6 } }), [5])).toBe(
      true,
    );
  });

  it("reads the level from the course number", () => {
    expect(courseLevel("CMSC351")).toBe(300);
    expect(courseLevel("CMSC789A")).toBe(700);
  });

  it("open seats passes counts it doesn't know, as Generate does", () => {
    const c = aCourse({
      sections: [aSection({ code: "0101" }), aSection({ code: "0201" })],
    });
    const keeps = (seats: Record<string, SeatTuple> | null) =>
      courseFilter({ ...NO_FILTERS, openSeats: true }, { seats, fit: null })(c);
    // The term's counts haven't loaded.
    expect(keeps(null)).toBe(true);
    const none = aCourse({ sections: [] });
    const open = { ...NO_FILTERS, openSeats: true };
    expect(courseFilter(open, { seats: null, fit: null })(none)).toBe(true);
    expect(courseFilter(open, { seats: {}, fit: null })(none)).toBe(false);
    // They have, without one of its sections.
    const full = aSeatTuple({ open: 0 });
    expect(keeps({ "CMSC351-0101": full })).toBe(true);
    expect(keeps({ "CMSC351-0101": full, "CMSC351-0201": full })).toBe(false);
  });

  it("combines everything into one predicate", () => {
    const other = aCourse({
      code: "CMSC330",
      sections: [aSection({ meetings: [aMeeting({ start: 600, end: 650 })] })],
    });
    const clash = aCourse({
      code: "MATH240",
      credits: { min: 4, max: 4 },
      genEds: genEds(["FSMA"]),
      sections: [aSection()],
    });
    const free = aCourse({
      code: "MATH241",
      credits: { min: 4, max: 4 },
      genEds: genEds(["FSMA"]),
      sections: [aSection({ meetings: [aMeeting({ days: ["Tu"] })] })],
    });
    const fit = buildFitContext({
      plan: aPlan({ termId: TERM, courses: [placed(other, "0101")] }),
      index: buildCatalogIndex(TERM, [other, clash, free]),
      blocks: [],
      travel: DEFAULT_TRAVEL_SETTINGS,
      campus: EMPTY_CAMPUS,
    });
    const seats: Record<string, SeatTuple> = {
      "MATH240-0101": aSeatTuple({ open: 3 }),
      "MATH241-0101": aSeatTuple({ open: 3 }),
    };
    const filters: SearchFilters = {
      genEds: ["FSMA"],
      credits: [4],
      levels: [200],
      openSeats: true,
      fitsMyPlan: true,
    };
    const keep = courseFilter(filters, { seats, fit });
    expect([other, clash, free].filter(keep).map((c) => c.code)).toEqual([
      "MATH241",
    ]);
    expect(
      courseFilter(
        { ...filters, fitsMyPlan: true },
        { seats, fit: null },
      )(clash),
    ).toBe(true);
    expect(
      [other, clash, free].filter(
        courseFilter(NO_FILTERS, { seats: null, fit: null }),
      ),
    ).toHaveLength(3);
    expect(isFiltering(NO_FILTERS)).toBe(false);
    expect(isFiltering({ ...NO_FILTERS, openSeats: true })).toBe(true);
  });
});

describe("one engine for every search box", () => {
  const titled = [
    ...courses,
    aCourse({ code: "PSYC100", title: "Introduction to Psychology" }),
    aCourse({
      code: "PSYC341",
      title: "Psychology: an Introduction to Memory",
    }),
    aCourse({ code: "CMSC420", title: "Advanced Data Structures" }),
    aCourse({ code: "CMSC498A", title: "Special Topics in Computer Science" }),
    aCourse({ code: "CMSC499A", title: "Independent Undergraduate Research" }),
  ];
  const full = createCourseSearch(titled);
  const info = wildcardSearchInfo(titled);
  const byCode = new Map(titled.map((c) => [c.code, c]));
  const find = (query: string, filters: SearchFilters = NO_FILTERS) => {
    const parsed = parseCourseQuery(query, info);
    const keep = courseFilter(queryFilters(filters, parsed), {
      seats: null,
      fit: null,
    });
    return queryCourses(full, parsed, (c) => byCode.get(c), keep).map(
      (c) => c.code,
    );
  };

  it("finds a title by the start of each word, small words or not", () => {
    for (const q of ["intro psych", "intro to psychology", "psych", "intro"])
      expect(find(q)).toContain("PSYC100");
    expect(find("intro to psychology")[0]).toBe("PSYC100");
  });

  it("opens an intro to a department on its first courses", () => {
    // Spring 2027's titles: the first course rarely says "Introduction".
    const term = [
      ["ANTH240", "Introduction to Archaeology", "Anthropology"],
      ["ARCH170", "Design Thinking and Architecture", "Architecture"],
      ["BSCI160", "Principles of Ecology", "Biological Sciences Program"],
      ["ECON200", "Principles of Microeconomics", "Economics"],
      ["ECON644", "Empirical Analysis: Introduction", "Economics"],
      ["MATH003", "Developmental Mathematics", "Mathematics"],
      ["MATH113", "College Algebra", "Mathematics"],
      ["STAT100", "Elementary Statistics", "Statistics and Probability"],
      ["STAT198", "Special Topics in Statistics", "Statistics and Probability"],
      [
        "STAT464",
        "Introduction to Biostatistics",
        "Statistics and Probability",
      ],
    ] as const;
    const search = createCourseSearch(
      term.map(([code, title]) => aCourse({ code, title })),
      new Map(term.map(([code, , name]) => [code.slice(0, 4), name])),
    );
    const first = (query: string) => searchCourses(search, query)[0];
    for (const q of ["intro to stats", "intro stat", "intro to statistics"])
      expect(first(q), q).toBe("STAT100");
    for (const q of ["intro to econ", "introduction to economics"])
      expect(first(q), q).toBe("ECON200");
    // A 0xx course is a review of high school's, not a first course.
    expect(first("intro to math")).toBe("MATH113");
    expect(first("intro to biology")).toBe("BSCI160");
    // ARCH is Architecture, however the word starts.
    expect(first("intro to archaeology")).toBe("ANTH240");
    // The rest still follow, special topics where relevance puts them.
    expect(searchCourses(search, "intro to stats")).toContain("STAT464");
  });

  it("lists a pattern's courses in code order, suffixes included", () => {
    for (const q of ["cmsc4xx", "CMSC4XX", "cmsc4x", "cmsc 4xx"])
      expect(find(q)).toEqual(["CMSC420", "CMSC498A", "CMSC499A"]);
    for (const q of ["cs4xx", "CS 4xx", "cs4x", "comp sci 4xx"])
      expect(find(q), q).toEqual(["CMSC420", "CMSC498A", "CMSC499A"]);
    expect(find("cs 4xx data")).toEqual(["CMSC420"]);
    expect(find("cmsc49x")).toEqual(["CMSC498A", "CMSC499A"]);
    expect(find("cmsc4xx data")).toEqual(["CMSC420"]);
  });

  it("filters by a token still in the box, like its chip", () => {
    const withGenEds = [
      aCourse({
        code: "BSCI160",
        title: "Principles of Ecology",
        genEds: [[{ code: "DSNS" }]],
      }),
      aCourse({
        code: "HIST200",
        title: "American History",
        genEds: [[{ code: "DSHS" }]],
      }),
    ];
    const s = createCourseSearch(withGenEds);
    const i = wildcardSearchInfo(withGenEds);
    const map = new Map(withGenEds.map((c) => [c.code, c]));
    const run = (q: string) => {
      const parsed = parseCourseQuery(q, i);
      const keep = courseFilter(queryFilters(NO_FILTERS, parsed), {
        seats: null,
        fit: null,
      });
      return queryCourses(s, parsed, (c) => map.get(c), keep).map(
        (c) => c.code,
      );
    };
    expect(run("DSNS")).toEqual(["BSCI160"]);
    expect(run("dshs history")).toEqual(["HIST200"]);
    expect(run("dsns history")).toEqual([]);
  });

  it("finds the same from an index built in steps", async () => {
    const inSteps = await buildSearch(titled.map((c) => courseSearchDoc(c)));
    const atOnce = createCourseSearch(titled);
    for (const q of ["intro psych", "cmsc 351", "algoritms", "kruskal", "stat"])
      expect(searchCourses(inSteps, q)).toEqual(searchCourses(atOnce, q));
  });

  it("searches the course index's rows the same way", () => {
    const rows: CourseSearchRow[] = titled.map((c) => [
      c.code,
      c.title,
      c.credits.min,
      c.credits.max,
      [],
    ]);
    const rowSearch = createRowSearch(rows);
    const rowsByCode = new Map(rows.map((r) => [r[0], r]));
    const rowFind = (q: string) =>
      queryCourses(
        rowSearch,
        parseCourseQuery(q, info),
        (c) => rowsByCode.get(c),
        searchRowFilter(NO_FILTERS),
      ).map((r) => r[0]);
    // Instructors aside ("kruskal"), the rows find what the term does.
    for (const q of ["intro psych", "cmsc 351", "algoritms", "cmsc4xx", "stat"])
      expect(rowFind(q)).toEqual(find(q));
  });
});

// What students type, over real codes, titles and department names (Spring
// 2027's, cut to the courses these are about).
describe("the words students use for a course", () => {
  const names = new Map([
    ["ARTH", "Art History & Archaeology"],
    ["ARTT", "Art Studio"],
    ["CHEM", "Chemistry"],
    ["CMSC", "Computer Science"],
    ["COMM", "Communication"],
    ["ECON", "Economics"],
    ["ENGL", "English"],
    ["HIST", "History"],
    ["MATH", "Mathematics"],
    ["PHYS", "Physics"],
    ["PSYC", "Psychology"],
    ["UMEI", "Maryland English Institute"],
  ]);
  const titles: Record<string, string> = {
    AAST201: "Asian American History",
    ARTH200: "Art and Society in Ancient and Medieval Europe",
    ARTT150: "Introduction to Art Theory",
    CHEM131: "Chemistry I - Fundamentals of General Chemistry",
    CHEM231: "Organic Chemistry I",
    CHEM241: "Organic Chemistry II",
    CMSC131: "Object-Oriented Programming I",
    CMSC132: "Object-Oriented Programming II",
    CMSC298A: "Special Topics in Computer Science",
    CMSC351: "Algorithms",
    COMM302: "Communication Science Theories",
    ECON200: "Principles of Microeconomics",
    ENGL101: "Academic Writing",
    ENGL101A: "Academic Writing",
    ENGL388P: "English Careers Internship",
    ENGL393: "Technical Writing",
    HIST111: "The Medieval World",
    HIST200: "Interpreting American History",
    KNES463: "Type 2 Diabetes and Physical Activity Seminar",
    MATH120: "Elementary Calculus I",
    MATH121: "Elementary Calculus II",
    MATH140: "Calculus I",
    MATH141: "Calculus II",
    MATH241: "Calculus III",
    MATH341:
      "Multivariable Calculus, Linear Algebra and Differential Equations",
    PHYS121: "Fundamentals of Physics I",
    PHYS122: "Fundamentals of Physics II",
    PHYS402: "Quantum Physics II",
    PHYS272: "Introductory Physics: Fields",
    PSYC100: "Introduction to Psychology",
    UMEI506: "English Pronunciation",
  };
  const term = Object.entries(titles).map(([code, title]) =>
    aCourse({ code, title, sections: [aSection({ instructors: [] })] }),
  );
  const named = createCourseSearch(term, names);
  const plain = createCourseSearch(term);
  const rows = createRowSearch(
    term.map((c): CourseSearchRow => [c.code, c.title, 3, 3, []]),
  );

  it.each([
    // A department by its name, which no title or code says.
    ["english 101", "ENGL101"],
    ["comp sci 132", "CMSC132"],
    ["computer science 131", "CMSC131"],
    ["economics 200", "ECON200"],
    ["chemistry 241", "CHEM241"],
    ["psycology 100", "PSYC100"],
    // The number a title writes as a numeral.
    ["calc 1", "MATH140"],
    ["calc 2", "MATH141"],
    ["calc 3", "MATH241"],
    ["calculus i", "MATH140"],
    ["calculus ii", "MATH141"],
    ["calculus iii", "MATH241"],
    ["physics 2", "PHYS122"],
    ["programming 2", "CMSC132"],
    ["organic chemistry 1", "CHEM231"],
    // What found its course before still does.
    ["econ 200", "ECON200"],
    ["cmsc 131", "CMSC131"],
    ["cmsc131", "CMSC131"],
    ["math 1", "MATH120"],
    ["math 2", "MATH241"],
    ["type 2 diabetes", "KNES463"],
    ["intro psych", "PSYC100"],
    ["algoritms", "CMSC351"],
    ["microeconomics", "ECON200"],
  ])("%s → %s", (query, first) => {
    expect(searchCourses(named, query)[0]).toBe(first);
  });

  it.each(["calc 1", "calc 2", "calc 3", "calculus ii", "physics 2"])(
    "%s finds the same in the course index's rows, which have no names",
    (query) => {
      expect(searchCourses(rows, query)).toEqual(searchCourses(plain, query));
      expect(searchCourses(rows, query)[0]).toBe(
        searchCourses(named, query)[0],
      );
    },
  );

  it("keeps a department's name under every code and title match", () => {
    for (const query of [
      "history",
      "art",
      "english",
      "comp sci",
      "computer science",
      "history 2",
      "psychology",
    ]) {
      const before = searchCourses(plain, query);
      const after = searchCourses(named, query);
      expect(after.slice(0, before.length), query).toEqual(before);
    }
    expect(searchCourses(named, "history")).toEqual([
      "AAST201",
      "HIST200",
      "HIST111",
      "ARTH200",
    ]);
  });

  it.each([
    ["cs 131", "CMSC131"],
    ["cs131", "CMSC131"],
    ["compsci", "CMSC131"],
    ["orgo", "CHEM231"],
    ["orgo 2", "CHEM241"],
    ["micro", "ECON200"],
    ["psych", "PSYC100"],
  ])("knows the nickname: %s → %s", (query, first) => {
    expect(searchCourses(named, query)[0]).toBe(first);
    expect(searchCourses(rows, query)[0]).toBe(first);
  });

  it("finds a course by one of its sections, however it's written", () => {
    for (const query of [
      "cmsc131 0101",
      "cmsc 131 0101",
      "CMSC131-0101",
      "cmsc131 (fc01)",
    ])
      expect(searchCourses(named, query)[0], query).toBe("CMSC131");
    for (const query of ["cs 131 0101", "cs131 0101", "CS131-0101"])
      expect(searchCourses(named, query)[0], query).toBe("CMSC131");
    // Not a course the term has: nothing says what was meant.
    expect(searchCourses(named, "cmsc999 0101")).toEqual([]);
  });

  it.each([
    ["cmsc 298x", "CMSC298X"],
    ["cs 298x", "CMSC298X"],
    ["cmsc 298 x", "CMSC298X"],
    ["CMSC298X-0101", "CMSC298X"],
    ["cmsc", null],
    ["data structures", null],
  ])("reads the code a query spells out: %s → %s", (query, code) => {
    expect(spelledCode(query)).toBe(code);
  });

  it("looks past what comes before a professor's name", () => {
    const taught = createCourseSearch([
      aCourse({
        code: "CMSC330",
        sections: [aSection({ instructors: ["Ada Hollis"] })],
      }),
    ]);
    for (const query of ["dr hollis", "dr. hollis", "Prof. Hollis"])
      expect(searchCourses(taught, query), query).toEqual(["CMSC330"]);
  });

  it("finds a word with an apostrophe however it's typed", () => {
    const found = createCourseSearch([
      aCourse({
        code: "HLTH471",
        title: "Women's Health",
        sections: [aSection({ instructors: ["Terrence O'Brien"] })],
      }),
      aCourse({ code: "ENGL250", title: "Reading Women Writing" }),
    ]);
    for (const query of ["obri", "obrien", "o'brien", "O’Brien", "o brien"])
      expect(searchCourses(found, query), query).toEqual(["HLTH471"]);
    for (const query of ["brien", "womens", "women's", "women’s health"])
      expect(searchCourses(found, query)[0], query).toBe("HLTH471");
    expect(searchCourses(found, "women").sort()).toEqual([
      "ENGL250",
      "HLTH471",
    ]);
  });

  it("reads a title's numeral beside its apostrophe", () => {
    const found = createCourseSearch([
      aCourse({ code: "HIST220", title: "Women's History I" }),
      aCourse({ code: "HIST221", title: "Women's History II" }),
    ]);
    expect(searchCourses(found, "womens history 2")[0]).toBe("HIST221");
  });

  it("finds a department whose name has an apostrophe", () => {
    const found = createCourseSearch(
      [aCourse({ code: "WGSS200", title: "Gender and Society" })],
      new Map([["WGSS", "Women's Studies"]]),
    );
    for (const query of ["womens 200", "women's 200"])
      expect(searchCourses(found, query), query).toEqual(["WGSS200"]);
  });

  it("keeps what a nickname finds as typed, after what it stands for", () => {
    const csi = createCourseSearch([
      ...term,
      aCourse({ code: "ENME427", title: "CSI Mechanical" }),
    ]);
    const found = searchCourses(csi, "cs");
    expect(found[0]).toBe("CMSC131");
    expect(found.at(-1)).toBe("ENME427");
  });

  it("puts a regular course before the topics and graduate courses its words fit as well", () => {
    const words = createCourseSearch(
      ["PHYS709", "PHYS798A", "PHYS371", "PHYS389", "PHYS171"].map((code) =>
        aCourse({ code, title: "Modern Physics" }),
      ),
    );
    expect(searchCourses(words, "physics")).toEqual([
      "PHYS171",
      "PHYS371",
      "PHYS389",
      "PHYS709",
      "PHYS798A",
    ]);
  });

  it("reads a department's code as its code, not as another's name", () => {
    const applied = createCourseSearch(
      [...term, aCourse({ code: "AMSC460", title: "Computational Methods" })],
      new Map([...names, ["AMSC", "Applied Mathematics"]]),
    );
    for (const query of ["math", "math 4", "MATH140"])
      expect(searchCourses(applied, query)).not.toContain("AMSC460");
    expect(searchCourses(applied, "mathematics")).toContain("AMSC460");
  });
});
