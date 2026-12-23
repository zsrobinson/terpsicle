import type { StripCell } from "../history/offering-pattern";
import type {
  CourseCode,
  CourseColor,
  Credits,
  GenEdCode,
  SectionKey,
} from "../schema";
import type { SectionTimes } from "../time";

// The answers `/agents` draws under its starter prompts. Each is what the
// MCP server's own tools answer from the fixtures' catalog, whose courses
// are real and whose people and numbers are made up: src/server/mcp/samples.test.ts
// asks the tools and holds the facts here to what they say, but for Todo's
// (`DUE`), which is made up: that answer is someone's own. Written out, not
// imported: fixtures never ship (scripts/check-bundle.ts).

/** Real words to paste: each works as it is, in any of the three apps. */
export const PROMPTS = {
  find: "Find me a DSHU gen-ed on Tuesdays and Thursdays that fits around CMSC351 and MATH240.",
  compare: "Who should I take CMSC131 with?",
  build:
    "Build me a schedule with CMSC351, STAT400 and ENGL393. Nothing before 10am.",
  sections: "Which sections of CMSC351 still have open seats?",
  ahead: "Will CMSC452 run next fall?",
  yours: "What's due this week?",
} as const;

export type PromptId = keyof typeof PROMPTS;

/** `umd_search_courses`: DSHU, off Monday, Wednesday and Friday. */
export const FOUND: readonly {
  code: CourseCode;
  title: string;
  credits: Credits;
  genEds: readonly GenEdCode[];
  /** How many of its sections fit around the two classes. */
  fit: number;
}[] = [
  {
    code: "AAAS234",
    title: "African-American Literature and Culture",
    credits: { min: 3, max: 3 },
    genEds: ["DSHU", "DVUP"],
    fit: 1,
  },
  {
    code: "ARTH200",
    title: "Art and Society in Ancient and Medieval Europe",
    credits: { min: 3, max: 3 },
    genEds: ["DSHU", "SCIS"],
    fit: 1,
  },
  {
    code: "MUSC130",
    title: "Survey of Western Music Literature",
    credits: { min: 3, max: 3 },
    genEds: ["DSHU"],
    fit: 2,
  },
  {
    code: "PHIL140",
    title: "Contemporary Moral Issues",
    credits: { min: 3, max: 3 },
    genEds: ["DSHU", "DVUP"],
    fit: 1,
  },
];

/** `umd_get_course`: who teaches CMSC131, with their ratings and grades. */
export const TEACHING: readonly {
  name: string;
  rating: number;
  reviews: number;
  averageGpa: number;
  percentAOrB: number;
}[] = [
  {
    name: "Jonah Hollis",
    rating: 4.3,
    reviews: 96,
    averageGpa: 3.27,
    percentAOrB: 84,
  },
  {
    name: "Farid Kincaid",
    rating: 3.4,
    reviews: 131,
    averageGpa: 3.64,
    percentAOrB: 96,
  },
];

/** `umd_generate_schedules`: open seats, best-rated instructors first. */
export const BUILT: {
  readonly sections: readonly {
    key: SectionKey;
    code: CourseCode;
    color: CourseColor;
    when: string;
    section: SectionTimes;
  }[];
  readonly credits: Credits;
} = {
  sections: [
    {
      key: "STAT400-0101",
      code: "STAT400",
      color: "green",
      when: "MWF 10am–10:50am",
      section: {
        code: "0101",
        meetings: [
          {
            timed: true,
            days: ["M", "W", "F"],
            start: 600,
            end: 650,
            building: "ESJ",
            room: "0202",
            online: false,
            kind: "lecture",
          },
        ],
      },
    },
    {
      key: "CMSC351-0201",
      code: "CMSC351",
      color: "blue",
      when: "MWF 2pm–2:50pm",
      section: {
        code: "0201",
        meetings: [
          {
            timed: true,
            days: ["M", "W", "F"],
            start: 840,
            end: 890,
            building: "IRB",
            room: "0324",
            online: false,
            kind: "lecture",
          },
        ],
      },
    },
    {
      key: "ENGL393-0312",
      code: "ENGL393",
      color: "orange",
      when: "Online, on your own time",
      section: { code: "0312", meetings: [] },
    },
  ],
  credits: { min: 9, max: 9 },
};

/** `umd_get_sections`, open ones only, and when Testudo counted. */
export const OPEN: {
  readonly sections: readonly {
    code: string;
    when: string;
    who: string;
    rating: number;
    open: number;
    total: number;
  }[];
  readonly of: number;
  readonly asOf: string;
} = {
  sections: [
    {
      code: "0201",
      when: "MWF 2pm–2:50pm",
      who: "Jada Abernathy",
      rating: 4.6,
      open: 11,
      total: 120,
    },
    {
      code: "0301",
      when: "MWF 11am–11:50am",
      who: "Keiko Ashdown",
      rating: 3.1,
      open: 3,
      total: 90,
    },
    {
      code: "0401",
      when: "MWF 12pm–12:50pm",
      who: "Keiko Ashdown",
      rating: 3.1,
      open: 24,
      total: 90,
    },
  ],
  of: 4,
  asOf: "Thu Sep 24, 10:30pm ET",
};

/**
 * `umd_check_offerings`: CMSC452's falls and springs, Fall 2018 on. `1` it
 * ran, `0` it didn't, `-` not on record.
 */
const CMSC452 = "01010101000101--01";
const CELL: Readonly<Record<string, StripCell["state"]>> = {
  "1": "offered",
  "0": "not-offered",
  "-": "not-on-record",
};
export const RAN: readonly StripCell[] = [...CMSC452].map((ran, i) => ({
  termId: i % 2 === 0 ? `${2018 + i / 2}08` : `${2018 + (i + 1) / 2}01`,
  state: CELL[ran] ?? "not-on-record",
}));
export const RAN_WORDS =
  "Offered in 7 of the 8 springs on record since 2019, and in no fall.";

/** A week of someone's Todo, as `terpsicle_list_todo` lists one: made up. */
export const DUE: readonly {
  title: string;
  course: CourseCode;
  color: CourseColor;
  when: string;
}[] = [
  {
    title: "WebAssign 5",
    course: "MATH240",
    color: "violet",
    when: "Wed 11:59pm",
  },
  {
    title: "Discussion 3",
    course: "ENGL101",
    color: "orange",
    when: "Thu 11:59pm",
  },
  {
    title: "Project 2",
    course: "CMSC216",
    color: "blue",
    when: "Sun 11:59pm",
  },
];
