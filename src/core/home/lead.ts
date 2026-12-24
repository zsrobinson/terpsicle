import { type TermTags, upcomingTerms } from "../catalog/term-tag";
import { meetingSpan, seasonSpan } from "../catalog/terms";
import { addDays } from "../ics/dates";
import type {
  AcademicCalendar,
  DateSpan,
  IsoDate,
  Minutes,
  Plan,
  TermId,
  TravelSettings,
} from "../schema";
import type { CampusMap } from "../travel/campus";
import { inRegistrationSeason } from "./callouts";
import {
  classesOn,
  type DayOfClasses,
  NEXT_CLASS_DAY_MAX,
  nextClassDay,
  type TodayClass,
} from "./today";

// What Home leads with (docs/PRODUCT-MODEL.md §3, "/home"): the nearest thing
// on your schedule. Today's classes while any are left, else the next day that
// has some; between terms, the term to come, with its first day; with no
// schedule for either, the way to start one. Pure: the page passes the date,
// the plans and the calendars.

export type HomeLead =
  /** Classes left today. */
  | { readonly kind: "today"; readonly classes: readonly TodayClass[] }
  /** None left today: the next day with some. */
  | ({ readonly kind: "later" } & DayOfClasses)
  /** In session, but nothing meets in the next two weeks (all online, say). */
  | { readonly kind: "none" }
  /** Not in session: a term to come, and the first day it has classes. */
  | {
      readonly kind: "term";
      readonly plan: Plan;
      readonly first: DayOfClasses | null;
      /** It has had classes already, on a section's own dates: `first` is the next. */
      readonly begun: boolean;
    }
  /** No schedule to lead with: the term to start one for. */
  | { readonly kind: "start"; readonly termId: TermId | null };

export type HomeDay = {
  readonly lead: HomeLead;
  /** The term the line under the date is about, so the page names one now. */
  readonly statusTerm: TermId | null;
  /** Your classes in `statusTerm` are on, even on a day the term's own aren't. */
  readonly meeting: boolean;
  /** How today stands, where no class of today's is listed. */
  readonly note: string | null;
  /**
   * Where today's term is: its classes still to start, under way, or ended
   * with finals and grades to come, when work can still be due.
   */
  readonly phase: "ahead" | "classes" | "finals";
};

const published = (calendar: AcademicCalendar | null) =>
  calendar?.status === "published" ? calendar : null;

/**
 * The first to last day a plan's timed classes can meet (`meetingSpan`);
 * null without any.
 */
function planSpan(
  plan: Pick<Plan, "termId" | "courses">,
  calendar: AcademicCalendar | null,
): DateSpan | null {
  const spans = plan.courses.flatMap(({ snapshot }) =>
    snapshot?.meetings.some((m) => m.timed)
      ? [meetingSpan(snapshot.dates, plan.termId, calendar)]
      : [],
  );
  const start = spans.map((s) => s.start).sort()[0];
  const end = spans
    .map((s) => s.end)
    .sort()
    .at(-1);
  return start && end ? { start, end } : null;
}

/** Whether a plan's classes are on: `today` is in its span. */
export function planMeeting(
  plan: Pick<Plan, "termId" | "courses">,
  today: IsoDate,
  calendar: AcademicCalendar | null,
): boolean {
  const span = planSpan(plan, calendar);
  return span !== null && today >= span.start && today <= span.end;
}

/** A term's days of classes, and any its plan has before or after them. */
function classSpan(
  termId: TermId,
  plan: Plan | null,
  calendar: AcademicCalendar | null,
): { start: IsoDate; end: IsoDate | null } {
  const own = plan && planSpan(plan, calendar);
  const term = published(calendar);
  const start = term?.classesStart ?? seasonSpan(termId).start;
  const end = term?.classesEnd ?? null;
  return {
    start: own && own.start < start ? own.start : start,
    end: own && end && own.end > end ? own.end : end,
  };
}

const isFallOrSpring = (termId: TermId) => /0[18]$/.test(termId);

