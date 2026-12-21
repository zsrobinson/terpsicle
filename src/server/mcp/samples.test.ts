import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { offeringStrip } from "~/core/history/offering-pattern";
import {
  BUILT,
  DUE,
  FOUND,
  OPEN,
  RAN,
  RAN_WORDS,
  TEACHING,
} from "~/core/mcp/samples";
import { formatDays, formatTimeRange } from "~/core/time";
import { buildMockDataFiles, mockCatalog } from "~/fixtures";
import { getCourse, getSections, searchCoursesAnswer } from "./answers/catalog";
import { checkOfferings, offeringFactsFor } from "./answers/offerings";
import { generateSchedules } from "./answers/schedule";
import { clearPublishedCache, mcpData } from "./data";

// The sample answers on /agents are what the MCP server's tools say, asked
// here over the fixtures' published files. When one fails, the page is
// showing something the tools wouldn't: change the sample, not the test.
// The sentence over each is ours (agent-prompts.tsx); what it claims is
// checked beside its facts. Todo's sample is made up, so only its courses are.

const data = mcpData(env.DATA);
const NOW = new Date("2026-11-10T17:00:00Z");

describe("the sample answers on /agents", () => {
  beforeAll(async () => {
    clearPublishedCache();
    for (const [key, bytes] of await buildMockDataFiles())
      await env.DATA.put(key, bytes);
  });

  it("finds the courses umd_search_courses finds", async () => {
    const answer = await searchCoursesAnswer(
      data,
      {
        gen_eds: ["DSHU"],
        fits_with: ["CMSC351-0101", "MATH240-0101"],
        days_off: ["M", "W", "F"],
      },
      NOW,
    );
    expect(
      answer.results.map((r) => ({
        code: r.code,
        title: r.title,
        credits: r.credits,
        genEds: r.genEds.map((g) => g.slice(0, 4)),
        fit: r.fittingSections?.length,
      })),
    ).toEqual(FOUND.map((c) => ({ ...c, credits: String(c.credits.min) })));
    // "These four": there's no fifth, on this page of results or a next.
    expect(FOUND).toHaveLength(4);
    expect(answer.nextOffset).toBeNull();
  });

  it("compares the instructors umd_get_course gives", async () => {
    const answer = await getCourse(data, { course_code: "CMSC131" });
    expect(answer.thisTerm).toMatchObject({ term: "Spring 2027" });
    expect(
      answer.grades?.byInstructor.map((i) => ({
        name: i.name,
        rating: i.rating,
        reviews: i.reviews,
        averageGpa: i.averageGpa,
        percentAOrB: i.percentAOrB,
      })),
    ).toEqual(TEACHING);
    // "Jonah Hollis is rated higher, and Farid Kincaid's classes got higher
    // grades."
    const [jonah, farid] = TEACHING;
    expect(jonah?.rating).toBeGreaterThan(farid?.rating ?? 5);
    expect(farid?.averageGpa).toBeGreaterThan(jonah?.averageGpa ?? 4);
    // Everyone who teaches it, none left out.
    expect(
      "instructors" in answer.thisTerm
        ? answer.thisTerm.instructors.map((i) => i.name).sort()
        : [],
    ).toEqual(TEACHING.map((i) => i.name).sort());
  });

  it("builds the schedule umd_generate_schedules ranks first", async () => {
    const answer = await generateSchedules(
      data,
      {
        courses: ["CMSC351", "STAT400", "ENGL393"].map((code) => ({ code })),
        earliest_start: "10am",
        open_seats_only: true,
        rank_by: "best-rated",
        limit: 1,
      },
      NOW,
      "https://terpsicle.com",
    );
    const [first] = answer.schedules;
    expect(first?.sections.toSorted()).toEqual(
      BUILT.sections.map((s) => s.key).toSorted(),
    );
    // "A link that opens it in Schedule".
    expect(first?.shareUrl).toMatch(
      /^https:\/\/terpsicle\.com\/schedule\?plan=./,
    );
    expect(first).toMatchObject({
      credits: BUILT.credits,
      firstClass: "10am",
      lastClassEnds: "2:50pm",
    });
    expect(Object.keys(first?.week ?? {})).toEqual(["M", "W", "F"]);
    // Each class drawn when and where the catalog has it.
    for (const s of BUILT.sections) {
      const real = (await data.course("202701", s.code))?.sections.find(
        (x) => x.code === s.section.code,
      );
      expect(s.section.meetings).toEqual(
        real?.meetings.filter((m) => m.timed) ?? null,
      );
      // And its row's words are that time's, in the app's own format.
      const [timed] = s.section.meetings;
      expect(s.when).toBe(
        timed?.timed
          ? `${formatDays(timed.days)} ${formatTimeRange(timed.start, timed.end)}`
          : "Online, on your own time",
      );
    }
  });

  it("reads the open sections umd_get_sections lists", async () => {
    const answer = await getSections(
      data,
      { course_code: "CMSC351", open_only: true },
      NOW,
    );
    expect(answer.totalSections).toBe(OPEN.of);
    expect(answer.seatCounts?.asOf).toBe(OPEN.asOf);
    expect(
      answer.sections.map((s) => ({
        code: s.section,
        when: s.meetings[0]?.split(" · ")[0],
        who: s.instructors[0]?.name,
        rating: s.instructors[0]?.rating,
        open: s.seats?.open,
        total: s.seats?.total,
      })),
    ).toEqual(OPEN.sections);
    // "Three of the four", and "0401 has the most room".
    expect([OPEN.sections.length, OPEN.of]).toEqual([3, 4]);
    expect(OPEN.sections.toSorted((a, b) => b.open - a.open)[0]?.code).toBe(
      "0401",
    );
  });

  it("says when CMSC452 runs as umd_check_offerings does", async () => {
    const answer = await checkOfferings(data, {
      courses: ["CMSC452"],
      terms: ["Fall 2027", "Spring 2028"],
    });
    expect(answer.courses[0]).toMatchObject({
      usually: "Spring only",
      terms: { "Fall 2027": "unlikely", "Spring 2028": "likely" },
    });
    const course = await getCourse(data, { course_code: "CMSC452" });
    expect(course.offering?.record).toBe(RAN_WORDS);
    const facts = await offeringFactsFor(
      data,
      await data.terms(),
      "CMSC452",
      [],
    );
    expect(facts && offeringStrip(facts)).toEqual(RAN);
  });

  it("has only real courses due in its made-up Todo", () => {
    const codes = new Set(
      Object.values(mockCatalog).flatMap((chunks) =>
        chunks.flatMap((c) => c.courses.map((x) => x.code)),
      ),
    );
    for (const d of DUE) expect(codes).toContain(d.course);
  });
});
