// Terpsicle Reviews end to end through the real router and D1 (docs/V2.md
// §7): writing, the instructor registry, stage 0, moderation and its later
// decisions, reports, limits, the switch, and housekeeping. The models are
// mocked; anonymity has its own file (anonymity.test.ts).
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { writeResultWords } from "~/core/reviews";
import {
  deptChunkKey,
  LatestReviewsSchema,
  type MyReview,
  manifestKey,
  PageReviewsSchema,
  PlanetTerpReviewsResultSchema,
  PublicReviewSchema,
  QueueListResultSchema,
  ReportCreateResultSchema,
  ResolveResultSchema,
  type ReviewBand,
  ReviewListResultSchema,
  ReviewsMineResultSchema,
  ReviewWriteResultSchema,
} from "~/core/schema";
import {
  aCourse,
  aDeptChunk,
  aHistoryDept,
  aHistoryOffering,
  aManifest,
  aManifestDepartment,
  anIdentity,
  anInstructor,
  aPlanetTerpDept,
  aReviewSubmitInput,
  aSection,
  FIXTURE_HASH,
} from "~/fixtures";
import { runDailyJob } from "~/jobs/daily";
import { handleApi } from "../api/router";
import { markDeleting } from "../auth/store";
import { retryHeld } from "../moderation/service";
import { blankOldSnapshots, decisionsFor } from "../moderation/store";
import { replacePlanetTerpReviews } from "./planetterp";
import { reviewsServerData } from "./public";
import {
  advance,
  ai,
  apiEnv,
  call,
  DAY,
  HOUR,
  idOf,
  models,
  now,
  openQueue,
  Person,
  publishHistory,
  publishPlanetTerp,
  queuedTextHash,
  resetTables,
  setClock,
} from "./test-harness";

/** CMSC's PlanetTerp file: "Ada Brandt" is `brandt`, "Clyde Kruskal" `kruskal`. */
const cmscPlanetTerp = () =>
  aPlanetTerpDept({
    instructors: {
      brandt: anInstructor(),
      kruskal: anInstructor({ slug: "kruskal", name: "Clyde Kruskal" }),
    },
    names: { "ada brandt": "brandt", "clyde kruskal": "kruskal" },
  });

/** The history of a department where one course had these instructors. */
const taught = (code: string, instructors: string[]) =>
  aHistoryDept({
    dept: code.slice(0, 4),
    courses: [
      {
        code,
        title: null,
        offerings: [aHistoryOffering({ instructors: [...instructors].sort() })],
      },
    ],
  });

const signIn = (id: string, name = `Person ${id}`) =>
  Person.signIn(
    anIdentity({
      directoryId: id,
      email: `${id}@terpmail.umd.edu`,
      name,
      sub: null,
    }),
  );

let author: Person;
let reader: Person;
let admin: Person;

beforeEach(async () => {
  setClock("2027-02-10T15:00:00.000Z");
  await resetTables();
  await publishPlanetTerp(cmscPlanetTerp());
  await publishHistory([
    taught("CMSC351", [
      "Ada Brandt",
      "Clyde Kruskal",
      "Imani Okafor",
      ...Array.from({ length: 11 }, (_, i) => `Visiting Lecturer ${i}`),
    ]),
    taught("MATH140", ["Imani Okafor"]),
  ]);
  author = await signIn("tstudent", "Test Student");
  reader = await signIn("tclassmate", "Test Classmate");
  admin = await signIn("tadmin", "Test Admin");
});

const BODY_2 =
  "Exams were long but fair, and the TA sections cleared up the proofs every week.";

async function list(instructorId = "brandt", course: string | null = null) {
  const response = await call("reviews/list", {
    instructorId,
    course,
    cursor: null,
  });
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  return ReviewListResultSchema.parse(await response.json());
}

/** What a course's page is told of our reviews of it. */
async function courseNumbers(course: string, rating?: ReviewBand) {
  const response = await call("reviews/page", {
    instructorId: null,
    course,
    rating,
  });
  return PageReviewsSchema.parse(await response.json()).terpsicleCourse;
}

async function mine(person: Person): Promise<MyReview[]> {
  return ReviewsMineResultSchema.parse(await person.json("reviews/mine", {}))
    .reviews;
}

async function edit(
  person: Person,
  reviewId: string,
  body: string,
  rating = 3,
) {
  return ReviewWriteResultSchema.parse(
    await person.json("reviews/edit", {
      reviewId,
      termId: "202601",
      rating,
      grade: null,
      body,
    }),
  );
}

async function report(person: Person, ref: string, reason = "off-topic") {
  return ReportCreateResultSchema.parse(
    await person.json("reports/create", {
      surface: "review",
      ref,
      reason,
      note: null,
    }),
  );
}

async function resolve(id: string, action: "approve" | "remove") {
  return ResolveResultSchema.parse(
    await admin.json("admin/moderation/resolve", {
      id,
      textHash: await queuedTextHash(id),
      action,
      reason: action === "approve" ? "fine" : "targets-person",
    }),
  );
}

const reviewRow = (id: string) =>
  env.DB.prepare("SELECT * FROM reviews WHERE id = ?1").bind(id).first();

/**
 * While the models read words with `reading` in them, `meanwhile` happens
 * once; words with "zebra" in them are held.
 */
function whileReading(reading: string, meanwhile: () => Promise<unknown>) {
  const answer = ai.run.getMockImplementation();
  if (!answer) throw new Error("the harness mocks the models");
  let once: Promise<unknown> | undefined;
  ai.run.mockImplementation(async (model, input) => {
    const words = JSON.stringify(input);
    if (words.includes(reading)) {
      once ??= meanwhile();
      await once;
    }
    models(words.includes("zebra") ? "targets-person" : "clean");
    return answer(model, input);
  });
  onTestFinished(() => {
    ai.run.mockImplementation(answer);
  });
}
const BAD = `${BODY_2} This one is about a zebra.`;

