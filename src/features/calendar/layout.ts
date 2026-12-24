// The calendar's model: what goes in which day column, at what time, and in
// which side-by-side lane. Pure, so it's memoized and benchmarked on its own.
// Domain answers come from core (week items, hour range, days, ghost groups
// and cap, fit, seats, connections); what's here is presentation layout.
import {
  type CatalogIndex,
  capGhosts,
  groupSectionsByTime,
  placedSections,
  type TimeGroup,
} from "~/core/catalog";
import {
  COURSE_PALETTE,
  colorForNewCourse,
  courseColors,
  courseMeetings,
  planCourseMeetings,
} from "~/core/color";
import type { FitContext } from "~/core/fit";
import type {
  Block,
  BuildingCode,
  Connection,
  Course,
  CourseCode,
  CourseColor,
  DateSpan,
  Day,
  Delivery,
  LocalId,
  MeetingKind,
  Minutes,
  Plan,
  Section,
  SectionCode,
  SectionKey,
} from "~/core/schema";
import { parseSectionKey, sectionKey } from "~/core/schema";
import { type SeatsMap, seatCounts, seatLevel } from "~/core/seats";
import {
  blockWeekItems,
  calendarDays,
  calendarHourRange,
  courseNoTimes,
  formatDays,
  formatTime,
  formatTimeRange,
  type HourRange,
  itemsOverlap,
  type Lane,
  type MeetingItem,
  type NoTimesReason,
  noTimesReason,
  packLanes,
  sectionWeekItems,
  type WeekItem,
} from "~/core/time";
import { shouldShowPill } from "~/core/travel/pill";

export interface Timed {
  day: Day;
  start: Minutes;
  end: Minutes;
}

/** A class meeting on one day. */
export interface ClassEntry extends Timed {
  kind: "class";
  /** Unique per section, meeting and day. */
  key: string;
  sectionKey: SectionKey;
  courseCode: CourseCode;
  sectionCode: SectionCode;
  meetingKind: MeetingKind;
  building: BuildingCode | null;
  room: string | null;
  online: boolean;
  /** The section's own dates (every summer section), null for the whole term. */
  dates: DateSpan | null;
  color: CourseColor;
  /** Just taken off the plan: drawn as a dashed outline with Undo (10C). */
  removed?: true;
}

/** A block of busy time on one day. Blocks have no place. */
export interface BlockEntry extends Timed {
  kind: "block";
  key: string;
  blockId: LocalId;
  label: string;
}

/** One ghost on one day: a group of time-identical sections of the ghost course. */
export interface GhostEntry extends Timed {
  kind: "ghost";
  key: string;
  /** The group's first section; switching picks it unless one is chosen. */
  sectionKey: SectionKey;
  sectionCodes: readonly SectionCode[];
  /**
   * Every section in it meets at the same times all week. False for ghosts
   * merged only because the day got too crowded to read.
   */
  sameTimes: boolean;
  /** The first section's instructors, "" for TBA. */
  instructors: string;
  meetingKind: MeetingKind;
  /** Every section in the group is full. */
  full: boolean;
  /** It overlaps a class or block in the plan. */
  overlaps: boolean;
  /** Prefer the class under this meeting. A merged label only names a shared clash. */
  overlapsWith: string | null;
  /** All the clashes for each section, including its other meetings. */
  conflicts: Readonly<Record<SectionCode, readonly string[]>>;
  /** The plan has another section of the course: picking this one switches to it. False when picking it adds the course. */
  switches: boolean;
  /** Drawn solid: it's being previewed. */
  previewed: boolean;
  /** Which of its sections is previewed, so the label can name it. */
  previewCode: SectionCode | null;
  /**
   * Drawn over a crowded stretch's merged ghost, at the previewed section's
   * own time, so a preview is never lost inside a merge. Not a target.
   */
  overlay?: boolean;
  /** One phrase per meeting so the picker wraps only between them. */
  when: Readonly<Record<SectionCode, readonly string[]>>;
  /** The part of the term it meets in; null for all of it, or a merge of several. */
  dates: DateSpan | null;
  /** Those dates by section, for the picker: only sections with their own. */
  datesOf: Readonly<Record<SectionCode, DateSpan>>;
  color: CourseColor;
}

export interface Pill {
  key: string;
  day: Day;
  /** Where to center it: halfway through the gap. */
  at: Minutes;
  connection: Connection;
}

export interface UntimedSection {
  sectionKey: SectionKey;
  courseCode: CourseCode;
  sectionCode: SectionCode;
  delivery: Delivery;
  /**
   * Why it has no time: Testudo lists no meetings (ask the department, as
   * course details says), it's online, or its times aren't set yet.
   */
  reason: NoTimesReason;
  color: CourseColor;
}

export interface DayColumn {
  day: Day;
  /** In lanes with the ghosts while they show (`packDay`), for a desktop-width column. */
  entries: Lane<ClassEntry | BlockEntry>[];
  ghosts: Lane<GhostEntry>[];
  /** Both unpacked, for packing again in a narrower column. */
  entryItems: (ClassEntry | BlockEntry)[];
  ghostItems: GhostEntry[];
  /** Only between back-to-back classes (`shouldShowPill`), and never over ghosts. */
  pills: Pill[];
}

export interface GhostSummary {
  courseCode: CourseCode;
  color: CourseColor;
  /** Groups drawn, in section order. */
  groups: readonly TimeGroup[];
  /** Groups beyond the cap: listed in the sidebar, not drawn. */
  overflow: number;
  /** The course's section in the plan, if it's placed. */
  placedCode: SectionCode | null;
  /** Every section the course has, placed or not. */
  sectionCount: number;
  /** Why none of them can be drawn, or null while one can. */
  noTimes: NoTimesReason | null;
}

export interface CalendarModel {
  days: Day[];
  startMinute: Minutes;
  endMinute: Minutes;
  /**
   * The hours the plan's own classes and blocks span: what the hours' height
   * fits to. Ghosts, arriving with their department, widen the grid past them
   * without changing that height, so the hour lines never move as they come in
   * (docs/RULES.md §1).
   */
  fitStartMinute: Minutes;
  fitEndMinute: Minutes;
  columns: DayColumn[];
  untimed: UntimedSection[];
  ghost: GhostSummary | null;
}

