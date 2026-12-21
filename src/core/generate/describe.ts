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
// includes, and when the classes meet that its look-alikes hold elsewhere.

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

/** What a result that took none of the courses left open is filed under. */
export const NO_CHOICE = "none";

/** The "Includes" choice a result falls under: the open courses it takes. */
export function choiceKey(
  result: Pick<GeneratedPlan, "sections">,
  items: readonly GenItem[],
): string {
  return chosenCourses(result, items).join(" + ") || NO_CHOICE;
}

/** Where a schedule is in the list it was opened from, and what's beside it. */
export type ResultStep = {
  /** Counted from 1, in the list as filtered. */
  at: number;
  of: number;
  previous: string | null;
  next: string | null;
};

/**
 * The step before and after a schedule in the results as listed: best
 * first, and only those under `include` (null: all). One the filter leaves
 * out (a link to it) steps through every result. Null when it isn't there.
 */
export function resultStep(
  id: string,
  results: readonly Pick<GeneratedPlan, "id" | "sections">[],
  items: readonly GenItem[],
  include: string | null,
): ResultStep | null {
  const listed =
    include === null
      ? results
      : results.filter((r) => choiceKey(r, items) === include);
  const at = listed.findIndex((r) => r.id === id);
  if (at === -1)
    return include === null ? null : resultStep(id, results, items, null);
  return {
    at: at + 1,
    of: listed.length,
    previous: listed[at - 1]?.id ?? null,
    next: listed[at + 1]?.id ?? null,
  };
}

/** When one of a result's classes meets, where its neighbors' differ. */
export type ClassTime = {
  courseCode: CourseCode;
  sectionCode: SectionCode;
  /** Days it meets in person at a set time ("MWF"). */
  days: string;
  /** Days it meets online at a set time; hybrid sections split the week. */
  onlineDays: string;
  start: Minutes | null;
  /** Its time alone doesn't tell it apart, so its section number is said. */
  numbered?: boolean;
};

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