export function homeDay({
  today,
  minutes,
  termId,
  tags,
  calendars,
  planFor,
  travel,
  campus,
}: {
  today: IsoDate;
  /** Where campus's clock is. */
  minutes: Minutes;
  /** Today's term (`todayTerm`): the one in session, else the next to start. */
  termId: TermId | null;
  tags: TermTags;
  calendars: readonly AcademicCalendar[];
  /** A term's main plan; one with no courses counts as none. */
  planFor: (termId: TermId) => Plan | null;
  travel: TravelSettings;
  campus: CampusMap;
}): HomeDay {
  const calendarOf = (id: TermId) =>
    calendars.find((c) => c.termId === id) ?? null;
  const planned = (id: TermId | null) => {
    const plan = id === null ? null : planFor(id);
    return plan && plan.courses.length > 0 ? plan : null;
  };
  const calendar = termId === null ? null : calendarOf(termId);
  const plan = planned(termId);
  const span = termId === null ? null : classSpan(termId, plan, calendar);
  const waiting = span === null || today < span.start;
  const over = !waiting && today > (span.end ?? today);
  const phase = waiting ? "ahead" : over ? "finals" : "classes";

  // The first term to come with a schedule, no later than Next: a winter or
  // summer you're taking starts before the fall or spring after it.
  const soon = upcomingTerms(today, calendars);
  const nextPlan = (): Plan | null => {
    for (const id of soon.slice(0, soon.indexOf(tags.next ?? "") + 1)) {
      const ahead = id === termId ? null : planned(id);
      if (ahead) return ahead;
    }
    return null;
  };

  const leadTo = (ahead: Plan): HomeLead => ({
    kind: "term",
    plan: ahead,
    begun: planMeeting(ahead, today, calendarOf(ahead.termId)),
    first: firstClassDay(
      ahead,
      calendarOf(ahead.termId),
      travel,
      campus,
      today,
    ),
  });

  if (plan && phase === "classes") {
    const day = classesOn(plan, today, calendar, travel, campus);
    if (day.kind === "classes" && day.classes.some((c) => c.end > minutes))
      return {
        lead: { kind: "today", classes: day.classes },
        statusTerm: termId,
        meeting: true,
        note: null,
        phase,
      };
    const later = nextClassDay(plan, today, calendar, travel, campus);
    const note =
      day.kind === "classes"
        ? "Today's classes are done"
        : day.kind === "break"
          ? day.name
          : "No classes today";
    // Its last class is over, if the term's not quite (a section can end weeks
    // before it): finals are what's left, as the page says once the term's are.
    if (!later && lastClassOver(plan, today, calendar, travel, campus)) {
      const next = nextPlan();
      return {
        lead: next
          ? leadTo(next)
          : { kind: "start", termId: tags.next ?? termId },
        statusTerm: termId,
        meeting: false,
        note,
        phase: "finals",
      };
    }
    return {
      lead: later ? { kind: "later", ...later } : { kind: "none" },
      statusTerm: termId,
      meeting: true,
      note,
      phase,
    };
  }

  // A summer or winter you have no classes in isn't your term: the page is
  // about the fall or spring after it.
  const passing =
    termId !== null && !waiting && !plan && !isFallOrSpring(termId);
  const statusTerm = passing ? (tags.next ?? termId) : termId;
  const ahead = (waiting ? plan : null) ?? nextPlan();
  if (ahead)
    return {
      lead: leadTo(ahead),
      statusTerm,
      meeting: false,
      note: null,
      phase,
    };
  const next = tags.next;
  const forNext =
    next !== null &&
    (phase !== "classes" || passing || inRegistrationSeason(today, next));
  return {
    lead: { kind: "start", termId: forNext ? next : termId },
    statusTerm,
    meeting: false,
    note: null,
    phase,
  };
}

/**
 * Whether a plan that does meet has no class left in its term. One with no set
 * time (online, say) goes on to its section's last day, or the term's; in the
 * term's last two weeks that's as good as over.
 */
function lastClassOver(
  plan: Plan,
  today: IsoDate,
  calendar: AcademicCalendar | null,
  travel: TravelSettings,
  campus: CampusMap,
): boolean {
  const dates = published(calendar);
  if (dates === null) return false;
  const last = addDays(today, NEXT_CLASS_DAY_MAX);
  const untimed = plan.courses.some(
    ({ snapshot }) =>
      snapshot !== null &&
      !snapshot.meetings.some((m) => m.timed) &&
      (snapshot.dates?.end ?? dates.classesEnd) > today,
  );
  if (untimed && last < dates.classesEnd) return false;
  const span = planSpan(plan, dates);
  return (
    span !== null &&
    nextClassDay(plan, today, dates, travel, campus, span.end) === null &&
    firstClassDay(plan, dates, travel, campus, span.start) !== null
  );
}

/** The first day from `from` on that the plan has classes; null without published dates. */
function firstClassDay(
  plan: Plan,
  calendar: AcademicCalendar | null,
  travel: TravelSettings,
  campus: CampusMap,
  from: IsoDate,
): DayOfClasses | null {
  const dates = published(calendar);
  const span = dates && planSpan(plan, dates);
  if (!span) return null;
  const start = from > span.start ? from : span.start;
  return nextClassDay(
    plan,
    addDays(start, -1),
    dates,
    travel,
    campus,
    span.end,
  );
}