export interface CalendarInput {
  plan: Plan;
  index: CatalogIndex;
  blocks: readonly Block[];
  colors: Readonly<Partial<Record<CourseCode, CourseColor>>>;
  connections: readonly Connection[];
  /** The course whose other sections show as ghosts. */
  ghostCourse: Course | null;
  /** For ghost "Overlaps"; null while it can't be built yet. */
  fit: FitContext | null;
  seats: SeatsMap | null;
  /** A section of the ghost course to draw solid. */
  preview: SectionKey | null;
  /** The connection open in the sidebar: its pill shows even when it'd be hidden. */
  selectedConnection?: string | null;
  /**
   * A course just taken off the plan, still in `plan` so its slot stays,
   * drawn as an outline (./removed-in-place).
   */
  removed?: CourseCode | null;
}

function colorOf(
  code: CourseCode,
  colors: CalendarInput["colors"],
): CourseColor {
  return colors[code] ?? COURSE_PALETTE[0];
}

/**
 * Every course on screen gets a color: the plan's courses their own
 * (`courseColors`), and a ghost course not on the plan the one adding it
 * would give it (`colorForNewCourse`), so its ghosts show that color.
 */
function withResolvedColors(input: CalendarInput): CalendarInput {
  const schedule = input.plan.courses.map(planCourseMeetings);
  const ghost = input.ghostCourse;
  return {
    ...input,
    colors: {
      ...input.colors,
      ...courseColors(schedule, input.colors),
      ...(ghost
        ? {
            [ghost.code]: colorForNewCourse(
              ghost.code,
              courseMeetings(ghost),
              schedule,
              input.colors,
            ),
          }
        : {}),
    },
  };
}

function ghostEntries(input: CalendarInput): {
  entries: GhostEntry[];
  summary: GhostSummary | null;
} {
  const course = input.ghostCourse;
  if (!course) return { entries: [], summary: null };
  const placed = input.plan.courses.find((c) => c.courseCode === course.code);
  const placedCode = placed?.sectionCode ?? null;
  const groups = groupSectionsByTime(course, placedCode ? [placedCode] : []);
  const { shown, overflow } = capGhosts(groups);
  // A previewed section past the cap still gets drawn, so ↑/↓ and hovering
  // a section row in the sidebar always show something.
  const previewGroup = input.preview
    ? groups.find((g) =>
        g.sections.some(
          (s) => sectionKey(course.code, s.code) === input.preview,
        ),
      )
    : undefined;
  const drawn =
    previewGroup && !shown.includes(previewGroup)
      ? [...shown, previewGroup]
      : shown;
  const color = colorOf(course.code, input.colors);
  // Sibling sections often share the placed section's lecture. A ghost of that
  // shared meeting would sit on top of the person's own class and hide it, and
  // says nothing new, so it's left out; each ghost still shows where it
  // differs. A previewed section is drawn in full, except a meeting that is the
  // placed one (same time and room), which the placed class already shows.
  const placedSection = placedCode
    ? course.sections.find((s) => s.code === placedCode)
    : undefined;
  const placedItems = placedSection
    ? sectionWeekItems(course.code, placedSection)
    : [];
  const placedTimes = new Set(placedItems.map(meetingTimeKey));
  const placedMeetings = new Set(placedItems.map(meetingPlaceKey));
  const previewCode = input.preview
    ? (parseSectionKey(input.preview)?.sectionCode ?? null)
    : null;
  const entries: GhostEntry[] = [];
  const busy = input.fit?.busyExcept(course.code).itemsByDay;
  for (const group of drawn) {
    const rep = group.sections[0];
    if (!rep) continue;
    const key = sectionKey(course.code, rep.code);
    const times = meetingTimes(rep);
    const when = Object.fromEntries(group.sections.map((s) => [s.code, times]));
    // A group's sections share their dates too (`timeSignature`).
    const datesOf = Object.fromEntries(
      group.sections.flatMap((s) => (s.dates ? [[s.code, s.dates]] : [])),
    );
    const full =
      input.seats !== null &&
      group.sections.every(
        (s) =>
          seatLevel(
            seatCounts(input.seats, sectionKey(course.code, s.code)),
          ) === "full",
      );
    // A shared discussion may collide with a different class from each
    // lecture. Name what's in this slot first, and keep all the clashes
    // for the picker, even after equal times merge.
    const items = sectionWeekItems(course.code, rep);
    const clashes = items.map((item) =>
      (busy?.get(item.day) ?? [])
        .filter((other) => itemsOverlap(item, other))
        .map(({ source }) =>
          source.kind === "meeting" ? source.courseCode : source.label,
        ),
    );
    const names = [...new Set(clashes.flat())];
    const conflicts = Object.fromEntries(
      group.sections.map((s) => [s.code, names]),
    );
    for (const [i, item] of items.entries()) {
      if (
        group === previewGroup
          ? placedMeetings.has(meetingPlaceKey(item))
          : placedTimes.has(meetingTimeKey(item))
      )
        continue;
      entries.push({
        kind: "ghost",
        key: `ghost:${key}:${item.source.meetingIndex}:${item.day}`,
        day: item.day,
        start: item.start,
        end: item.end,
        sectionKey: key,
        sectionCodes: group.sections.map((s) => s.code),
        sameTimes: true,
        instructors: rep.instructors.join(", "),
        meetingKind: rep.meetings[item.source.meetingIndex]?.kind ?? "lecture",
        full,
        overlaps: names.length > 0,
        overlapsWith: clashes[i]?.[0] ?? names[0] ?? null,
        conflicts,
        switches: placedCode !== null,
        previewed: group === previewGroup,
        previewCode: group === previewGroup ? previewCode : null,
        when,
        dates: rep.dates ?? null,
        datesOf,
        color,
      });
    }
  }
  return {
    entries,
    summary: {
      courseCode: course.code,
      color,
      groups: shown,
      overflow: overflow.length,
      placedCode,
      sectionCount: course.sections.length,
      noTimes: courseNoTimes(course),
    },
  };
}

function meetingTimes(section: Section): string[] {
  return section.meetings.flatMap((m) =>
    m.timed ? [`${formatDays(m.days)} ${formatTimeRange(m.start, m.end)}`] : [],
  );
}

/** When, on which dates and where a meeting happens: the same meeting. */
function meetingPlaceKey(item: MeetingItem): string {
  return `${meetingTimeKey(item)}@${item.source.building ?? ""} ${item.source.room ?? ""}`;
}

