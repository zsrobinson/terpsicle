import type { IsoDate } from "../schema";
import type { HomeSnapshot } from "../schema/home-snapshot";
import {
  type CalloutFacts,
  type CalloutId,
  setupCallouts,
  showsSignIn,
} from "./callouts";

// Home's shape (docs/PRODUCT-MODEL.md §3, "/home"): which parts show, the
// Set up group's order, one column or two, and what waits under a part
// still loading. The page gathers what this device knows and the last
// visit's counts (Home's snapshot); this decides. The aim is that nothing
// painted moves: the columns are chosen at the first paint and kept for
// the visit, a count is remembered only once it's settled, and what's
// under a part that could still grow waits until it has answered.

/** A part that loads: still loading, failed, or its answer. */
type Loading<T> = T | "loading" | "failed";

export type HomeShapeFacts = {
  /** No plan anywhere on this device. */
  empty: boolean;
  /** The next term has a plan with courses: its part shows. */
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
  /** What the last visit settled on (Home's snapshot): its row counts and columns. */
  remembered: HomeSnapshot;
  /** The columns this visit painted with; null before its first paint. */
  decided: 1 | 2 | null;
};

export type HomeShape = {
  /** Now's parts after Today. */
  now: { week: boolean; chat: boolean };
  /** Next and beyond's parts. To review is always there: a phone's only way to Reviews. */
  next: { nextTerm: boolean; plan: boolean; reviews: true; setup: boolean };
  /** Set up's rows, in order. */
  setup: CalloutId[];
  /**
   * Two columns once Next and beyond has two parts or more. The first
   * paint's, kept for the visit; the first paint takes the last visit's,
   * since the device's plans and the terms aren't read yet.
   */
  columns: 1 | 2;
  /** What to keep for the next visit; null: not settled yet. */
  remember: { setup: number | null; columns: 1 | 2 | null };
  /**
   * Parts still loading whose rows no visit has held, or held as none:
   * whatever's under them waits, so their arriving moves nothing.
   */
  unsettled: { week: boolean; chat: boolean; review: boolean };
};

const NONE: ReadonlySet<string> = new Set();

/** Which parts show, in what order, and in how many columns. Pure. */
export function homeShape(facts: HomeShapeFacts): HomeShape {
  const remembered = facts.remembered.rows ?? {};
  const known = facts.ready && facts.dismissed !== null;
  const setup = known ? setupOrder(facts, facts.dismissed ?? NONE) : [];
  // Settled: every row Set up could have is known, Todo's and Chat's too.
  const settled =
    known &&
    facts.callouts.todo?.connected !== null &&
    facts.callouts.chat?.active !== null;
  // Before it settles: the last visit's settled count, or on a first visit,
  // what this device knows now, as if nothing had been closed.
  const setupRows = settled
    ? setup.length
    : (remembered.setup ?? setupOrder(facts, facts.dismissed ?? NONE).length);
  const parts = [facts.nextPlanned, facts.fourYear, true, setupRows > 0];
  const wanted = parts.filter(Boolean).length >= 2 ? 2 : 1;
  const columns = facts.decided ?? facts.remembered.columns ?? wanted;

  const week = facts.week?.state;
  const chat = facts.chat?.rows;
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
      nextTerm: facts.nextPlanned,
      plan: facts.fourYear,
      reviews: true,
      setup: setup.length > 0,
    },
    setup,
    columns,
    // `settled` takes the plans, the terms and the account too (`ready`),
    // so the columns kept are the ones every part asked for.
    remember: {
      setup: settled ? setup.length : null,
      columns: settled ? wanted : null,
    },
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
 * answer, last, so arriving late moves nothing. With no plan anywhere,
 * the page's empty state is already the way to the next term's.
 */
function setupOrder(
  facts: HomeShapeFacts,
  dismissed: ReadonlySet<string>,
): CalloutId[] {
  const late = (id: CalloutId) => id === "todo" || id === "chat";
  const ranked = setupCallouts(facts.callouts, dismissed, facts.today).filter(
    (id) => !(facts.empty && id === "next-term"),
  );
  return [
    ...(showsSignIn(facts.account, dismissed) ? (["sign-in"] as const) : []),
    ...ranked.filter((id) => !late(id)),
    ...ranked.filter(late),
  ];
}