describe("writing and reading", () => {
  it("publishes a clean review, and anyone can read it", async () => {
    const result = await author.submit(aReviewSubmitInput());
    expect(result.status).toBe("published");
    const page = await list();
    expect(page).toEqual({
      reviews: [
        {
          id: idOf(result),
          course: "CMSC351",
          termId: "202601",
          rating: 4,
          grade: "A-",
          body: aReviewSubmitInput().body,
          createdMonth: "2027-02",
          edited: false,
        },
      ],
      next: null,
    });
    // Both models read it, once each.
    expect(ai.run).toHaveBeenCalledTimes(2);
  });

  it("keeps a half-star rating as written, and refuses a third of one", async () => {
    // D1's rating column is INTEGER, which keeps 4.5 as a REAL (type
    // affinity), and its CHECK is a range: no migration for halves.
    const result = await author.submit(aReviewSubmitInput({ rating: 4.5 }));
    expect(result.status).toBe("published");
    expect((await list()).reviews[0]?.rating).toBe(4.5);
    expect(await courseNumbers("CMSC351")).toEqual({
      rating: 4.5,
      reviewCount: 1,
    });
    const odd = await call(
      "reviews/submit",
      aReviewSubmitInput({ rating: 4.3, body: BODY_2 }),
      author.cookie,
    );
    expect(odd.status).toBe(400);
  });

  it("filters by course and pages in one order", async () => {
    const courses = ["CMSC351", "CMSC330", "CMSC351", "CMSC216"];
    const ids: string[] = [];
    for (const [i, course] of courses.entries()) {
      const person = await signIn(`tpager${i}`);
      ids.push(
        idOf(
          await person.submit(
            aReviewSubmitInput({ course, body: `${BODY_2} Take ${i}.` }),
          ),
        ),
      );
      advance(HOUR);
    }
    // All from one month, so by id.
    const inOrder = [...ids].sort();
    const first = ReviewListResultSchema.parse(
      await (
        await call("reviews/list", {
          instructorId: "brandt",
          course: null,
          cursor: null,
          limit: 3,
        })
      ).json(),
    );
    expect(first.reviews.map((r) => r.id)).toEqual(inOrder.slice(0, 3));
    expect(first.next).toBe(inOrder[2]);
    const second = ReviewListResultSchema.parse(
      await (
        await call("reviews/list", {
          instructorId: "brandt",
          course: null,
          cursor: first.next,
          limit: 3,
        })
      ).json(),
    );
    expect(second).toEqual({
      reviews: [expect.objectContaining({ id: inOrder[3] })],
      next: null,
    });
    expect((await list("brandt", "CMSC351")).reviews.map((r) => r.id)).toEqual(
      inOrder.filter((id) => id === ids[0] || id === ids[2]),
    );
  });

  it("makes a second review of the same instructor and course an edit of the first", async () => {
    const first = idOf(await author.submit(aReviewSubmitInput()));
    advance(DAY);
    const second = await author.submit(
      aReviewSubmitInput({ body: BODY_2, rating: 2 }),
    );
    expect(second).toEqual({ status: "published", reviewId: first });
    const [review] = (await list()).reviews;
    expect(review).toMatchObject({
      id: first,
      body: BODY_2,
      rating: 2,
      edited: true,
    });
    expect(await mine(author)).toHaveLength(1);
  });

  it("lists your own reviews with where each stands", async () => {
    const id = idOf(await author.submit(aReviewSubmitInput()));
    expect(await mine(author)).toEqual([
      {
        id,
        instructorId: "brandt",
        instructorName: "Ada Brandt",
        reviewedName: "Ada Brandt",
        course: "CMSC351",
        termId: "202601",
        rating: 4,
        grade: "A-",
        body: aReviewSubmitInput().body,
        status: "published",
        reason: null,
        pendingEdit: null,
        createdAt: now().toISOString(),
        publishedAt: now().toISOString(),
        editedAt: null,
      },
    ]);
    expect(await mine(reader)).toEqual([]);
  });

  it("deletes your own review: gone for readers and from the owner's queue", async () => {
    models("targets-person");
    const held = idOf(await author.submit(aReviewSubmitInput()));
    expect(await openQueue(admin)).toHaveLength(1);
    expect(await reader.json("reviews/delete", { reviewId: held })).toEqual({
      status: "not-found",
    });
    expect(await author.json("reviews/delete", { reviewId: held })).toEqual({
      status: "deleted",
    });
    expect(await openQueue(admin)).toEqual([]);
    expect(await mine(author)).toEqual([]);
    expect(await reviewRow(held)).toMatchObject({
      status: "deleted",
      body: "",
    });
    expect(await author.json("reviews/delete", { reviewId: held })).toEqual({
      status: "not-found",
    });
  });
});

