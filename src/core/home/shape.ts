import type { IsoDate } from "../schema";
import type { HomeSnapshot } from "../schema/home-snapshot";
import {
  type CalloutFacts,
  type CalloutId,
  setupCallouts,
  showsSignIn,
} from "./callouts";

// Home's shape (docs/PRODUCT-MODEL.md §3, "/home"): which parts show, the
// Set up group's order, and what waits under a part still loading. The page
// gathers what this device knows and the last visit's counts (Home's
// snapshot); this decides. The aim is that nothing painted moves: a count is
// remembered only once it's settled, and what's under a part that could
// still grow waits until it has answered.

/** A part that loads: still loading, failed, or its answer. */
type Loading<T> = T | "loading" | "failed";

export type HomeShapeFacts = {
  /** The next term's schedule leads the page, or the way to start it does. */
  nextLeads: boolean;
  /** The next term has a plan with courses: its part shows, unless it leads. */
  nextPlanned: boolean;
  /** A four-year plan, with Plan on: its part shows. */
  fourYear: boolean;
  /** This week: null without Todo (off, or signed out); else Todo's answer. */
  week: { state: Loading<"connected" | "none"> } | null;
  /** Unread chat: null without Chat (off, signed out, no term); else its rows. */
  chat: { rows: Loading<number> } | null;
  /** To review's rows. */
  review: Loading<number>;
  /** What's set up, as far as it's known (`setupCallouts`'). */
  callouts: CalloutFacts;
  account: { signedIn: boolean; signInOn: boolean };
  /** The callouts you've closed: null until they can be read. */
  dismissed: ReadonlySet<string> | null;
  /** The terms and the account have answered: until then Set up shows nothing. */
  ready: boolean;
  today: IsoDate;
  /** What the last visit settled on (Home's snapshot): its row counts. */
  remembered: HomeSnapshot;
};

export type HomeShape = {
  /** Now's parts after Today. */
  now: { week: boolean; chat: boolean };
  /** Next and beyond's parts. */
  next: { nextTerm: boolean; plan: boolean; reviews: boolean };
  /** Set up's rows, in order. */
  setup: CalloutId[];
  /**
   * Parts still loading whose rows no visit has held, or held as none:
   * whatever's under them waits, so their arriving moves nothing.
   */
  unsettled: { week: boolean; chat: boolean; review: boolean };
};

/** Which parts show, and in what order. Pure. */
export function homeShape(facts: HomeShapeFacts): HomeShape {
  const remembered = facts.remembered.rows ?? {};
  const setup =
    facts.ready && facts.dismissed !== null
      ? setupOrder(facts, facts.dismissed)
      : [];
  const week = facts.week?.state;
  const chat = facts.chat?.rows;
  const review = facts.review;
  return {
    now: {
      // A part that failed shows, whatever the last visit had: it says so.
      week:
        week === "connected" ||
        week === "failed" ||
        (week === "loading" && remembered.week !== 0),
      chat:
        typeof chat === "number" ||
        chat === "failed" ||
        (chat === "loading" && remembered.chat !== 0),
    },
    next: {
      nextTerm: facts.nextPlanned && !facts.nextLeads,
      plan: facts.fourYear,
      // Nobody left to review is nothing to show.
      reviews:
        review === "failed" ||
        (review === "loading" ? (remembered.review ?? 0) > 0 : review > 0),
    },
    setup,
    unsettled: {
      week: week === "loading" && !(remembered.week ?? 0),
      chat: chat === "loading" && !(remembered.chat ?? 0),
      review: facts.review === "loading" && !(remembered.review ?? 0),
    },
  };
}

/**
 * Set up's rows: signing in first, signed out; then what's known at the
 * first paint, most useful first; Todo's and Chat's, which wait on an
 * answer, last, so arriving late moves nothing. Where the page leads with
 * the next term, that's already the way to it.
 */
function setupOrder(
  facts: HomeShapeFacts,
  dismissed: ReadonlySet<string>,
): CalloutId[] {
  const late = (id: CalloutId) => id === "todo" || id === "chat";
  const ranked = setupCallouts(facts.callouts, dismissed, facts.today).filter(
    (id) => !(facts.nextLeads && id === "next-term"),
  );
  return [
    ...(showsSignIn(facts.account, dismissed) ? (["sign-in"] as const) : []),
    ...ranked.filter((id) => !late(id)),
    ...ranked.filter(late),
  ];
}