/** When and on which dates a meeting happens, ignoring where. */
function meetingTimeKey(item: WeekItem): string {
  const dates = item.dates ? `${item.dates.start}/${item.dates.end}` : "";
  return `${item.day}:${item.start}-${item.end}:${dates}`;
}

/**
 * Past this many side-by-side ghosts, labels shrink to "03…" and stop
 * reading, so a crowded stretch of a day merges.
 */
export const MAX_GHOST_LANES = 3;

/** The narrowest a ghost can be and still show a section code ("0111") at 12px. */
export const MIN_GHOST_WIDTH = 40;

/**
 * How many ghosts fit side by side in a day column this wide: three on desktop,
 * fewer on a phone. Zero width means not measured yet (or a test DOM): keep the
 * default.
 */
export function ghostLanesFor(colWidth: number): number {
  if (colWidth <= 0) return MAX_GHOST_LANES;
  return Math.max(
    1,
    Math.min(MAX_GHOST_LANES, Math.floor(colWidth / MIN_GHOST_WIDTH)),
  );
}

function sameDates(a: DateSpan | null, b: DateSpan | null): boolean {
  return a?.start === b?.start && a?.end === b?.end;
}

/** Several ghosts drawn as one, picked from a popover like a time-identical group. */
function mergeGhosts(
  ghosts: readonly GhostEntry[],
  start: Minutes,
  end: Minutes,
): GhostEntry {
  // Callers pass at least two ghosts.
  const first = ghosts[0] as GhostEntry;
  const codes = [...new Set(ghosts.flatMap((g) => g.sectionCodes))].sort();
  const previewed = ghosts.find((g) => g.previewed);
  // At one time, the preview is exactly this box, so the box turns solid.
  // Merged across a stretch, the box isn't the preview's time: `packGhosts`
  // draws the preview over it instead.
  const exact = ghosts.every((g) => g.start === start && g.end === end);
  return {
    ...first,
    key: `merged:${first.day}:${start}:${ghosts.map((g) => g.key).join("|")}`,
    start,
    end,
    // Hovering previews a section inside, so the box stays put under the pointer.
    sectionKey: (previewed ?? first).sectionKey,
    sectionCodes: codes,
    sameTimes: false,
    instructors: [...new Set(ghosts.map((g) => g.instructors))].join(", "),
    meetingKind: ghosts.every((g) => g.meetingKind === first.meetingKind)
      ? first.meetingKind
      : "lecture",
    full: ghosts.every((g) => g.full),
    overlaps: ghosts.every((g) => g.overlaps),
    overlapsWith: ghosts.every((g) => g.overlapsWith === first.overlapsWith)
      ? first.overlapsWith
      : null,
    previewed: exact && previewed !== undefined,
    previewCode: exact ? (previewed?.previewCode ?? null) : null,
    conflicts: Object.assign({}, ...ghosts.map((g) => g.conflicts)),
    when: Object.assign({}, ...ghosts.map((g) => g.when)),
    dates: ghosts.every((g) => sameDates(g.dates, first.dates))
      ? first.dates
      : null,
    datesOf: Object.assign({}, ...ghosts.map((g) => g.datesOf)),
  };
}

/**
 * Ghosts at exactly the same time on a day, as one ghost: side by side they
 * only repeat each other. The popover lists each section with its other
 * meetings.
 */
function mergeSameTime(ghosts: readonly GhostEntry[]): GhostEntry[] {
  const byTime = new Map<string, GhostEntry[]>();
  for (const g of ghosts) {
    const at = `${g.start}-${g.end}`;
    const list = byTime.get(at);
    if (list) list.push(g);
    else byTime.set(at, [g]);
  }
  return [...byTime.values()].map((list) =>
    list.length === 1 && list[0]
      ? list[0]
      : mergeGhosts(list, list[0]?.start ?? 0, list[0]?.end ?? 0),
  );
}

type DayEntry = ClassEntry | BlockEntry;

type Slot = Timed & {
  ghost: GhostEntry | null;
  entry: DayEntry | null;
  /** A class of the ghost course itself: its lane comes first. */
  own: boolean;
};

/**
 * The day's classes, blocks and ghosts in one set of lanes, so a dimmed class
 * sits beside the ghosts it overlaps instead of under them (SPEC §3.3). In each
 * cluster the lanes are reordered: the ghost course's own class first, then the
 * plan's other classes and blocks, then ghosts.
 */
function packSlots(
  ghosts: readonly GhostEntry[],
  entries: readonly DayEntry[],
  ownCourse: CourseCode | null,
): Lane<Slot>[] {
  const packed = packLanes<Slot>([
    ...entries.map((entry) => ({
      day: entry.day,
      start: entry.start,
      end: entry.end,
      ghost: null,
      entry,
      own: entry.kind === "class" && entry.courseCode === ownCourse,
    })),
    ...ghosts.map((ghost) => ({
      day: ghost.day,
      start: ghost.start,
      end: ghost.end,
      ghost,
      entry: null,
      own: false,
    })),
  ]);
  for (const cluster of clusters(packed)) {
    const lanes = cluster[0]?.lanes ?? 0;
    if (lanes < 2) continue;
    const rank = (lane: number) =>
      cluster.some((s) => s.lane === lane && s.own)
        ? 0
        : cluster.some((s) => s.lane === lane && s.entry)
          ? 1
          : 2;
    const order = Array.from({ length: lanes }, (_, i) => i).sort(
      (a, b) => rank(a) - rank(b) || a - b,
    );
    const to = new Map(order.map((lane, i) => [lane, i]));
    for (const slot of cluster) slot.lane = to.get(slot.lane) ?? slot.lane;
  }
  return packed;
}

/** Lanes in a cluster that hold a ghost. */
function ghostLanes(cluster: readonly Lane<Slot>[]): number {
  return new Set(cluster.flatMap((s) => (s.ghost ? [s.lane] : []))).size;
}

/**
 * One day in lanes: the plan's classes and blocks, and the ghost course's
 * sections. Ghosts at the same time always merge. Where more than `maxLanes`
 * ghosts would still sit side by side, the crowded stretch merges into one
 * ghost. A preview merged into a stretch comes back as an `overlay` entry at
 * its own time, in the merged ghost's lane, so it's always visible.
 */