describe("numbers and the newest reviews", () => {
  it("lists the newest reviews anywhere, by month rather than minute, with who they're about", async () => {
    await author.submit(aReviewSubmitInput());
    advance(HOUR);
    await author.submit(
      aReviewSubmitInput({ reviewedName: "Clyde Kruskal", body: BODY_2 }),
    );
    const response = await call("reviews/latest", { limit: 5 });
    expect(response.status).toBe(200);
    const latest = LatestReviewsSchema.parse(await response.json());
    // The same month: ordered by id, so the order doesn't say which went up
    // a minute ago.
    const ids = latest.terpsicle?.map((r) => r.id) ?? [];
    expect(ids).toEqual([...ids].sort());
    expect(latest.terpsicle?.map((r) => r.instructorId).sort()).toEqual([
      "brandt",
      "kruskal",
    ]);
    expect(latest.instructors).toEqual({
      brandt: "Ada Brandt",
      kruskal: "Clyde Kruskal",
    });
    // Off, ours aren't anyone's to read; PlanetTerp's still are.
    const off = await call("reviews/latest", { limit: 5 }, "", {
      REVIEWS_ENABLED: "off",
    });
    expect(off.status).toBe(200);
    expect(LatestReviewsSchema.parse(await off.json())).toEqual({
      terpsicle: null,
      planetTerp: [],
      instructors: {},
    });
  });

  it("doesn't say on a page, or page by page, which review went up a moment ago", async () => {
    const people = [author, reader, admin];
    const written: string[] = [];
    // The last evening of September in College Park, then a day in October.
    for (const at of ["2026-10-01T02:00:00.000Z", "2026-10-02T15:00:00.000Z"]) {
      for (const [i, person] of people.entries())
        written.push(
          idOf(
            await person.submit(
              aReviewSubmitInput({
                course: at.startsWith("2026-10-01") ? "CMSC351" : "CMSC250",
                body: `${BODY_2} (${at} ${i})`,
              }),
            ),
          ),
        );
      // Six at once would be a burst, held for the owner.
      advance(48 * HOUR);
    }
    await env.DB.batch(
      written.map((id, i) => {
        const minute = String(i % 3).padStart(2, "0");
        const at =
          i < 3
            ? `2026-10-01T02:${minute}:00.000Z`
            : `2026-10-02T15:${minute}:00.000Z`;
        return env.DB.prepare(
          "UPDATE reviews SET created_at = ?2, published_at = ?2 WHERE id = ?1",
        ).bind(id, at);
      }),
    );
    const wanted = [...written.slice(3).sort(), ...written.slice(0, 3).sort()];
    const page = PageReviewsSchema.parse(
      await (
        await call("reviews/page", { instructorId: "brandt", course: null })
      ).json(),
    );
    expect(page.terpsicle?.map((r) => r.id)).toEqual(wanted);
    expect([...new Set(page.terpsicle?.map((r) => r.createdMonth))]).toEqual([
      "2026-10",
      "2026-09",
    ]);

    const pageAfter = async (cursor: string | null) =>
      ReviewListResultSchema.parse(
        await (
          await call("reviews/list", {
            instructorId: "brandt",
            course: null,
            cursor,
            limit: 2,
          })
        ).json(),
      );
    const first = await pageAfter(null);
    expect(first.reviews.map((r) => r.id)).toEqual(wanted.slice(0, 2));
    // The one the cursor names is deleted meanwhile: the rest still follow.
    await env.DB.prepare("UPDATE reviews SET status = 'deleted' WHERE id = ?1")
      .bind(first.next)
      .run();
    const second = await pageAfter(first.next);
    expect(second.reviews.map((r) => r.id)).toEqual(wanted.slice(2, 4));
    const third = await pageAfter(second.next);
    expect(third.reviews.map((r) => r.id)).toEqual(wanted.slice(4));
    expect(third.next).toBeNull();
  });

  it("sums published reviews per instructor and per course for server renders", async () => {
    await author.submit(aReviewSubmitInput({ rating: 5 }));
    await reader.submit(aReviewSubmitInput({ rating: 2, body: BODY_2 }));
    const data = reviewsServerData(env.DB);
    expect(await data.instructorNumbers(["brandt", "kruskal"])).toEqual({
      brandt: { rating: 3.5, reviewCount: 2 },
    });
    expect(await courseNumbers("CMSC351")).toEqual({
      rating: 3.5,
      reviewCount: 2,
    });
    expect(await courseNumbers("CMSC250")).toBeNull();
    // The rating is the course's, whichever reviews the page is narrowed to.
    expect(await courseNumbers("CMSC351", "low")).toEqual({
      rating: 3.5,
      reviewCount: 2,
    });
    expect(await data.instructor("brandt")).toEqual({
      name: "Ada Brandt",
      depts: ["CMSC"],
    });
    expect(await data.instructor("nobody")).toBeNull();
  });

  it("rates a course's page from PlanetTerp's reviews of the course", async () => {
    const review = (id: string, course: string, rating: number) => ({
      id,
      course,
      rating,
      expectedGrade: null,
      body: "Hard but fair.",
      created: "2026-04-29T15:02:11.000Z",
    });
    await env.DB.batch([
      ...replacePlanetTerpReviews(
        env.DB,
        "kruskal",
        [review("aaaa000000000001", "CMSC351", 4)],
        "hash-1",
        new Date("2026-09-26T05:17:00.000Z"),
      ),
      ...replacePlanetTerpReviews(
        env.DB,
        "brandt",
        [
          review("aaaa000000000002", "CMSC351", 2),
          review("aaaa000000000003", "CMSC250", 5),
        ],
        "hash-2",
        new Date("2026-09-26T05:17:00.000Z"),
      ),
    ]);
    const course = PageReviewsSchema.parse(
      await (
        await call("reviews/page", { instructorId: null, course: "CMSC351" })
      ).json(),
    );
    expect(course.planetTerpCourse).toEqual({ rating: 3, reviewCount: 2 });
    const none = PageReviewsSchema.parse(
      await (
        await call("reviews/page", { instructorId: null, course: "CMSC420" })
      ).json(),
    );
    expect(none.planetTerpCourse).toBeNull();
    // An instructor's page keeps PlanetTerp's own numbers for them.
    const instructor = PageReviewsSchema.parse(
      await (
        await call("reviews/page", { instructorId: "brandt", course: null })
      ).json(),
    );
    expect(instructor.planetTerpCourse).toBeUndefined();
  });

  it("pages through PlanetTerp's in each order, a page at a time", async () => {
    // Ratings 1–5, a day apart, the newest the highest; two share a 3.
    const days = [
      ["bbbb000000000001", 1, "2026-01-01"],
      ["bbbb000000000002", 3, "2026-01-02"],
      ["bbbb000000000003", 3, "2026-01-03"],
      ["bbbb000000000004", 4, "2026-01-04"],
      ["bbbb000000000005", 5, "2026-01-05"],
    ] as const;
    await env.DB.batch(
      replacePlanetTerpReviews(
        env.DB,
        "brandt",
        days.map(([id, rating, day]) => ({
          id,
          course: "CMSC351",
          rating,
          expectedGrade: null,
          body: "Hard but fair.",
          created: `${day}T12:00:00.000Z`,
        })),
        "hash-sorted",
        new Date("2026-09-26T05:17:00.000Z"),
      ),
    );
    const read = async (sort: string, rating?: string, limit = 2) => {
      const ids: string[] = [];
      let cursor: string | null = null;
      do {
        const page = PlanetTerpReviewsResultSchema.parse(
          await (
            await call("planetterp/reviews", {
              instructorId: "brandt",
              course: null,
              cursor,
              sort,
              rating,
              limit,
            })
          ).json(),
        );
        ids.push(...page.reviews.map((r) => r.id.slice(-1)));
        cursor = page.next;
      } while (cursor);
      return ids.join("");
    };
    expect(await read("latest")).toBe("54321");
    expect(await read("oldest")).toBe("12345");
    // The two 3s, newest first.
    expect(await read("highest")).toBe("54321");
    expect(await read("lowest")).toBe("13245");
    // Only one band of ratings, in the order asked for.
    expect(await read("latest", "high")).toBe("54");
    expect(await read("lowest", "high")).toBe("45");
    expect(await read("latest", "middle")).toBe("32");
    expect(await read("latest", "low")).toBe("1");
    // A page at a time, still in the band and still only theirs.
    await env.DB.batch(
      replacePlanetTerpReviews(
        env.DB,
        "kruskal",
        [
          {
            id: "bbbb000000000009",
            course: "CMSC351",
            rating: 5,
            expectedGrade: null,
            body: "Someone else.",
            created: "2026-01-04T18:00:00.000Z",
          },
        ],
        "hash-other",
        new Date("2026-09-26T05:17:00.000Z"),
      ),
    );
    for (const [sort, rating, ids] of [
      ["latest", "high", "54"],
      ["oldest", "high", "45"],
      ["highest", "high", "54"],
      ["lowest", "high", "45"],
      ["lowest", "middle", "32"],
    ] as const)
      expect(await read(sort, rating, 1)).toBe(ids);
  });
});

