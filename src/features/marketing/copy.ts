import type { MarketingProduct } from "./products";

// The page's words (docs/DESIGN.md §8, "The marketing page"): the Guide's
// copy from the round-4 prototypes, the owner's pick, checked against what
// each product does today. SPEC §3.13: plain words, active voice,
// contractions, the glossary's terms.

export const HERO = {
  title: "Free planning tools for UMD students",
  lead: "Build your class schedule, check instructor ratings, chat with your classmates, plan all four years and keep ELMS due dates in one place. They share your courses, so you add them once.",
  /** Under the buttons, signed out. */
  note: "Schedule and Plan work without an account.",
  /** Under the button, signed in: never ask someone to sign in again. */
  noteSignedIn:
    "You're signed in, so your schedules and plans sync to your account.",
};

export interface Step {
  /** What it does for a UMD student, in one sentence. */
  one: string;
  facts: readonly string[];
  /** What to try on the screen beside it. */
  tryIt: string;
  /** `tryIt` for a finger, where it says to hover (a phone has no hover). */
  tryItTouch?: string;
}

// Each step's heading is the product's name: the sentence under it says
// what it does, so the heading never has to sell it.
export const STEPS: Record<MarketingProduct, Step> = {
  schedule: {
    one: "Build next semester's week from every section on Testudo, and see what doesn't work before registration opens.",
    facts: [
      "Overlaps and tight walks between buildings show up as you add sections, with a one-click fix when there is one.",
      "Watch a full section and we'll let you know when a seat opens. Seat counts refresh every 5 minutes.",
      "Give Generate the courses you need, and it builds the schedules that fit.",
    ],
    tryIt:
      "Try it: switch a section to fix a problem, or watch the full one for a seat.",
  },
  reviews: {
    one: "Read what UMD students said about a course and whoever's teaching it, next to the grades they got.",
    facts: [
      "One rating that counts Terpsicle's reviews and PlanetTerp's, and shows how it adds them up.",
      "PlanetTerp's grade distributions by instructor, with pluses, minuses and Ws.",
      "Reviews are anonymous to readers, moderators and the admin, and written from verified UMD accounts.",
    ],
    tryIt: "Try it: hover the 4.4 to see where it comes from.",
    tryItTouch: "Try it: tap the 4.4 to see where it comes from.",
  },
  chat: {
    one: "Every course and section has a chat room. Add the section to your schedule and you're in.",
    facts: [
      "A room for the whole course, one for each instructor's sections, and one for your section.",
      "Everyone shows up by their UMD name, and an automatic filter holds back abuse and spam.",
      "Rooms last for the term. You'll need to sign in with UMD to chat.",
    ],
    tryIt: "Try it: send a message. It stays on this page.",
  },
  plan: {
    one: "Lay out every semester to graduation, with your credits and GenEds adding up as you go.",
    facts: [
      "Paste your unofficial transcript and the semesters you've finished fill in. It never leaves your browser.",
      "Leave a CMSC4XX placeholder where you haven't picked yet. It counts 3 credits until you do.",
      "Prerequisites are checked against Testudo's own wording. Your degree audit still has the final say.",
    ],
    tryIt:
      "In your own plan, each semester's “View schedule” opens its courses in Schedule.",
  },
  todo: {
    one: "Every ELMS due date for the week, with your own tasks beside them.",
    facts: [
      "Paste your ELMS calendar link once. It's kept encrypted, and we never ask for your password.",
      "Add a task the way you'd say it: “PS3 due fri 11:59pm”.",
      "Turn on a notification for the evening before something's due.",
    ],
    tryIt: "Try it: check something off, then undo.",
  },
};

/**
 * Reviews while our pages are off (docs/decisions.md, "Reviews link out to
 * PlanetTerp"): the ratings and reviews are PlanetTerp's, shown where you
 * pick a section, and writing one happens there.
 */
export const REVIEWS_OUTSIDE: Step = {
  one: "See what UMD students said on PlanetTerp about whoever's teaching a section, while you're picking it.",
  facts: [
    "Each instructor's PlanetTerp rating sits beside their name in the section list.",
    "A preview shows their newest reviews and their grades in the course.",
    "Grade distributions by instructor, with pluses, minuses and Ws.",
  ],
  tryIt: "Try it: hover the 4.4 to see where it comes from.",
  tryItTouch: "Try it: tap the 4.4 to see where it comes from.",
};

/**
 * After the story: what someone deciding whether to try it wants to know.
 * Each fact is a short title and a sentence; `signedIn` replaces the
 * account's sentence once you're signed in.
 */
export const FACTS = {
  title: "Good to know",
  items: [
    {
      id: "free",
      title: "It's free",
      body: "There's no paid version.",
    },
    {
      id: "account",
      title: "No account to start",
      body: "Schedule and Plan keep your schedules and plans in this browser, and anyone can read reviews. Sign in with your UMD Google account to sync them and to use Chat, Todo and seat alerts.",
      signedIn:
        "You're signed in, so your schedules and plans sync, and Chat, Todo and seat alerts are on.",
    },
    {
      id: "data",
      title: "Where the data comes from",
      body: "Sections and seats come from Testudo, and ratings and grades from PlanetTerp. Terpsicle isn't affiliated with UMD.",
    },
    {
      id: "code",
      title: "Open source",
      body: "Every line is public, so you can check what it does with your data.",
    },
  ],
} as const;

/** Under the product screen: it's a sample, and nothing leaves the page. */
export const SCREEN_CAPTION =
  "A sample schedule for Spring 2027. Nothing here is saved or sent.";