export function packDay(
  entries: readonly DayEntry[],
  ghosts: readonly GhostEntry[],
  maxLanes: number = MAX_GHOST_LANES,
  ownCourse: CourseCode | null = null,
): { entries: Lane<DayEntry>[]; ghosts: Lane<GhostEntry>[] } {
  const real = ghosts.filter((g) => !g.overlay);
  if (real.length === 0) return { entries: packLanes(entries), ghosts: [] };
  const sameTime = mergeSameTime(real);
  const out: GhostEntry[] = [];
  const previews = new Map<string, GhostEntry>();
  for (const cluster of clusters(packSlots(sameTime, entries, ownCourse))) {
    const inCluster = cluster.flatMap((slot) =>
      slot.ghost ? [slot.ghost] : [],
    );
    if (ghostLanes(cluster) <= maxLanes || inCluster.length < 2) {
      out.push(...inCluster);
      continue;
    }
    const merged = mergeGhosts(
      inCluster,
      Math.min(...inCluster.map((g) => g.start)),
      Math.max(...inCluster.map((g) => g.end)),
    );
    const previewed = inCluster.find((g) => g.previewed);
    if (previewed) previews.set(merged.key, previewed);
    out.push(merged);
  }
  const packed = packSlots(out, entries, ownCourse);
  const placedGhosts = packed.flatMap((slot) =>
    slot.ghost ? [{ ...slot.ghost, lane: slot.lane, lanes: slot.lanes }] : [],
  );
  const overlays = placedGhosts.flatMap((g) => {
    const previewed = previews.get(g.key);
    return previewed
      ? [
          {
            ...previewed,
            key: `overlay:${previewed.key}`,
            overlay: true,
            lane: g.lane,
            lanes: g.lanes,
          },
        ]
      : [];
  });
  return {
    entries: packed.flatMap((slot) =>
      slot.entry ? [{ ...slot.entry, lane: slot.lane, lanes: slot.lanes }] : [],
    ),
    ghosts: [...placedGhosts, ...overlays],
  };
}

/** One character of the ghosts' 12px mono, and a ghost's padding and border, in px. */
const GHOST_CHAR = 7.3;
const GHOST_PAD = 14;

/** About a letter of the count's 12px sans, with room to spare, and the gap before it. */
const COUNT_CHAR = 6.8;
const COUNT_GAP = 4;

/** Whether a ghost's count fits whole beside its codes in `room` px. */
export function ghostCountFits(
  text: string,
  count: string,
  room: number | null,
): boolean {
  return (
    room === null ||
    text.length * GHOST_CHAR + COUNT_GAP + count.length * COUNT_CHAR <= room
  );
}

interface GhostLabel {
  /** The part that must read: a code, a few, or a run of them, in the code face. */
  text: string;
  /** What the codes leave unsaid, in words: "5 sections", or "+4" where those don't fit. */
  count: string | null;
  /** Room for the instructor's line. */
  instructor: boolean;
}

/** Section numbers that follow on one another: 0101, 0102, 0103. */
function consecutive(codes: readonly SectionCode[]): boolean {
  return codes.every((code, i) => {
    if (i === 0) return true;
    const prev = Number(codes[i - 1]);
    return Number.isInteger(prev) && Number(code) === prev + 1;
  });
}

/**
 * The codes, shortest honest way: "0101–0105" for a run, "0102, 0201,
 * 0302" for a few that aren't (a range would claim 0103–0301 too), and
 * first–last past three.
 */
export function codeSpan(codes: readonly SectionCode[]): string {
  if (codes.length <= 1) return codes[0] ?? "";
  if (codes.length <= 3 && !consecutive(codes)) return codes.join(", ");
  return `${codes[0]}–${codes[codes.length - 1]}`;
}

/**
 * What a ghost says at its width, one notation for every group: its codes
 * and, after a run, how many that is ("0101–0105  5 sections"). A few
 * codes named each ("0701, 1501") need no count. Where either is too long,
 * the first code and how many more ("0101 +4"), as the week's "+N" blocks
 * say it. Width null: not measured, so everything.
 */
export function ghostLabel(
  entry: Pick<GhostEntry, "sectionCodes" | "previewCode">,
  width: number | null,
): GhostLabel {
  const codes = entry.sectionCodes;
  const first = codes[0] ?? "";
  const room = width === null ? null : width - GHOST_PAD;
  const fits = (text: string) =>
    room === null || text.length * GHOST_CHAR <= room;
  if (codes.length <= 1)
    return { text: first, count: null, instructor: fits(first) };
  const more = `+${codes.length - 1}`;
  // One of them is previewed: name it, not the group.
  if (entry.previewCode)
    return { text: entry.previewCode, count: more, instructor: false };
  const span = codeSpan(codes);
  const count = span.includes("–") ? `${codes.length} sections` : null;
  if (count ? ghostCountFits(span, count, room) : fits(span))
    return { text: span, count, instructor: true };
  return { text: first, count: more, instructor: false };
}

/**
 * A time's width in the calendar's 12px text, in px: a little over each
 * character's drawn width ("m" is widest), so a time that's drawn is never
 * cut.
 */
function clockWidth(text: string): number {
  let width = 0;
  for (const ch of text)
    width +=
      ch === "m"
        ? 11.5
        : ch === ":"
          ? 4.1
          : ch === "–"
            ? 8.4
            : /\d/.test(ch)
              ? 6.8
              : 7;
  // Text renders a few percent wider in some browsers: room to spare.
  return width * 1.04 + 0.5;
}

/**
 * A class or block's time line for its width: the range when it fits, else its
 * start ("9:30am"), else nothing: the block's height and the hour lines already
 * show the end.
 */
export function clockLabel(
  start: number,
  end: number,
  width: number | null,
  pad: number,
): string | null {
  const fits = (text: string) =>
    width === null || clockWidth(text) + pad <= width;
  const range = formatTimeRange(start, end);
  if (fits(range)) return range;
  const first = formatTime(start);
  return fits(first) ? first : null;
}

/** Packed items split back into their overlap clusters. */
function clusters<T>(packed: readonly Lane<T & Timed>[]): Lane<T & Timed>[][] {
  const sorted = [...packed].sort((a, b) => a.start - b.start);
  const groups: Lane<T & Timed>[][] = [];
  let end = Number.NEGATIVE_INFINITY;
  for (const item of sorted) {
    const current = groups.at(-1);
    if (current && item.start < end) {
      current.push(item);
      end = Math.max(end, item.end);
    } else {
      groups.push([item]);
      end = item.end;
    }
  }
  return groups;
}