describe("the instructor registry", () => {
  it("joins the Testudo name through PlanetTerp's names map", async () => {
    await author.submit(aReviewSubmitInput({ reviewedName: "Clyde  Kruskal" }));
    const [review] = await mine(author);
    expect(review?.instructorId).toBe("kruskal");
    expect(
      await env.DB.prepare("SELECT * FROM instructor_names").all(),
    ).toMatchObject({
      results: [
        {
          name_key: "clyde kruskal",
          dept: "CMSC",
          instructor_id: "kruskal",
          rule: "planetterp",
        },
      ],
    });
  });

  it("mints one id per unknown name and department, and reuses it", async () => {
    const newcomer = aReviewSubmitInput({
      reviewedName: "Imani Okafor",
      course: "CMSC132",
    });
    await author.submit(newcomer);
    await reader.submit({ ...newcomer, body: BODY_2 });
    const [a] = await mine(author);
    const [b] = await mine(reader);
    expect(a?.instructorId).toMatch(/^t~[a-z2-7]{10}$/);
    expect(b?.instructorId).toBe(a?.instructorId);
    // The page can send the minted id back later.
    const third = await signIn("tthird");
    await third.submit({
      ...newcomer,
      instructorId: a?.instructorId ?? null,
      reviewedName: "I. Okafor",
      body: `${BODY_2} Again.`,
    });
    expect((await mine(third))[0]?.instructorId).toBe(a?.instructorId);
    // Another department's file, another person as far as we can tell.
    await third.submit({
      ...newcomer,
      dept: "MATH",
      course: "MATH140",
      body: `${BODY_2} Math.`,
    });
    const math = (await mine(third)).find((r) => r.course === "MATH140");
    expect(math?.instructorId).not.toBe(a?.instructorId);
  });

  it("only adds someone Testudo lists, spelled as Testudo does", async () => {
    const made = aReviewSubmitInput({ reviewedName: "Imani Okafor Is Unfair" });
    expect(await author.submit(made)).toEqual({ status: "unknown-instructor" });
    expect(await mine(author)).toEqual([]);
    expect(
      await env.DB.prepare("SELECT COUNT(*) AS n FROM instructors").first("n"),
    ).toBe(0);

    await author.submit({ ...made, reviewedName: "IMANI  okafor" });
    await author.submit({
      ...made,
      reviewedName: "clyde KRUSKAL",
      body: BODY_2,
    });
    expect((await mine(author)).map((r) => r.instructorName).sort()).toEqual([
      "Clyde Kruskal",
      "Imani Okafor",
    ]);
  });

  it("adds someone in a term too new for the history", async () => {
    const termId = "202701";
    await env.DATA.put(
      manifestKey(termId),
      JSON.stringify(
        aManifest({
          termId,
          departments: [
            aManifestDepartment({ code: "CMSC", hash: FIXTURE_HASH }),
          ],
        }),
      ),
    );
    await env.DATA.put(
      deptChunkKey(termId, "CMSC", FIXTURE_HASH),
      JSON.stringify(
        aDeptChunk({
          termId,
          courses: [
            aCourse({ sections: [aSection({ instructors: ["Noor Haddad"] })] }),
          ],
        }),
      ),
    );
    const input = aReviewSubmitInput({ reviewedName: "Noor Haddad" });
    expect(await author.submit(input)).toEqual({
      status: "unknown-instructor",
    });
    expect(await author.submit({ ...input, termId })).toMatchObject({
      status: "published",
    });
  });

  it("names a PlanetTerp instructor as PlanetTerp does, not as a request says", async () => {
    await author.submit(
      aReviewSubmitInput({
        instructorId: "kruskal",
        reviewedName: "Somebody Else",
      }),
    );
    expect((await mine(author))[0]).toMatchObject({
      instructorId: "kruskal",
      instructorName: "Clyde Kruskal",
    });
  });

  it("trusts a given id only if it's known, and lets a manual fix beat PlanetTerp", async () => {
    await author.submit(
      aReviewSubmitInput({
        instructorId: "not-a-real-slug",
        reviewedName: "Ada Brandt",
      }),
    );
    expect((await mine(author))[0]?.instructorId).toBe("brandt");
    // The owner decided this Testudo name is someone else.
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO instructors (id, name, planetterp_slug, created_at) VALUES ('t~manualfix2', 'Ada Brandt-Lee', NULL, ?1)",
      ).bind(now().toISOString()),
      env.DB.prepare(
        "UPDATE instructor_names SET instructor_id = 't~manualfix2', rule = 'manual' WHERE name_key = 'ada brandt'",
      ),
    ]);
    await reader.submit(aReviewSubmitInput());
    expect((await mine(reader))[0]?.instructorId).toBe("t~manualfix2");
  });
});

describe("stage 0", () => {
  it("sends back what to fix, and stores nothing", async () => {
    const body = `${BODY_2} Notes at https://example.com/notes.`;
    const result = await author.submit(aReviewSubmitInput({ body }));
    if (result.status !== "invalid") throw new Error(result.status);
    const [problem] = result.problems;
    expect(problem?.code).toBe("link");
    // The span points at the link, so the form can mark those words.
    expect(problem?.span && body.slice(...problem.span)).toMatch(
      /^https:\/\/example\.com\/notes/,
    );
    expect(
      await author.submit(aReviewSubmitInput({ body: "Great class." })),
    ).toEqual({
      status: "invalid",
      problems: [{ code: "too-short" }],
    });
    expect(ai.run).not.toHaveBeenCalled();
    expect(
      await env.DB.prepare("SELECT COUNT(*) AS n FROM reviews").first("n"),
    ).toBe(0);
    expect(
      await env.DB.prepare("SELECT COUNT(*) AS n FROM instructors").first("n"),
    ).toBe(0);
  });

  it("refuses words that are already up for this instructor", async () => {
    await author.submit(aReviewSubmitInput());
    const copy = aReviewSubmitInput({
      course: "CMSC330",
      body: aReviewSubmitInput().body.toUpperCase(),
    });
    expect(await reader.submit(copy)).toEqual({
      status: "invalid",
      problems: [{ code: "duplicate" }],
    });
    // Another instructor may get the same words.
    expect(
      (await reader.submit({ ...copy, reviewedName: "Clyde Kruskal" })).status,
    ).toBe("published");
  });

  it("answers 400 for a body far past the limit, and too-long up to it", async () => {
    expect(
      await author.submit(aReviewSubmitInput({ body: "a".repeat(2_500) })),
    ).toEqual({ status: "invalid", problems: [{ code: "too-long" }] });
    const response = await author.call(
      "reviews/submit",
      aReviewSubmitInput({ body: "a".repeat(4_001) }),
    );
    expect(response.status).toBe(400);
  });
});

