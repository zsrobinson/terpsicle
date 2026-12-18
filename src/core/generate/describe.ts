import type { CatalogIndex } from "../catalog/catalog-index";
import type {
  CourseCode,
  Day,
  GeneratedPlan,
  GenItem,
  Minutes,
  SectionCode,
} from "../schema";

// What tells one generated plan from its neighbors in the list: the days it
// leaves free, which of the person's choices (pick-N and optional courses) it
// includes, and the sections where it differs from the top result.

const WEEKDAYS: readonly Day[] = ["M", "Tu", "W", "Th", "F"];

/** Weekdays with no class meeting in person or online at a set time. */
export function freeWeekdays(
  result: Pick<GeneratedPlan, "sections">,
  index: CatalogIndex,
): Day[] {
  const busy = new Set<Day>();
  for (const key of result.sections)
    for (const m of index.sections.get(key)?.section.meetings ?? [])
      if (m.timed) for (const d of m.days) busy.add(d);
  return WEEKDAYS.filter((d) => !busy.has(d));
}

/**
 * The courses the person left to the generator (pick-N groups and optional
 * courses) that this result includes, in request order.
 */
export function chosenCourses(
  result: Pick<GeneratedPlan, "sections">,
  items: readonly GenItem[],
): CourseCode[] {
  const open = new Set(
    items.flatMap((item) =>
      item.kind === "pick"
        ? item.courses.map((c) => c.courseCode)
        : item.kind === "wildcard" || item.required
          ? []
          : [item.courseCode],
    ),
  );
  if (open.size === 0) return [];
  const included = new Set(result.sections.map((k) => k.split("-")[0] ?? ""));
  return [...open].filter((code) => included.has(code));
}

/** Whether the request leaves anything to the generator to include or not. */
export function hasChoices(items: readonly GenItem[]): boolean {
  return items.some((i) => i.kind === "pick" || !i.required);
}

export type SectionDifference = {
  courseCode: CourseCode;
  sectionCode: SectionCode;
  /** Days it meets in person at a set time ("MWF"). */
  days: string;
  /** Days it meets online at a set time; hybrid sections split the week. */
  onlineDays: string;
  start: Minutes | null;
};

/**
 * Sections this result places differently from `top` (another section, or a
 * course `top` doesn't have), in the result's order, with their first timed
 * meeting so the list can say "ENGL101 9020 MF 11am".
 */
export function differencesFrom(
  result: Pick<GeneratedPlan, "sections">,
  top: Pick<GeneratedPlan, "sections">,
  index: CatalogIndex,
): SectionDifference[] {
  const topSections = new Set(top.sections);
  return result.sections.flatMap((key): SectionDifference[] => {
    if (topSections.has(key)) return [];
    const ref = index.sections.get(key);
    return ref ? [differenceOf(ref, timesOf(ref.section.meetings))] : [];
  });
}

type SectionRef = NonNullable<ReturnType<CatalogIndex["sections"]["get"]>>;
type Meeting = SectionRef["section"]["meetings"][number];
type MeetingTime = { day: Day; start: Minutes; end: Minutes; online: boolean };

/** Each day a section meets at a set time, in its meetings' order. */
function timesOf(meetings: readonly Meeting[]): MeetingTime[] {
  return meetings.flatMap((m) =>
    m.timed
      ? m.days.map((day) => ({
          day,
          start: m.start,
          end: m.end,
          online: m.online,
        }))
      : [],
  );
}

function differenceOf(
  ref: SectionRef,
  times: readonly MeetingTime[],
): SectionDifference {
  const daysOf = (online: boolean) =>
    [...new Set(times.flatMap((t) => (t.online === online ? [t.day] : [])))]
      .sort((a, b) => WEEK_ORDER.indexOf(a) - WEEK_ORDER.indexOf(b))
      .join("");
  return {
    courseCode: ref.course.code,
    sectionCode: ref.section.code,
    days: daysOf(false),
    onlineDays: daysOf(true),
    start: times[0]?.start ?? null,
  };
}

/**
 * The classes this result holds at a time `other` doesn't, each with only
 * the times that moved: a section whose discussion alone changed says the
 * discussion's. A section with no times where `other`'s has them is online.
 */
export function movedFrom(
  result: Pick<GeneratedPlan, "sections">,
  other: Pick<GeneratedPlan, "sections">,
  index: CatalogIndex,
): SectionDifference[] {
  const sign = (t: MeetingTime) =>
    `${t.day} ${t.start} ${t.end} ${t.online ? "online" : ""}`;
  const before = new Map<string, Set<string>>();
  for (const key of other.sections) {
    const ref = index.sections.get(key);
    if (ref)
      before.set(
        ref.course.code,
        new Set(timesOf(ref.section.meetings).map(sign)),
      );
  }
  return result.sections.flatMap((key): SectionDifference[] => {
    const ref = index.sections.get(key);
    if (!ref) return [];
    const was = before.get(ref.course.code);
    const times = timesOf(ref.section.meetings);
    const moved = times.filter((t) => !was?.has(sign(t)));
    const wentOnline = times.length === 0 && was?.size !== 0;
    return moved.length > 0 || wentOnline ? [differenceOf(ref, moved)] : [];
  });
}

const WEEK_ORDER: readonly Day[] = ["M", "Tu", "W", "Th", "F", "Sa", "Su"];

/** What a result's row can say about it, each as the words it's compared by. */
export type ResultFacts = {
  /** The courses it took where a choice was left open. */
  courses: string;
  /** Its days and hours. */
  shape: string;
  /** The number it's ranked by. */
  mark: string;
  /** How far it is from the open schedule. */
  apart: string;
};
export type ResultFact = keyof ResultFacts;

export type ResultRowFacts = {
  /**
   * What the row leads with: the first fact that tells it from the row
   * above. "sections" where an earlier row (`like`) has all the same facts,
   * so only its sections tell them apart.
   */
  lead: ResultFact | "sections";
  like: number | null;
  /**
   * The facts under it, without those every result shares. Under "sections",
   * its days and hours alone: the rest is what that earlier row says.
   */
  rest: ResultFact[];
};

const LEADS = ["courses", "shape", "mark"] as const;

/**
 * How a list of results says what makes each one different, instead of
 * repeating the same two lines down it: what every one shares, to say once
 * over the list, and each row's lead and the facts left for under it. The
 * first row leads with what tells it from the second.
 */
export function tellApart(list: readonly ResultFacts[]): {
  shared: ResultFact[];
  rows: ResultRowFacts[];
} {
  const [first] = list;
  const said = (facts: ResultFacts, kind: ResultFact) => facts[kind] !== "";
  const shared =
    first && list.length > 1
      ? (["shape", "courses", "mark", "apart"] as const).filter(
          (kind) =>
            said(first, kind) && list.every((r) => r[kind] === first[kind]),
        )
      : [];
  const seen = new Map<string, number>();
  const rows = list.map((facts, i): ResultRowFacts => {
    const key = LEADS.map((kind) => facts[kind]).join("\n");
    const like = seen.get(key) ?? null;
    if (like === null) seen.set(key, i);
    const beside = list[i === 0 ? 1 : i - 1];
    const lead =
      like !== null
        ? "sections"
        : (LEADS.find(
            (kind) =>
              said(facts, kind) && beside && beside[kind] !== facts[kind],
          ) ?? "shape");
    return {
      lead,
      like,
      rest: (lead === "sections"
        ? (["shape"] as const)
        : ([...LEADS, "apart"] as const)
      ).filter(
        (kind) => kind !== lead && !shared.includes(kind) && said(facts, kind),
      ),
    };
  });
  return { shared, rows };
}