/**
 * The hours the plan's own classes and blocks span, from what it saved (each
 * placed section's snapshot), so the week can paint at its fitted hours before
 * the catalog is in (docs/RULES.md §1). Null while a placed course has no
 * snapshot yet (a shared link's). The loaded model's
 * `fitStartMinute`/`fitEndMinute` agree with it.
 */
export function planHours(
  plan: Pick<Plan, "courses">,
  blocks: readonly Block[],
): HourRange | null {
  const items: { start: Minutes; end: Minutes }[] = [];
  for (const course of plan.courses) {
    if (course.sectionCode === null) continue;
    if (!course.snapshot) return null;
    for (const m of course.snapshot.meetings)
      if (m.timed && m.days.length > 0)
        items.push({ start: m.start, end: m.end });
  }
  for (const block of blocks) items.push(...blockWeekItems(block));
  return calendarHourRange(items);
}

/** Everything the calendar draws for one plan state. */
export function buildCalendarModel(given: CalendarInput): CalendarModel {
  const input = withResolvedColors(given);
  const classes: ClassEntry[] = [];
  const untimed: UntimedSection[] = [];
  for (const ref of placedSections(input.plan, input.index)) {
    const { course, section, key } = ref;
    const color = colorOf(course.code, input.colors);
    const reason = noTimesReason(section);
    if (reason) {
      // A removed course's outline is only for a slot on the grid.
      if (course.code === input.removed) continue;
      untimed.push({
        sectionKey: key,
        courseCode: course.code,
        sectionCode: section.code,
        delivery: section.delivery,
        reason,
        color,
      });
      continue;
    }
    for (const item of sectionWeekItems(course.code, section)) {
      const meeting = section.meetings[item.source.meetingIndex];
      classes.push({
        kind: "class",
        key: `${key}:${item.source.meetingIndex}:${item.day}`,
        day: item.day,
        start: item.start,
        end: item.end,
        sectionKey: key,
        courseCode: course.code,
        sectionCode: section.code,
        meetingKind: meeting?.kind ?? "lecture",
        building: item.source.building,
        room: item.source.room,
        online: meeting?.online ?? false,
        dates: item.dates,
        color,
        ...(course.code === input.removed ? { removed: true as const } : {}),
      });
    }
  }
  const blocks: BlockEntry[] = input.blocks.flatMap((block) =>
    blockWeekItems(block).map((item) => ({
      kind: "block" as const,
      key: `${block.id}:${item.day}`,
      day: item.day,
      start: item.start,
      end: item.end,
      blockId: block.id,
      label: block.label,
    })),
  );
  const { entries: ghosts, summary } = ghostEntries(input);

  const everything: Timed[] = [...classes, ...blocks, ...ghosts];
  const ghostsOn = (day: Day) => ghosts.filter((g) => g.day === day);
  // Pills sit on ghost labels, and while comparing sections the travel of
  // the current ones is beside the point.
  const pills = summary
    ? []
    : input.connections.filter(
        (c) => shouldShowPill(c) || c.id === input.selectedConnection,
      );
  // A placed course whose department isn't in yet holds its saved hours,
  // so the week doesn't fit to the departments that came first and then
  // refit as the last arrives (8am–5pm, then 8am–6pm).
  const pending = input.plan.courses.flatMap((c) =>
    c.sectionCode !== null &&
    c.snapshot &&
    !input.index.courses.has(c.courseCode)
      ? c.snapshot.meetings.flatMap((m) =>
          m.timed && m.days.length > 0 ? [{ start: m.start, end: m.end }] : [],
        )
      : [],
  );
  const hours = calendarHourRange([...everything, ...pending]);
  const fit = calendarHourRange([...classes, ...blocks, ...pending]);
  const days = calendarDays(everything);

  const columns: DayColumn[] = days.map((day) => {
    const ghostItems = ghostsOn(day);
    const entryItems = [
      ...classes.filter((c) => c.day === day),
      ...blocks.filter((b) => b.day === day),
    ];
    return {
      day,
      ...packDay(
        entryItems,
        ghostItems,
        MAX_GHOST_LANES,
        summary?.courseCode ?? null,
      ),
      entryItems,
      ghostItems,
      pills: pills
        .filter((c) => c.day === day)
        .map((connection) => ({
          key: connection.id,
          day,
          at: (connection.from.time + connection.to.time) / 2,
          connection,
        })),
    };
  });

  return {
    days,
    startMinute: hours.start,
    endMinute: hours.end,
    fitStartMinute: fit.start,
    fitEndMinute: fit.end,
    columns,
    untimed,
    ghost: summary,
  };
}

/**
 * The previewable sections, in section order, for ↑/↓: the placed section
 * first (so ↑/↓ starts from where you are), then each drawn ghost group's
 * first section.
 */
export function previewOrder(
  ghost: GhostSummary | null,
): readonly SectionKey[] {
  if (!ghost) return [];
  const keys = ghost.groups.flatMap((g) =>
    g.sections[0] ? [sectionKey(ghost.courseCode, g.sections[0].code)] : [],
  );
  const placed = ghost.placedCode
    ? sectionKey(ghost.courseCode, ghost.placedCode)
    : null;
  if (!placed) return keys;
  const all = [...keys, placed];
  return all.sort();
}

/** The next preview for ↑ (-1) or ↓ (+1), wrapping around. */
export function stepPreview(
  order: readonly SectionKey[],
  current: SectionKey | null,
  step: 1 | -1,
): SectionKey | null {
  if (order.length === 0) return null;
  const i = current ? order.indexOf(current) : -1;
  if (i === -1) return order[step === 1 ? 0 : order.length - 1] ?? null;
  return order[(i + step + order.length) % order.length] ?? null;
}

/**
 * The pills to draw while a course's sections show as ghosts: only those
 * touching that course. The rest would sit on top of the sections being
 * compared.
 */
export function pillsWhileComparing(
  pills: readonly Pill[],
  ghostCourse: CourseCode | null,
): readonly Pill[] {
  if (!ghostCourse) return pills;
  const touches = (key: string) => key.startsWith(`${ghostCourse}-`);
  return pills.filter(
    (p) =>
      touches(p.connection.from.sectionKey) ||
      touches(p.connection.to.sectionKey),
  );
}

/** A vertical span on screen, in px. */
export interface Span {
  top: number;
  bottom: number;
}

/** The space a ghost scrolled to keeps from the edge, in px. */
const SCROLL_MARGIN = 8;