describe("moderation", () => {
  it("holds what the models hold, and tells the author why", async () => {
    models("targets-person");
    const result = await author.submit(aReviewSubmitInput());
    expect(result).toEqual({
      status: "held",
      reviewId: idOf(result),
      reason: "targets-person",
    });
    expect((await list()).reviews).toEqual([]);
    expect((await mine(author))[0]).toMatchObject({
      status: "held",
      reason: "targets-person",
    });
    const [item] = await openQueue(admin);
    expect(item).toMatchObject({
      kind: "review",
      targetId: idOf(result),
      course: "CMSC351",
    });
  });

  it("removes clear spam and keeps it off the queue", async () => {
    models("spam");
    const result = await author.submit(aReviewSubmitInput());
    expect(result).toMatchObject({ status: "rejected", reason: "spam" });
    expect(await openQueue(admin)).toEqual([]);
    expect((await mine(author))[0]).toMatchObject({
      status: "rejected",
      reason: "spam",
    });
    // A removed review doesn't block writing a better one.
    models("clean");
    const again = await author.submit(aReviewSubmitInput({ body: BODY_2 }));
    expect(again.status).toBe("published");
    expect(idOf(again)).not.toBe(idOf(result));
  });

  it("publishes a held review when the owner approves it, and hides it again on undo", async () => {
    models("targets-person");
    const id = idOf(await author.submit(aReviewSubmitInput()));
    const [item] = await openQueue(admin);
    if (!item) throw new Error("expected a queue item");
    expect((await resolve(item.id, "approve")).status).toBe("ok");
    expect((await list()).reviews.map((r) => r.id)).toEqual([id]);
    await admin.json("admin/moderation/undo", { id: item.id });
    expect((await list()).reviews).toEqual([]);
    expect((await mine(author))[0]?.status).toBe("held");
  });

  it("keeps two decisions about one review apart, and undoes only the latest", async () => {
    models("targets-person");
    const id = idOf(await author.submit(aReviewSubmitInput()));
    const [first] = await openQueue(admin);
    if (!first) throw new Error("expected a queue item");
    await resolve(first.id, "approve");
    advance(HOUR);
    await edit(author, id, BODY_2);
    const [second] = await openQueue(admin);
    if (!second) throw new Error("expected the edit");
    await resolve(second.id, "remove");
    const { items } = QueueListResultSchema.parse(
      await admin.json("admin/moderation/queue", { status: "closed" }),
    );
    expect(
      Object.fromEntries(items.map((i) => [i.id, i.resolution?.decision])),
    ).toEqual({ [first.id]: "publish", [second.id]: "remove" });

    expect(await admin.json("admin/moderation/undo", { id: first.id })).toEqual(
      { status: "nothing-to-undo" },
    );
    expect(await openQueue(admin)).toEqual([]);
    await admin.json("admin/moderation/undo", { id: second.id });
    expect((await openQueue(admin)).map((i) => i.text)).toEqual([BODY_2]);
  });

  it("leaves up words the owner never judged when an older approval is undone", async () => {
    models("targets-person");
    const id = idOf(await author.submit(aReviewSubmitInput()));
    const [item] = await openQueue(admin);
    if (!item) throw new Error("expected a queue item");
    await resolve(item.id, "approve");
    models("clean");
    await edit(author, id, BODY_2);
    expect(await admin.json("admin/moderation/undo", { id: item.id })).toEqual({
      status: "nothing-to-undo",
    });
    expect((await list()).reviews.map((r) => r.body)).toEqual([BODY_2]);
    expect(await openQueue(admin)).toEqual([]);
  });

  it("says so of an approval whose words are long gone, too", async () => {
    models("targets-person");
    const edited = idOf(await author.submit(aReviewSubmitInput()));
    const same = idOf(
      await reader.submit(aReviewSubmitInput({ course: "CMSC330" })),
    );
    const items = await openQueue(admin);
    const itemOf = (id: string) => {
      const item = items.find((i) => i.targetId === id);
      if (!item) throw new Error("expected a queue item");
      return item;
    };
    await resolve(itemOf(edited).id, "approve");
    await resolve(itemOf(same).id, "approve");
    models("clean");
    advance(HOUR);
    await edit(author, edited, BODY_2);
    advance(31 * DAY);
    admin = await signIn("tadmin", "Test Admin");
    expect(await blankOldSnapshots(env.DB, now())).toBe(2);
    expect(
      await admin.json("admin/moderation/undo", { id: itemOf(edited).id }),
    ).toEqual({ status: "nothing-to-undo" });
    expect((await list()).reviews.map((r) => r.body)).toContain(BODY_2);
    expect(
      await admin.json("admin/moderation/undo", { id: itemOf(same).id }),
    ).toMatchObject({ status: "ok" });
  });

  it("lets the author edit a held review while it waits", async () => {
    models("targets-person");
    const id = idOf(await author.submit(aReviewSubmitInput()));
    models("clean");
    expect(await edit(author, id, BODY_2)).toEqual({
      status: "published",
      reviewId: id,
    });
    expect(await openQueue(admin)).toEqual([]);
    // Readers never saw the first words, so it isn't "edited".
    expect((await list()).reviews[0]).toMatchObject({
      body: BODY_2,
      edited: false,
    });
  });

  it("keeps a published review up while its edit waits, then applies the owner's call", async () => {
    const id = idOf(await author.submit(aReviewSubmitInput()));
    models("targets-person");
    expect(await edit(author, id, BODY_2)).toEqual({
      status: "held",
      reviewId: id,
      reason: "targets-person",
    });
    expect((await list()).reviews[0]?.body).toBe(aReviewSubmitInput().body);
    expect((await mine(author))[0]?.pendingEdit).toMatchObject({
      body: BODY_2,
      state: "waiting",
      reason: "targets-person",
    });

    const [item] = await openQueue(admin);
    if (!item) throw new Error("expected a queue item");
    expect(item.text).toBe(BODY_2);
    await resolve(item.id, "remove");
    // The edit goes; the review stays up with its old words.
    expect((await list()).reviews[0]?.body).toBe(aReviewSubmitInput().body);
    expect((await mine(author))[0]?.pendingEdit).toMatchObject({
      state: "rejected",
      reason: "admin",
    });

    await admin.json("admin/moderation/undo", { id: item.id });
    expect((await mine(author))[0]?.pendingEdit?.state).toBe("waiting");
    await resolve(item.id, "approve");
    expect((await list()).reviews[0]).toMatchObject({
      body: BODY_2,
      rating: 3,
      edited: true,
    });
    expect((await mine(author))[0]?.pendingEdit).toBeNull();
  });

  it("turns down an edit the models remove, keeping the review up", async () => {
    const id = idOf(await author.submit(aReviewSubmitInput()));
    models("spam");
    expect(await edit(author, id, BODY_2)).toMatchObject({
      status: "rejected",
      reason: "spam",
    });
    expect((await list()).reviews[0]?.body).toBe(aReviewSubmitInput().body);
  });

  it("retries a check that failed, and publishes through the handler when it passes", async () => {
    models("down");
    const result = await author.submit(aReviewSubmitInput());
    expect(result).toMatchObject({
      status: "held",
      reason: "model-unavailable",
    });
    // Waiting for the cron, not the owner.
    expect(await openQueue(admin)).toEqual([]);
    models("clean");
    advance(5 * 60_000);
    const retried = await retryHeld(apiEnv(), { now: now() });
    expect(retried).toMatchObject({ retried: 1, published: 1 });
    expect((await list()).reviews.map((r) => r.id)).toEqual([idOf(result)]);
  });

  it("never publishes words the models held, however the first answer and an edit overlap", async () => {
    whileReading(aReviewSubmitInput().body, async () => {
      const [held] = await mine(author);
      expect(await edit(author, held?.id ?? "", BAD)).toMatchObject({
        status: "held",
      });
    });
    expect(await author.submit(aReviewSubmitInput())).toMatchObject({
      status: "held",
      reason: "targets-person",
    });
    expect((await list()).reviews).toEqual([]);
    expect(await openQueue(admin)).toMatchObject([{ text: BAD }]);
  });

  it("keeps a second edit in the owner's queue when the first is answered late", async () => {
    const id = idOf(await author.submit(aReviewSubmitInput()));
    const second = `${aReviewSubmitInput().body} Now with a zebra.`;
    whileReading(BODY_2, async () => {
      expect(await edit(author, id, second)).toMatchObject({ status: "held" });
    });
    expect(await edit(author, id, BODY_2)).toMatchObject({ status: "held" });
    expect((await list()).reviews[0]?.body).toBe(aReviewSubmitInput().body);
    expect(await openQueue(admin)).toMatchObject([{ text: second }]);
  });

  it("never publishes an edit nobody has read, whatever a retry says of the old words", async () => {
    models("down");
    const id = idOf(await author.submit(aReviewSubmitInput()));
    models("clean");
    advance(5 * 60_000);
    whileReading(BAD, async () => {
      expect(await retryHeld(apiEnv(), { now: now() })).toMatchObject({
        published: 0,
        waiting: 1,
      });
      expect((await list()).reviews).toEqual([]);
    });
    expect(await edit(author, id, BAD)).toMatchObject({ status: "held" });
    expect((await list()).reviews).toEqual([]);
    expect(await openQueue(admin)).toMatchObject([{ text: BAD }]);
  });

  it("asks the owner again when the author edited what they approved", async () => {
    models("targets-person");
    const id = idOf(await author.submit(aReviewSubmitInput()));
    const [seen] = await openQueue(admin);
    if (!seen) throw new Error("expected a queue item");
    whileReading(BAD, async () => {
      // The edit is stored, and its own check is still running.
      expect(await resolve(seen.id, "approve")).toEqual({ status: "changed" });
      expect((await list()).reviews).toEqual([]);
      expect(await openQueue(admin)).toMatchObject([
        { id: seen.id, text: BAD },
      ]);
    });
    expect(await edit(author, id, BAD)).toMatchObject({ status: "held" });
    expect(await resolve(seen.id, "approve")).toMatchObject({ status: "ok" });
    expect((await list()).reviews).toMatchObject([{ body: BAD }]);
  });

  it("leaves nothing in the owner's queue of a review deleted while it was read", async () => {
    whileReading(BAD, async () => {
      const [held] = await mine(author);
      await author.json("reviews/delete", { reviewId: held?.id });
    });
    expect(await author.submit(aReviewSubmitInput({ body: BAD }))).toEqual({
      status: "not-found",
    });
    expect(await openQueue(admin)).toEqual([]);
  });

  it("leaves a review reported while its edit was read to the owner", async () => {
    const id = idOf(await author.submit(aReviewSubmitInput()));
    whileReading(BODY_2, () => report(reader, id, "threat"));
    expect(await edit(author, id, BODY_2)).toEqual({ status: "under-review" });
    expect((await list()).reviews).toEqual([]);
    expect(await openQueue(admin)).toMatchObject([
      { urgent: true, reasons: [{ code: "reported" }] },
    ]);
  });
});