/** When it first meets, on the days it meets then: a discussion's day never reads as the lecture's. */
function classTimeOf(ref: SectionRef, all: readonly MeetingTime[]): ClassTime {
  const times = all.filter((t) => t.start === all[0]?.start);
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

const WEEK_ORDER: readonly Day[] = ["M", "Tu", "W", "Th", "F", "Sa", "Su"];

/** What a result's row can say about it, each as the words it's compared by. */
export type ResultFacts = {
  /** Its days and hours: every row's title. */
  shape: string;
  /** The number it's ranked by. */
  mark: string;
  /** The courses it took where a choice was left open; null where none was. */
  courses: readonly CourseCode[] | null;
};
/** The facts under a row's title, in the order they're said. */
export type ResultFact = "mark" | "courses";
const UNDER: readonly ResultFact[] = ["mark", "courses"];

/** A fact as the words it's compared by; "" where there's nothing to say. */
function factKey(facts: ResultFacts, kind: ResultFact): string {
  if (kind === "mark") return facts.mark;
  return facts.courses === null ? "" : `took ${facts.courses.join(" ")}`;
}

/** A row's second line: its own classes' times first, then its facts. */
export type ResultRowFacts = {
  classes: ClassTime[];
  facts: ResultFact[];
  /** The courses it took that `classes` doesn't name already. */
  courses: readonly CourseCode[];
};

type Told = Pick<GeneratedPlan, "sections"> & { facts: ResultFacts };

/**
 * A list of results as one anatomy down every row: the title is the week's
 * shape; under it, what tells the row from the others with that title, then
 * the facts that aren't the same for all. Those (`shared`) are said once,
 * over the list. A course a row's times have named isn't said again among
 * the courses it took.
 */
export function tellApart(
  list: readonly Told[],
  index: CatalogIndex,
): { shared: ResultFact[]; rows: ResultRowFacts[] } {
  const [first] = list;
  const shared =
    first && list.length > 1
      ? UNDER.filter(
          (kind) =>
            factKey(first.facts, kind) !== "" &&
            list.every(
              (r) => factKey(r.facts, kind) === factKey(first.facts, kind),
            ),
        )
      : [];
  const classes = new Map<Told, ClassTime[]>();
  for (const group of grouped(list, (r) => r.facts.shape))
    for (const [r, times] of tellingClasses(group, index))
      classes.set(r, times);
  return {
    shared,
    rows: list.map((r) => {
      const own = classes.get(r) ?? [];
      const took = r.facts.courses ?? [];
      const courses = took.filter(
        (code) => !own.some((t) => t.courseCode === code),
      );
      return {
        classes: own,
        facts: UNDER.filter(
          (kind) =>
            factKey(r.facts, kind) !== "" &&
            !shared.includes(kind) &&
            // Every course it took is named already.
            !(kind === "courses" && took.length > 0 && courses.length === 0),
        ),
        courses,
      };
    }),
  };
}

/**
 * The classes that tell results with one title apart, each result with its
 * own times for them. The class that tells the most apart first, said by
 * every one of them; then, only among those that still read alike, the next.
 * So a row says as few as it can, and rows that differ in one class say that
 * same class. Only the meetings that vary are said (a course whose discussion
 * alone moves says the discussion's), and where the courses a result took
 * already tell it apart, those say it. A course is said once: one that would
 * come again (its lecture, then its discussion) says its section's number
 * instead.
 */
function tellingClasses(
  group: readonly Told[],
  index: CatalogIndex,
): Map<Told, ClassTime[]> {
  const out = new Map<Told, ClassTime[]>();
  const split = (alike: readonly Told[]) => {
    if (alike.length < 2) return;
    const all = sectionsByCourse(alike, index).map(timesThatVary);
    const next =
      mostTelling(all, (t) => `${t.days || t.onlineDays}|${t.start}`) ??
      // Alike in every word, as two that meet at the same times on other
      // dates are: a section's number.
      mostTelling(
        all.map(
          (of) =>
            new Map([...of].map(([r, t]) => [r, { ...t, numbered: true }])),
        ),
        (t) => t.sectionCode,
      );
    if (!next) return;
    for (const part of next) {
      const again = [...part].some(([r, t]) =>
        out.get(r)?.some((c) => c.courseCode === t.courseCode),
      );
      for (const [r, t] of part)
        out.set(
          r,
          again
            ? (out.get(r) ?? []).map((c) =>
                c.courseCode === t.courseCode ? { ...c, numbered: true } : c,
              )
            : [...(out.get(r) ?? []), t],
        );
      const rest = again
        ? grouped([...part], ([, t]) => t.sectionCode)
        : [[...part]];
      for (const alikeStill of rest) split(alikeStill.map(([r]) => r));
    }
  };
  for (const alike of grouped(group, (r) => factKey(r.facts, "courses")))
    split(alike);
  return out;
}

/** The course whose times split the results into the most parts, split; null when none does. */
function mostTelling(
  all: readonly Map<Told, ClassTime>[],
  said: (t: ClassTime) => string,
): Map<Told, ClassTime>[] | null {
  let best: Map<Told, ClassTime>[] | null = null;
  for (const times of all) {
    const parts = grouped([...times], ([, t]) => said(t));
    if (parts.length > (best?.length ?? 1))
      best = parts.map((part) => new Map(part));
  }
  return best;
}

/** Each course's section in each result, for the courses they all have. */
function sectionsByCourse(
  alike: readonly Told[],
  index: CatalogIndex,
): Map<Told, SectionRef>[] {
  const out = new Map<CourseCode, Map<Told, SectionRef>>();
  for (const r of alike)
    for (const key of r.sections) {
      const ref = index.sections.get(key);
      if (!ref) continue;
      const of = out.get(ref.course.code) ?? new Map<Told, SectionRef>();
      out.set(ref.course.code, of.set(r, ref));
    }
  return [...out.values()].filter((of) => of.size === alike.length);
}

/** `items` in groups by `key`, both in the order they first come. */
function grouped<T>(items: readonly T[], key: (item: T) => string): T[][] {
  const out = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const group = out.get(k);
    if (group) group.push(item);
    else out.set(k, [item]);
  }
  return [...out.values()];
}

/** One course's times in each result, without the meetings they all share. */
function timesThatVary(of: Map<Told, SectionRef>): Map<Told, ClassTime> {
  const sign = (t: MeetingTime) =>
    `${t.day} ${t.start} ${t.end} ${t.online ? "online" : ""}`;
  const all = [...of.values()].map((ref) => timesOf(ref.section.meetings));
  const common = new Set((all[0] ?? []).map(sign));
  for (const times of all) {
    const here = new Set(times.map(sign));
    for (const s of common) if (!here.has(s)) common.delete(s);
  }
  return new Map(
    [...of].map(([r, ref]) => {
      const times = timesOf(ref.section.meetings);
      const own = times.filter((t) => !common.has(sign(t)));
      return [r, classTimeOf(ref, own.length > 0 ? own : times)];
    }),
  );
}