/**
 * How far to scroll the calendar so a ghost shows: 0 when any ghost is already
 * in the visible band, otherwise enough to bring the first one just under its
 * top. A phone's drawer at half covers the lower part of the calendar. With
 * `whole`, a sliver doesn't count: the first one comes all the way into view,
 * by as little as that takes (a section just added). With `every`, all of them
 * must be wholly in view, or the first comes just under the top (an open option
 * is seen from its first class).
 */
export function ghostScrollDelta(
  ghosts: readonly Span[],
  view: Span,
  { whole = false, every = false }: { whole?: boolean; every?: boolean } = {},
): number {
  if (ghosts.length === 0 || view.bottom <= view.top) return 0;
  const top = view.top + SCROLL_MARGIN;
  const bottom = view.bottom - SCROLL_MARGIN;
  const inside = (g: Span) => g.top >= top && g.bottom <= bottom;
  const first = ghosts.reduce((a, g) => (g.top < a.top ? g : a));
  if (every)
    return ghosts.every(inside) || Math.abs(first.top - top) < 1
      ? 0
      : first.top - top;
  const inView = ghosts.some((g) =>
    whole ? inside(g) : g.bottom > top && g.top < bottom,
  );
  if (inView) return 0;
  // Below the band, and short enough to fit: just far enough to show it all.
  if (whole && first.top > top && first.bottom - first.top <= bottom - top)
    return first.bottom - bottom;
  return first.top - top;
}

/** A box on a day's column, in px from its top left. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The drawn pill's height at 16px text, in px (inside its 24px target). */
export const PILL_HEIGHT = 20;

/**
 * About a pill's drawn width with its minutes at 16px text, in px: its icon,
 * gap, padding and border, and a little over its words, so the room it's
 * weighed for is never less than it takes.
 */
export function pillWidth(walkMinutes: number | null): number {
  return walkMinutes === null ? 28 : 28 + 6.7 * `${walkMinutes} min`.length;
}

/**
 * Where an item in a lane is drawn on its day's column, in px: as
 * `laneStyle` (entries.tsx) draws it, 1px in from its time at the top and
 * bottom, never under 8px tall, and 2px in from its lane's sides.
 */
export function laneBox(
  item: Lane<Timed>,
  yOf: (minute: number) => number,
  colWidth: number,
): Box {
  const top = yOf(item.start) + 1;
  return {
    left: (item.lane / item.lanes) * colWidth + 2,
    right: ((item.lane + 1) / item.lanes) * colWidth - 2,
    top,
    bottom: top + Math.max(8, yOf(item.end) - top - 1),
  };
}

/**
 * A walk as the column draws it: a pill in its gap (`x` across the column,
 * 0.5 centred, and `top` its centre in px), or, for the tight and
 * not-enough walks into one class whose pills don't fit, one warning badge
 * in that class's bottom-right corner (`box`, in px on the column): the worst
 * of them shows, and its name lists them all.
 */
export type PlacedWalk =
  | { form: "pill"; pill: Pill; x: number; top: number }
  | {
      form: "badge";
      key: string;
      /** Worst first, then in the day's order. */
      walks: readonly Pill[];
      /** The block it sits in: a class's key, or a "+N" block's. */
      target: string;
      verdict: "tight" | "insufficient";
      /** In its block's bottom-right corner, where its words leave room. */
      box: Box;
      /**
       * Else riding its top-right corner, over its top padding and the gap
       * above, where that's clear; null where it isn't.
       */
      over: Box | null;
    };

/** One letter of the calendar's 12px mono, in px. */
export const CODE_CHAR = 7.3;

/** `text-2xs` against `text-xs`: its letters, and its line. */
export const SMALL = { char: 10 / 12, line: 13 / 16 } as const;

/** `text-sm` against `text-xs`: its letters, and its line. */
export const LARGE = { char: 14 / 12, line: 20 / 16 } as const;

/** A walk badge's box, in px: its button, inside its class's corner. */
export const BADGE_SIZE = 16;

const meets = (a: Box, b: Box) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

const WORSE = { insufficient: 2, tight: 1 } as const;

/** A walk the grid draws: tight, or not enough time. */
const worrying = (c: Connection) =>
  c.verdict === "tight" || c.verdict === "insufficient";

/**
 * The walks a day's column draws, and where. Pure. Only a tight or not-enough
 * walk is drawn; Problems' Walks list the others.
 *
 * - A pill goes only in the gap between the two classes it joins: below the
 *   earlier one's box, above the later one's, and across the part of the column
 *   both span, at least 1px from each, meeting no block and nothing drawn
 *   before it. Two classes in lanes that don't overlap have no such part: a
 *   pill centred between them would sit over a third class's lane. In a long
 *   gap it sits just under the earlier class, so it reads as leaving it.
 * - A walk whose pill doesn't fit is a warning badge in the later class's
 *   bottom-right corner (one per class, its worst walk showing; a class folded
 *   into a "+N" block badges that block).
 *
 * A column not laid out yet (`colWidth` 0, as in a test's DOM) can't be
 * weighed, and draws each such walk's pill; the grid measures its width before
 * its first paint.
 */