describe("reports", () => {
  it("still reaches the owner when the first try failed after the report was saved", async () => {
    const id = idOf(await author.submit(aReviewSubmitInput()));
    const threat = { surface: "review", ref: id, reason: "threat", note: null };
    /** D1, failing on the first batch after the report is saved: the queue's. */
    const failing = new Proxy(env.DB, {
      get(db, key) {
        if (key === "batch")
          return async (statements: D1PreparedStatement[]) => {
            if (await db.prepare("SELECT 1 FROM reports").first())
              throw new Error("D1 went away");
            return db.batch(statements);
          };
        const value = Reflect.get(db, key);
        return typeof value === "function" ? value.bind(db) : value;
      },
    });
    await expect(
      reader.call("reports/create", threat, { DB: failing }),
    ).rejects.toThrow("D1 went away");
    expect(await openQueue(admin)).toEqual([]);

    expect(await report(reader, id, "threat")).toEqual({ status: "reported" });
    expect(await openQueue(admin)).toMatchObject([
      { targetId: id, urgent: true, reasons: [{ report: "threat" }] },
    ]);
    expect((await list()).reviews).toEqual([]);
    expect(await reviewRow(id)).toMatchObject({ report_count: 1 });
  });

  it("hides a review after three different people report it, until the owner decides", async () => {
    const id = idOf(await author.submit(aReviewSubmitInput()));
    expect(await report(author, id)).toEqual({ status: "own" });
    expect(await report(reader, id)).toEqual({ status: "reported" });
    // One report per person: asking again changes nothing.
    expect(await report(reader, id)).toEqual({ status: "reported" });
    expect(await reviewRow(id)).toMatchObject({
      report_count: 1,
      status: "published",
    });
    const [flagged] = await openQueue(admin);
    expect(flagged?.reasons).toEqual([
      {
        code: "reported",
        source: "reports",
        action: "flag",
        report: "off-topic",
      },
    ]);
    // While readers' reports wait, the author can't change what was reported.
    expect(await edit(author, id, BODY_2)).toEqual({ status: "under-review" });

    await report(await signIn("tthird"), id, "other");
    expect((await list()).reviews).toHaveLength(1);
    await report(await signIn("tfourth"), id);
    expect((await list()).reviews).toEqual([]);
    expect((await mine(author))[0]?.status).toBe("hidden");
    expect(
      (await decisionsFor(env.DB, "review", id)).map(
        (d) => `${d.stage}:${d.verdict}`,
      ),
    ).toEqual(["model:allow", "reports:hide"]);
    const queue = await openQueue(admin);
    expect(queue).toHaveLength(1);
    expect(queue[0]?.reasons.map((r) => `${r.report}:${r.action}`)).toEqual([
      "off-topic:hold",
      "other:hold",
    ]);

    // The owner approves: it's back, and those reports are settled.
    if (!queue[0]) throw new Error("expected a queue item");
    await resolve(queue[0].id, "approve");
    expect((await list()).reviews).toHaveLength(1);
    advance(HOUR);
    await report(await signIn("tfifth"), id);
    expect((await list()).reviews).toHaveLength(1);
  });

  it("hides at once for a threat, sorts it first, and the owner can remove it", async () => {
    const calm = idOf(
      await author.submit(
        aReviewSubmitInput({ reviewedName: "Clyde Kruskal" }),
      ),
    );
    models("targets-person");
    await reader.submit(aReviewSubmitInput({ body: BODY_2 }));
    models("clean");
    const id = idOf(await author.submit(aReviewSubmitInput()));
    advance(HOUR);
    await report(reader, calm);
    expect(await report(await signIn("tthird"), id, "threat")).toEqual({
      status: "reported",
    });
    expect((await list()).reviews).toEqual([]);
    const queue = await openQueue(admin);
    expect(queue[0]).toMatchObject({ targetId: id, urgent: true });
    if (!queue[0]) throw new Error("expected a queue item");
    await resolve(queue[0].id, "remove");
    expect((await mine(author)).find((r) => r.id === id)).toMatchObject({
      status: "rejected",
      reason: "admin",
    });
  });

  it("finds nothing to report among held, deleted or unknown reviews", async () => {
    models("targets-person");
    const held = idOf(await author.submit(aReviewSubmitInput()));
    expect(await report(reader, held)).toEqual({ status: "not-found" });
    expect(await report(reader, "AAAAAAAAAAAAAAAAAAAAAA")).toEqual({
      status: "not-found",
    });
    // Chat messages follow Chat's switch, off here (src/server/chat covers them).
    const chat = await reader.call("reports/create", {
      surface: "chat",
      ref: "202701:CMSC351:m1",
      reason: "spam",
      note: null,
    });
    expect(chat.status).toBe(503);
  });
});

