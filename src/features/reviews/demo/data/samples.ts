import type { MyReview, PublicReview } from "~/core/schema";

// The demo's reviews: sample text written for /reviews/demo, not by
// students, and marked "Sample" wherever it shows. The instructors are real,
// so a sample is only the student's own habits and the material: never how
// someone teaches, grades, paces or sets the work, and none is unkind.

/** A sample knows who it's about: this page mixes instructors. */
type SampleReview = PublicReview & { instructorId: string };

const sample = (
  n: number,
  instructorId: string,
  rest: Omit<PublicReview, "id" | "course" | "edited" | "createdMonth"> & {
    course?: string;
    edited?: boolean;
    month: string;
  },
): SampleReview => {
  const { month, course = "CMSC351", edited = false, ...said } = rest;
  return {
    id: `demoSampleReview${String(n).padStart(6, "0")}`,
    instructorId,
    course,
    createdMonth: month,
    edited,
    ...said,
  };
};

export const SAMPLE_REVIEWS: readonly SampleReview[] = [
  sample(1, "wyss-gallifent", {
    rating: 4.5,
    termId: "202608",
    grade: null,
    month: "2026-12",
    body: "Do the practice problems before you look at the solutions, even when you're sure you know where one's going. Recurrences felt like a magic trick until week four, and then they felt like bookkeeping.\n\nI started each homework the day I got it, because my best ideas came after a night's sleep.",
  }),
  sample(2, "kruskal", {
    rating: 4,
    termId: "202608",
    grade: null,
    month: "2026-12",
    body: "This is a math class about programs, not a programming class. Once I started writing proofs on paper instead of code in an editor, it clicked.",
  }),
  sample(3, "jiang_ting", {
    rating: 4,
    termId: "202601",
    grade: "B+",
    month: "2026-06",
    body: "Dynamic programming took me three tries. Drawing the whole table by hand, every cell, is what finally did it. Keep up with CMSC250's induction before you walk in and the first month is much calmer.",
  }),
  sample(4, "wyss-gallifent", {
    rating: 5,
    termId: "202508",
    grade: "A",
    month: "2026-01",
    body: "My favorite class in the major. You leave seeing loops everywhere, and with opinions about sorting that nobody at dinner asked for.",
  }),
  sample(5, "kruskal", {
    rating: 3.5,
    termId: "202508",
    grade: "B",
    month: "2026-01",
    body: "I took this with two other 300-levels and wouldn't do that again. My good weeks were the ones where I'd blocked out two evenings for it, so next time I'd do that from the start.",
  }),
  sample(6, "jiang_ting", {
    rating: 4.5,
    termId: "202501",
    grade: "A-",
    month: "2025-06",
    edited: true,
    body: "Find a study group in the first week. Explaining a proof to someone who isn't convinced is worth an hour of rereading it to yourself.",
  }),
  sample(7, "wyss-gallifent", {
    rating: 4,
    termId: "202501",
    grade: "B+",
    month: "2025-05",
    body: "The jump from CMSC250 is real but doable. Big O came quickly to me; saying exactly why an algorithm is right is what I had to practice.",
  }),
  sample(8, "franceschi_herve", {
    rating: 4.5,
    termId: "202408",
    grade: "A-",
    month: "2025-01",
    body: "Graphs were where it came together for me. Until then I'd been studying a pile of unrelated tricks, and then they weren't.",
  }),
  sample(9, "kruskal", {
    rating: 4,
    termId: "202408",
    grade: "A",
    month: "2024-12",
    body: "I came out of this much better at counting things, which sounds small and turned out to be most of my interviews.",
  }),
  sample(10, "wyss-gallifent", {
    rating: 5,
    termId: "202401",
    grade: "A",
    month: "2024-06",
    body: "Work small examples. n = 1, 2, 3, then guess, then prove it. I did that every time I got stuck, and it never let me down.",
  }),
  sample(11, "franceschi_herve", {
    rating: 3.5,
    termId: "202308",
    grade: "B-",
    month: "2024-01",
    body: "Harder than I planned for, and that's on me: I let the second homework slide. Next time I'd give it the hours I give a four-credit class.",
  }),
  sample(12, "teli", {
    rating: 4,
    termId: "202108",
    grade: "B+",
    month: "2022-01",
    body: "Make index cards. One algorithm a card, with its running time and the one sentence that explains it. I still have mine.",
  }),
  // About their other courses: only an instructor's own view shows these.
  sample(13, "wyss-gallifent", {
    course: "CMSC250",
    rating: 4.5,
    termId: "202401",
    grade: "A-",
    month: "2024-05",
    body: "Proofs stopped being scary for me somewhere in here. I went back to my notes all through CMSC351, so keep yours.",
  }),
  sample(14, "kruskal", {
    course: "CMSC451",
    rating: 4,
    termId: "202401",
    grade: "B+",
    month: "2024-05",
    body: "I took this because I missed thinking about CMSC351's problems. Rereading my old notes the week before gave me a head start.",
  }),
  sample(15, "teli", {
    course: "CMSC320",
    rating: 4.5,
    termId: "202008",
    grade: "A",
    month: "2021-01",
    body: "I worked with data I was already curious about, and the hours flew by. I still show people what I made.",
  }),
];

/** What "Yours" shows: one that's up, and one waiting for a person. */
export const SAMPLE_YOURS: readonly MyReview[] = [
  {
    id: "demoSampleYours0000001",
    instructorId: "wyss-gallifent",
    instructorName: "Justin Wyss-Gallifent",
    reviewedName: "Justin Wyss-Gallifent",
    course: "CMSC351",
    termId: "202608",
    rating: 4.5,
    grade: null,
    body: "I went to discussion with the homework already started, and having questions of my own made the difference.",
    status: "held",
    reason: null,
    pendingEdit: null,
    createdAt: "2026-12-19T17:00:00.000Z",
    publishedAt: null,
    editedAt: null,
  },
  {
    id: "demoSampleYours0000002",
    instructorId: "kruskal",
    instructorName: "Clyde Kruskal",
    reviewedName: "Clyde Kruskal",
    course: "CMSC250",
    termId: "202501",
    rating: 4,
    grade: "A-",
    body: "Truth tables came easily to me and induction didn't, so I'd start practicing that one early.",
    status: "published",
    reason: null,
    pendingEdit: null,
    createdAt: "2025-05-28T17:00:00.000Z",
    publishedAt: "2025-05-28T17:05:00.000Z",
    editedAt: null,
  },
];