export function placePills(
  pills: readonly Pill[],
  entries: readonly Lane<ClassEntry | BlockEntry>[],
  yOf: (minute: number) => number,
  colWidth: number,
  scale = 1,
  /** The column's "+N" blocks (`foldLanes`): a walk to a class folded into one goes to it. */
  others: readonly Lane<MoreEntry>[] = [],
): PlacedWalk[] {
  const boxes = [...entries, ...others].map((e) => laneBox(e, yOf, colWidth));
  const height = PILL_HEIGHT * scale;
  const end = (
    side: "from" | "to",
    pill: Pill,
  ): Lane<ClassEntry | BlockEntry | MoreEntry> | undefined => {
    const at = pill.connection[side];
    const is = (e: ClassEntry | BlockEntry) =>
      e.kind === "class" &&
      e.sectionKey === at.sectionKey &&
      (side === "from" ? e.end : e.start) === at.time;
    return entries.find(is) ?? others.find((m) => m.items.some(is));
  };
  const drawn: Box[] = [];
  const out: PlacedWalk[] = [];
  const badges = new Map<string, Pill[]>();
  const badgeOf = new Map<string, Lane<Timed>>();
  // Only the walks worth a look: tight, or not enough time. One with time
  // to spare draws nothing on the grid; Problems' Walks list it.
  const order = pills
    .filter((p) => worrying(p.connection))
    .sort((a, b) => a.connection.from.time - b.connection.from.time);
  for (const pill of order) {
    const from = end("from", pill);
    const to = end("to", pill);
    if (!from || !to) continue;
    const a = laneBox(from, yOf, colWidth);
    const b = laneBox(to, yOf, colWidth);
    const room = { top: a.bottom + 1, bottom: b.top - 1 };
    // The part of the column both classes span.
    const lo = (e: Lane<Timed>) => e.lane / e.lanes;
    const hi = (e: Lane<Timed>) => (e.lane + 1) / e.lanes;
    const left = Math.max(lo(from), lo(to));
    const right = Math.min(hi(from), hi(to));
    const x = right > left ? (left + right) / 2 : (lo(to) + hi(to)) / 2;
    const top = Math.min(
      (room.top + room.bottom) / 2,
      room.top + height / 2 + 2,
    );
    if (colWidth <= 0) {
      out.push({ form: "pill", pill, x, top });
      continue;
    }
    const width = pillWidth(pill.connection.walkMinutes) * scale;
    const box = {
      left: x * colWidth - width / 2,
      right: x * colWidth + width / 2,
      top: top - height / 2,
      bottom: top + height / 2,
    };
    if (
      right > left &&
      room.bottom - room.top >= height &&
      width <= (right - left) * colWidth - 4 &&
      !boxes.some((r) => meets(box, r)) &&
      !drawn.some((r) => meets(box, r))
    ) {
      drawn.push(box);
      out.push({ form: "pill", pill, x, top });
      continue;
    }
    const list = badges.get(to.key);
    if (list) list.push(pill);
    else {
      badges.set(to.key, [pill]);
      badgeOf.set(to.key, to);
    }
  }
  // Where a block's words can't share its bottom corner with the badge, it
  // rides the block's top-right corner instead: over the block's top padding
  // and the gap above, never over its words, another block's, a pill or the
  // column's edge.
  const riding = (b: Box): Box | null => {
    const over = {
      left: b.right - 1 - BADGE_SIZE,
      right: b.right - 1,
      top: b.top + 4 - BADGE_SIZE,
      bottom: b.top + 4,
    };
    const words = (r: Box) => ({ ...r, top: r.top + 5, bottom: r.bottom - 5 });
    const clear =
      over.top >= 0 &&
      !boxes.some((r) => meets(over, words(r))) &&
      !drawn.some((r) => meets(over, r));
    return clear ? over : null;
  };
  for (const [target, list] of badges) {
    const to = badgeOf.get(target);
    if (!to) continue;
    const b = laneBox(to, yOf, colWidth);
    // Inside its border, in the corner; a block too small to hold it
    // keeps its walks in Problems (and a block whose words it
    // would meet: `fitBadge`, entries.tsx).
    if (b.right - b.left < BADGE_SIZE + 2 || b.bottom - b.top < BADGE_SIZE + 2)
      continue;
    const walks = [...list].sort(
      (p, q) =>
        WORSE[q.connection.verdict as keyof typeof WORSE] -
        WORSE[p.connection.verdict as keyof typeof WORSE],
    );
    out.push({
      form: "badge",
      key: `badge:${target}`,
      walks,
      target,
      verdict: walks.some((p) => p.connection.verdict === "insufficient")
        ? "insufficient"
        : "tight",
      // In its bottom-right corner, 1px inside its border: never on its
      // first line, so its words keep their top.
      box: {
        left: b.right - 1 - BADGE_SIZE,
        right: b.right - 1,
        top: b.bottom - 1 - BADGE_SIZE,
        bottom: b.bottom - 1,
      },
      over: riding(b),
    });
  }
  return out;
}

/**
 * The narrowest lane, in px inside its 2px margins, whose block can show
 * this many letters of a course code whole: the 10px mono and the block's
 * 2px of padding and 1px border a side (`codeFace` in entries.tsx).
 */
export const readableLane = (letters: number) =>
  Math.ceil(letters * CODE_CHAR * SMALL.char + 6);

/** That lane for the usual code's seven ("CMSC351"). */
export const MIN_READABLE_LANE = readableLane(7);

/** The lane these need to each name their class: the longest code's ("CMSC250H"). */
function laneFor(entries: readonly (ClassEntry | BlockEntry)[]): number {
  return Math.max(
    MIN_READABLE_LANE,
    ...entries.map((e) =>
      e.kind === "class" ? readableLane(e.courseCode.length) : 0,
    ),
  );
}

/** The same for a section being compared: its four-figure code at 12px. */
export const MIN_GHOST_LANE = 34;

/** Classes and blocks folded into one "+N" block, where their lanes are too narrow to name them. */
export interface MoreEntry extends Timed {
  kind: "more";
  key: string;
  /** What it stands for, in time order. */
  items: readonly (ClassEntry | BlockEntry)[];
  /** It's all its cluster: nothing beside it names a class. */
  alone: boolean;
}

/**
 * Side-by-side classes in lanes too narrow to name them fold into one "+N"
 * block. A cluster keeps as many lanes as each name their class whole, by its
 * longest code (`readableLane`), less one: the last lane holds a "+N" for every
 * class in that lane or past it, one per run of them that overlap. Where even
 * two lanes don't read, the whole cluster is one block that counts them. A
 * column not laid out yet (`colWidth` 0) folds nothing.
 */
export function foldLanes(
  entries: readonly Lane<ClassEntry | BlockEntry>[],
  colWidth: number,
): {
  entries: Lane<ClassEntry | BlockEntry>[];
  more: Lane<MoreEntry>[];
} {
  if (colWidth <= 0) return { entries: [...entries], more: [] };
  const kept: Lane<ClassEntry | BlockEntry>[] = [];
  const more: Lane<MoreEntry>[] = [];
  for (const cluster of clusters(entries)) {
    const lanes = cluster[0]?.lanes ?? 1;
    const fit = Math.max(1, Math.floor(colWidth / (laneFor(cluster) + 4)));
    if (lanes <= fit) {
      kept.push(...cluster);
      continue;
    }
    // One lane each for all but the last, which says how many more.
    const keep = fit - 1;
    const alone = keep === 0;
    for (const e of cluster) if (e.lane < keep) kept.push({ ...e, lanes: fit });
    const folded = cluster.filter((e) => e.lane >= keep);
    for (const run of clusters(folded)) {
      const items = [...run]
        .sort((a, b) => a.start - b.start || a.lane - b.lane)
        .map(
          ({ lane: _lane, lanes: _lanes, ...e }) =>
            e as ClassEntry | BlockEntry,
        );
      const first = items[0];
      if (!first) continue;
      more.push({
        kind: "more",
        key: `more:${items.map((e) => e.key).join("+")}`,
        day: first.day,
        start: Math.min(...items.map((e) => e.start)),
        end: Math.max(...items.map((e) => e.end)),
        items,
        alone,
        lane: keep,
        lanes: fit,
      });
    }
  }
  return { entries: kept, more };
}