describe("limits", () => {
  it("refuses an author the owner stopped", async () => {
    const until = new Date(now().getTime() + 30 * DAY).toISOString();
    await env.DB.prepare(
      "UPDATE users SET reviews_blocked_until = ?1 WHERE id = ?2",
    )
      .bind(until, author.id)
      .run();
    expect(await author.submit(aReviewSubmitInput())).toEqual({
      status: "blocked",
      until,
    });
  });

  it("allows ten new reviews a week", async () => {
    // Different instructors, so no one instructor sees a burst.
    const nth = (i: number, body: string) =>
      aReviewSubmitInput({
        reviewedName: `Visiting Lecturer ${i}`,
        course: `CMSC${400 + i}`,
        body,
      });
    for (let i = 0; i < 10; i++) {
      const result = await author.submit(nth(i, `${BODY_2} Course ${i}.`));
      expect(result.status).toBe("published");
      advance(HOUR);
    }
    expect(await author.submit(nth(10, `${BODY_2} Last.`))).toEqual({
      status: "limit",
      retryAfterSeconds: 7 * 24 * 3600 - 10 * 3600,
    });
    // Editing one of them is still fine.
    expect((await author.submit(nth(0, `${BODY_2} Edit.`))).status).toBe(
      "published",
    );
  });

  it("sends a burst of reviews for one instructor to the owner", async () => {
    for (let i = 0; i < 5; i++) {
      const person = await signIn(`tburst${i}`);
      const result = await person.submit(
        aReviewSubmitInput({ body: `${BODY_2} Burst ${i}.` }),
      );
      expect(result.status).toBe("published");
    }
    const sixth = await reader.submit(
      aReviewSubmitInput({ body: `${BODY_2} Burst 5.` }),
    );
    expect(sixth).toMatchObject({ status: "held", reason: "burst" });
    const [item] = await openQueue(admin);
    expect(item?.reasons).toEqual([
      { code: "burst", source: "system", action: "hold" },
    ]);
    // A retry can't publish it: it's the owner's.
    expect(await retryHeld(apiEnv(), { now: now() })).toMatchObject({
      retried: 0,
    });
    // Nor can an edit that passes: the owner sees the new words.
    const edited = `${BODY_2} Burst 5, edited.`;
    expect(await edit(reader, idOf(sixth), edited)).toMatchObject({
      status: "held",
      reason: "burst",
    });
    expect((await list()).reviews).toHaveLength(5);
    expect(await openQueue(admin)).toMatchObject([
      { id: item?.id, text: edited, reasons: [{ code: "burst" }] },
    ]);
  });

  it("sends one of a burst to the owner even when it's edited while it's read", async () => {
    for (let i = 0; i < 5; i++)
      await (await signIn(`tburst${i}`)).submit(
        aReviewSubmitInput({ body: `${BODY_2} Burst ${i}.` }),
      );
    const edited = `${BODY_2} Burst 5, edited.`;
    whileReading("Burst 5.", async () => {
      const [held] = await mine(reader);
      expect(await edit(reader, held?.id ?? "", edited)).toMatchObject({
        status: "held",
        reason: "burst",
      });
    });
    expect(
      await reader.submit(aReviewSubmitInput({ body: `${BODY_2} Burst 5.` })),
    ).toMatchObject({ status: "held", reason: "burst" });
    expect((await list()).reviews).toHaveLength(5);
    expect(await openQueue(admin)).toMatchObject([
      { text: edited, reasons: [{ code: "burst" }] },
    ]);
  });

  it("limits requests per person per hour", async () => {
    const short = aReviewSubmitInput({ body: "Too short." });
    for (let i = 0; i < 20; i++)
      expect((await author.submit(short)).status).toBe("invalid");
    const response = await author.call("reviews/submit", short);
    expect(response.status).toBe(429);
    // Someone else isn't affected.
    expect((await reader.submit(short)).status).toBe("invalid");
  });
});

describe("the owner's stop (V2 §7.5 rule 3)", () => {
  async function heldItem() {
    models("targets-person");
    const id = idOf(await author.submit(aReviewSubmitInput()));
    models("clean");
    const [item] = await openQueue(admin);
    if (!item) throw new Error("expected a queue item");
    return { id, item };
  }

  const stop = async (id: string) =>
    ResolveResultSchema.parse(
      await admin.json("admin/moderation/resolve", {
        id,
        textHash: await queuedTextHash(id),
        action: "remove",
        reason: "targets-person",
        authorAction: "stop",
      }),
    );

  it("shows the owner the instructor, rating, term and grade, never the author", async () => {
    const { item } = await heldItem();
    expect(item.review).toEqual({
      instructor: "Ada Brandt",
      rating: 4,
      termId: "202601",
      grade: "A-",
    });
    expect(JSON.stringify(item)).not.toContain(author.id);
    // A held edit shows the edit's numbers: that's what's waiting.
    const published = idOf(
      await reader.submit(aReviewSubmitInput({ course: "CMSC330" })),
    );
    models("targets-person");
    await edit(reader, published, BODY_2, 2);
    const waiting = (await openQueue(admin)).find(
      (i) => i.targetId === published,
    );
    expect(waiting?.review).toEqual({
      instructor: "Ada Brandt",
      rating: 2,
      termId: "202601",
      grade: null,
    });
  });

  it("stops the review's author for 30 days, and Undo lifts it", async () => {
    const { item } = await heldItem();
    const until = new Date(now().getTime() + 30 * DAY).toISOString();
    const result = await stop(item.id);
    expect(result).toMatchObject({
      status: "ok",
      item: { status: "closed", stoppedUntil: until },
    });
    expect(JSON.stringify(result)).not.toContain(author.id);
    expect(
      await author.submit(aReviewSubmitInput({ course: "CMSC330" })),
    ).toEqual({ status: "blocked", until });
    // What the author reads: when, not why.
    expect(writeResultWords({ status: "blocked", until })).toBe(
      "You can't write reviews until Mar 12.",
    );
    // Someone else can still write.
    expect(
      (await reader.submit(aReviewSubmitInput({ course: "CMSC330" }))).status,
    ).toBe("published");
    // Closed items keep saying so.
    const [closed] = QueueListResultSchema.parse(
      await admin.json("admin/moderation/queue", { status: "closed" }),
    ).items;
    expect(closed?.stoppedUntil).toBe(until);

    const undone = ResolveResultSchema.parse(
      await admin.json("admin/moderation/undo", { id: item.id }),
    );
    expect(undone).toMatchObject({
      status: "ok",
      item: { stoppedUntil: null },
    });
    expect(
      (
        await author.submit(
          aReviewSubmitInput({ course: "CMSC330", body: BODY_2 }),
        )
      ).status,
    ).toBe("published");
  });

  it("lifts a stop whose review was decided again since, and nothing else", async () => {
    const id = idOf(await author.submit(aReviewSubmitInput()));
    models("targets-person");
    await edit(author, id, BODY_2);
    models("clean");
    const [item] = await openQueue(admin);
    if (!item) throw new Error("expected the edit");
    expect((await stop(item.id)).status).toBe("ok");
    advance(HOUR);
    await report(reader, id, "threat");
    const [reported] = await openQueue(admin);
    if (!reported) throw new Error("expected the report");
    await resolve(reported.id, "approve");
    const before = (await list()).reviews;
    expect(before).toHaveLength(1);
    const undo = () => admin.json("admin/moderation/undo", { id: item.id });
    expect(await undo()).toEqual({ status: "stop-lifted" });
    expect((await list()).reviews).toEqual(before);
    expect(
      (
        await author.submit(
          aReviewSubmitInput({
            course: "CMSC330",
            body: "Clear notes, and the projects follow them closely.",
          }),
        )
      ).status,
    ).toBe("published");
    expect(await undo()).toEqual({ status: "nothing-to-undo" });
  });

  it("keeps a longer stop already running, and Undo leaves it", async () => {
    const { item } = await heldItem();
    const later = new Date(now().getTime() + 60 * DAY).toISOString();
    await env.DB.prepare(
      "UPDATE users SET reviews_blocked_until = ?1 WHERE id = ?2",
    )
      .bind(later, author.id)
      .run();
    expect((await stop(item.id)).status).toBe("ok");
    await admin.json("admin/moderation/undo", { id: item.id });
    expect(
      await env.DB.prepare(
        "SELECT reviews_blocked_until AS until FROM users WHERE id = ?1",
      )
        .bind(author.id)
        .first("until"),
    ).toBe(later);
  });

  it("undoes two stops on one author in either order, each lifting only its own", async () => {
    const blocked = () =>
      env.DB.prepare(
        "SELECT reviews_blocked_until AS until FROM users WHERE id = ?1",
      )
        .bind(author.id)
        .first("until");
    models("targets-person");
    await author.submit(aReviewSubmitInput());
    await author.submit(
      aReviewSubmitInput({ course: "CMSC330", body: BODY_2 }),
    );
    models("clean");
    const [first, second] = await openQueue(admin);
    if (!first || !second) throw new Error("expected two queue items");
    const a = await stop(first.id);
    advance(DAY);
    const b = await stop(second.id);
    if (a.status !== "ok" || b.status !== "ok") throw new Error("not stopped");
    expect(await blocked()).toBe(b.item.stoppedUntil);

    // The earlier one first: the later one still holds.
    await admin.json("admin/moderation/undo", { id: first.id });
    expect(await blocked()).toBe(b.item.stoppedUntil);
    await admin.json("admin/moderation/undo", { id: second.id });
    expect(await blocked()).toBeNull();

    // And the later one first: the earlier one takes over.
    await stop(first.id);
    const again = await stop(second.id);
    if (again.status !== "ok") throw new Error("not stopped");
    const earlier = (await admin.json("admin/moderation/queue", {
      status: "closed",
    })) as { items: { id: string; stoppedUntil: string | null }[] };
    const firstUntil = earlier.items.find(
      (i) => i.id === first.id,
    )?.stoppedUntil;
    await admin.json("admin/moderation/undo", { id: second.id });
    expect(await blocked()).toBe(firstUntil);
    await admin.json("admin/moderation/undo", { id: first.id });
    expect(await blocked()).toBeNull();
  });

  it("only stops with a removal, and has nobody to stop once the account is gone", async () => {
    const { id, item } = await heldItem();
    const approveAndStop = await admin.call("admin/moderation/resolve", {
      id: item.id,
      textHash: item.textHash,
      action: "approve",
      reason: "fine",
      authorAction: "stop",
    });
    expect(approveAndStop.status).toBe(400);
    // The purge leaves the review with no author (V2 §4.7).
    await env.DB.prepare("UPDATE reviews SET author_id = NULL WHERE id = ?1")
      .bind(id)
      .run();
    expect(await stop(item.id)).toMatchObject({
      status: "ok",
      item: { resolution: { decision: "remove" }, stoppedUntil: null },
    });
    for (const table of ["moderation_author_stops", "author_stops"])
      expect(
        await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first("n"),
        table,
      ).toBe(0);
  });
});

