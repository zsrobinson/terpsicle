import { compareReviews, inBand, type TermGrades } from "~/core/reviews";
import type {
  CourseCode,
  LatestReviews,
  MyReview,
  PageReview,
  PageReviews,
  ReviewId,
  ReviewsPageInput,
} from "~/core/schema";
import { DataError } from "~/state/data-source";
import type { Reader } from "../data";
import type { StoreClient } from "../reviews-store";
import { SAMPLE_REVIEWS, SAMPLE_YOURS } from "./data/samples";
import type { DemoDept } from "./data/schema";
import { DEMO_DEPTS, demoDept, demoFile } from "./files";

// The demo's API: the sample reviews, and whatever you write, edit or take
// down while you look around. All of it lives in this tab and is gone on a
// reload; nothing is ever sent. It answers as the real API does, so the
// store, the form and the pages over it are the real ones.

let mine: MyReview[] = [...SAMPLE_YOURS];
let written = 0;

/** Tests start from the samples. */
export function resetDemo(): void {
  mine = [...SAMPLE_YOURS];
  written = 0;
}

/** One of yours as readers see it: no name on it, and only its month. */
const published = (r: MyReview): PageReview => ({
  id: r.id,
  instructorId: r.instructorId,
  course: r.course,
  termId: r.termId,
  rating: r.rating,
  grade: r.grade,
  body: r.body,
  createdMonth: r.createdAt.slice(0, 7),
  edited: r.editedAt !== null,
});

const everyone = (): PageReview[] => [
  ...mine.filter((r) => r.status === "published").map(published),
  ...SAMPLE_REVIEWS,
];

/** Whether a review's a sample, not something you just wrote here. */
export const isSample = (id: ReviewId) => id.startsWith("demoSample");

/** Whether the demo recorded a course. */
export async function hasCourse(code: CourseCode): Promise<boolean> {
  const dept = DEMO_DEPTS.find((d) => code.startsWith(d));
  if (!dept) return false;
  return (await demoDept(dept)).courses.some((c) => c.code === code);
}

/** The department an id belongs to, for who the server says you reviewed. */
async function instructorName(id: string, course: CourseCode) {
  const dept = DEMO_DEPTS.find((d) => course.startsWith(d));
  return dept ? (await demoDept(dept)).instructors[id]?.[0] : undefined;
}

export const demoClient: StoreClient = {
  reviews: {
    mine: async () => ({ reviews: mine }),
    submit: async ({ dept: _, instructorId, reviewedName, ...fields }) => {
      written += 1;
      const now = new Date().toISOString();
      const id = instructorId ?? "someone-new";
      const review: MyReview = {
        id: `demoWritten${String(written).padStart(11, "0")}`,
        instructorId: id,
        instructorName:
          (await instructorName(id, fields.course)) ?? reviewedName,
        reviewedName,
        ...fields,
        status: "published",
        reason: null,
        pendingEdit: null,
        createdAt: now,
        publishedAt: now,
        editedAt: null,
      };
      mine = [review, ...mine];
      return { status: "published", reviewId: review.id };
    },
    edit: async ({ reviewId, ...fields }) => {
      mine = mine.map((r) =>
        r.id === reviewId
          ? {
              ...r,
              ...fields,
              status: "published",
              editedAt: new Date().toISOString(),
            }
          : r,
      );
      return { status: "published", reviewId };
    },
    delete: async ({ reviewId }) => {
      mine = mine.filter((r) => r.id !== reviewId);
      return { status: "deleted" };
    },
  },
  reports: { create: async () => ({ status: "reported" }) },
};

/** `reviews/page`, over the samples and yours. */
async function pageReviews({
  instructorId,
  course,
  sort = "latest",
  rating,
}: ReviewsPageInput): Promise<PageReviews> {
  const about = everyone().filter(
    (r) =>
      (instructorId === null || r.instructorId === instructorId) &&
      (course === null || r.course === course),
  );
  const extra = await courseExtra();
  return {
    terpsicle: about
      .filter((r) => inBand(r.rating, rating))
      .sort(compareReviews(sort)),
    planetTerp: [],
    next: null,
    ...(instructorId === null
      ? { planetTerpCourse: course === extra.code ? extra.rating : null }
      : {}),
  };
}

async function latestReviews(limit: number): Promise<LatestReviews> {
  const terpsicle = everyone().sort(compareReviews("latest")).slice(0, limit);
  const depts = await Promise.all(DEMO_DEPTS.map(demoDept));
  const nameOf = (id: string) =>
    depts.map((d: DemoDept) => d.instructors[id]?.[0]).find(Boolean) ?? id;
  return {
    terpsicle,
    planetTerp: [],
    instructors: Object.fromEntries(
      terpsicle.map((r) => [r.instructorId, nameOf(r.instructorId)]),
    ),
  };
}

/** What only CMSC351 was recorded with: its own rating and grades by term. */
async function courseExtra() {
  const { code, rating, byTerm } = (await import("./data/cmsc351.json"))
    .default;
  return {
    code,
    rating,
    byTerm: byTerm.map(
      ([termId, instructorId, counts]) =>
        ({ termId, instructorId, counts }) as TermGrades,
    ),
  };
}

/**
 * What's been read, once it has been: the server's renders of the demo share
 * these, and a read on its way belongs to its request.
 */
const kept = new Map<string, unknown>();

/** Reads the recorded files as the real loaders read the published ones. */
export const demoReader: Reader = {
  source: {
    kind: "mock",
    readJson: async (key) => {
      const file = await demoFile(key);
      if (file === undefined)
        throw new DataError(key, "missing", `The demo has no ${key}`);
      return file;
    },
    readBinary: async (key) => {
      throw new DataError(key, "missing", `The demo has no ${key}`);
    },
  },
  // Recorded once, so a build of it holds for as long as the page does.
  memo: async <T>(key: string, load: () => Promise<T>) => {
    if (kept.has(key)) return kept.get(key) as T;
    const read = await load();
    kept.set(key, read);
    return read;
  },
  reviews: null,
  pageReviews,
  latestReviews,
  totals: async () => null,
  gradesByTerm: async (course) => {
    const extra = await courseExtra();
    return course === extra.code ? extra.byTerm : [];
  },
  knownDepts: null,
};

/** The courses the samples are about, most samples first: where to look. */
export function sampledCourses(): CourseCode[] {
  const counts = new Map<CourseCode, number>();
  for (const r of SAMPLE_REVIEWS)
    counts.set(r.course, (counts.get(r.course) ?? 0) + 1);
  return [...counts].sort(([, a], [, b]) => b - a).map(([code]) => code);
}