/**
 * A day as its column draws it at `colWidth`: the classes and blocks in lanes,
 * the "+N" blocks for those too narrow to name (`foldLanes`), and the course's
 * sections being compared. While sections show, the plan's other classes take
 * lanes beside them (`packDay`) wherever every lane still names what's in it.
 * In a column too narrow for that, the sections keep their lanes, and the
 * plan's classes lie under them, folded as without sections (the course's own
 * class named first), each section naming what it overlaps (`overlapsWith`).
 * Never a blank block.
 */
export function foldColumn(
  column: Pick<DayColumn, "entries" | "ghosts" | "entryItems" | "ghostItems">,
  colWidth: number,
  maxGhostLanes: number,
  ownCourse: CourseCode | null,
): {
  entries: Lane<ClassEntry | BlockEntry>[];
  ghosts: Lane<GhostEntry>[];
  more: Lane<MoreEntry>[];
} {
  if (column.ghosts.length === 0)
    return { ...foldLanes(column.entries, colWidth), ghosts: [] };
  const reads = (e: Lane<Timed>) =>
    colWidth <= 0 || colWidth / e.lanes - 4 >= MIN_GHOST_LANE;
  if ([...column.entries, ...column.ghosts].every(reads)) {
    // A class beside the sections narrows with them, down to its code on two
    // lines (`codeLines`); classes with no section among them fold as ever.
    const among = new Set(
      clusters<{ key: string }>([...column.entries, ...column.ghosts])
        .filter((c) =>
          c.some((e) => column.ghosts.some((g) => g.key === e.key)),
        )
        .flatMap((c) => c.map((e) => e.key)),
    );
    const apart = foldLanes(
      column.entries.filter((e) => !among.has(e.key)),
      colWidth,
    );
    return {
      // In the day's own order, which is the keyboard's.
      entries: column.entries.flatMap((e) =>
        among.has(e.key)
          ? [e]
          : apart.entries.filter((kept) => kept.key === e.key),
      ),
      ghosts: column.ghosts,
      more: apart.more,
    };
  }
  const own = (e: ClassEntry | BlockEntry) =>
    e.kind === "class" && e.courseCode === ownCourse;
  const under = foldLanes(packLanes(column.entryItems), colWidth);
  return {
    entries: under.entries,
    ghosts: packDay([], column.ghostItems, maxGhostLanes, ownCourse).ghosts,
    more: under.more.map((m) => ({
      ...m,
      items: [...m.items.filter(own), ...m.items.filter((e) => !own(e))],
    })),
  };
}

/**
 * How much of a class's (or a block's, or a "+N" block's) height its words may
 * use, in px, where a course's section is drawn over it (`foldColumn`'s narrow
 * days): down to where the first section over it starts, so no word is drawn
 * under one. A section over its top leaves it no words; it's named by the
 * section ("Overlaps ENGL393") and by its own label. Null when nothing covers
 * it.
 */
export function textRoom(
  entry: Lane<Timed>,
  ghosts: readonly Lane<GhostEntry>[],
  yOf: (minute: number) => number,
  colWidth: number,
): number | null {
  const box = laneBox(entry, yOf, colWidth);
  let room: number | null = null;
  for (const ghost of ghosts) {
    const g = laneBox(ghost, yOf, colWidth);
    const across =
      colWidth <= 0
        ? ghost.lane / ghost.lanes < (entry.lane + 1) / entry.lanes &&
          (ghost.lane + 1) / ghost.lanes > entry.lane / entry.lanes
        : g.left < box.right && g.right > box.left;
    if (!across || g.bottom <= box.top || g.top >= box.bottom) continue;
    const above = Math.max(0, g.top - box.top);
    room = room === null ? above : Math.min(room, above);
  }
  return room;
}

/** The sections a schedule has on it: its bookmarks aren't. */
export function placedKeys(plan: Pick<Plan, "courses">): SectionKey[] {
  return plan.courses.flatMap((c) =>
    c.sectionCode === null ? [] : [sectionKey(c.courseCode, c.sectionCode)],
  );
}

export type PreviewDiffer = "none" | "fewer" | "some" | "most";

/**
 * The sections a previewed schedule outlines as changes from the open one.
 * None when most of them are: an outline on every block says nothing about
 * what changed. `differ` says how the two compare, for the hint's words:
 * "fewer" is the open schedule with some of it left out, and null is nothing
 * on the open one to compare with.
 */
export function previewChanges(
  open: readonly SectionKey[],
  previewed: readonly SectionKey[],
): { outlined: ReadonlySet<SectionKey>; differ: PreviewDiffer | null } {
  if (open.length === 0) return { outlined: new Set(), differ: null };
  const mine = new Set(open);
  const changed = previewed.filter((key) => !mine.has(key));
  if (changed.length === 0) {
    const kept = new Set(previewed);
    const same = open.every((key) => kept.has(key));
    return { outlined: new Set(), differ: same ? "none" : "fewer" };
  }
  if (changed.length * 2 > previewed.length)
    return { outlined: new Set(), differ: "most" };
  return { outlined: new Set(changed), differ: "some" };
}

/**
 * How a previewed schedule compares with the open one, in words. Without the
 * open one's name, a form for a phone's resting row.
 */
export function previewWords(differ: PreviewDiffer, planName?: string): string {
  switch (differ) {
    case "some":
      return planName
        ? `Outlined classes are changes from ${planName}.`
        : "Outlined classes are changes";
    case "most":
      return planName
        ? `Most classes differ from ${planName}.`
        : "Most classes differ";
    case "fewer":
      return planName
        ? `The same as ${planName}, with fewer classes.`
        : "The same, with fewer classes";
    case "none":
      return planName
        ? `The same sections as ${planName}.`
        : "The same sections";
  }
}