describe("the route table", () => {
  it("needs a session and our origin to write", async () => {
    expect((await call("reviews/submit", aReviewSubmitInput())).status).toBe(
      401,
    );
    expect(
      (
        await call("reports/create", {
          surface: "review",
          ref: "AAAAAAAAAAAAAAAAAAAAAA",
          reason: "other",
          note: null,
        })
      ).status,
    ).toBe(401);
    const crossSite = await handleCrossSite();
    expect(crossSite.status).toBe(403);
  });

  it("follows REVIEWS_ENABLED: off is unavailable, read lists but doesn't write", async () => {
    const id = idOf(await author.submit(aReviewSubmitInput()));
    for (const level of ["off", "nonsense"]) {
      const off = { REVIEWS_ENABLED: level };
      expect(
        (
          await call(
            "reviews/list",
            { instructorId: "brandt", course: null, cursor: null },
            "",
            off,
          )
        ).status,
      ).toBe(503);
      expect((await author.call("reviews/mine", {}, off)).status).toBe(503);
    }
    const read = { REVIEWS_ENABLED: "read" };
    expect(
      (
        await call(
          "reviews/list",
          { instructorId: "brandt", course: null, cursor: null },
          "",
          read,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await author.call(
          "reviews/submit",
          aReviewSubmitInput({ body: BODY_2 }),
          read,
        )
      ).status,
    ).toBe(503);
    expect(
      (
        await author.call(
          "reviews/edit",
          { reviewId: id, termId: null, rating: 1, grade: null, body: BODY_2 },
          read,
        )
      ).status,
    ).toBe(503);
    expect(
      (
        await reader.call(
          "reports/create",
          { surface: "review", ref: id, reason: "other", note: null },
          read,
        )
      ).status,
    ).toBe(200);
    expect(
      (await author.call("reviews/delete", { reviewId: id }, read)).status,
    ).toBe(200);
  });
});

function handleCrossSite(): Promise<Response> {
  return handleApi(
    new Request("http://localhost:3000/api/reviews/submit", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://evil.example",
        Cookie: author.cookie,
      },
      body: JSON.stringify(aReviewSubmitInput()),
    }),
    apiEnv(),
    { waitUntil: () => undefined },
    now(),
  );
}

describe("housekeeping", () => {
  it("clears rejected words after 30 days and removes deleted reviews", async () => {
    models("spam");
    const rejected = idOf(await author.submit(aReviewSubmitInput()));
    models("clean");
    const deleted = idOf(
      await author.submit(aReviewSubmitInput({ body: BODY_2 })),
    );
    await report(reader, deleted);
    await author.json("reviews/delete", { reviewId: deleted });
    advance(29 * DAY);
    await runDailyJob({ env: apiEnv() as unknown as Env, now: now() });
    expect(await reviewRow(rejected)).toMatchObject({
      body: aReviewSubmitInput().body,
    });
    advance(2 * DAY);
    await runDailyJob({ env: apiEnv() as unknown as Env, now: now() });
    expect(await reviewRow(rejected)).toMatchObject({
      status: "rejected",
      body: "",
    });
    expect(await reviewRow(deleted)).toBeNull();
    expect(
      await env.DB.prepare("SELECT COUNT(*) AS n FROM reports WHERE ref = ?1")
        .bind(deleted)
        .first("n"),
    ).toBe(0);
  });

  it("keeps a purged account's reviews up, without an author", async () => {
    const id = idOf(await author.submit(aReviewSubmitInput()));
    await markDeleting(env.DB, author.id, now());
    advance(8 * DAY);
    await runDailyJob({ env: apiEnv() as unknown as Env, now: now() });
    expect(
      await env.DB.prepare("SELECT id FROM users WHERE id = ?1")
        .bind(author.id)
        .first(),
    ).toBeNull();
    expect(await reviewRow(id)).toMatchObject({
      author_id: null,
      status: "published",
    });
    expect((await list()).reviews.map((r) => r.id)).toEqual([id]);
    expect(
      PublicReviewSchema.safeParse({
        ...(await list()).reviews[0],
        author: "x",
      }).success,
    ).toBe(false);
  });
});
