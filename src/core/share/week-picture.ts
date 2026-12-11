import type { SectionRef } from "../catalog/catalog-index";
import { courseColors } from "../color";
import type { CourseCode, CourseColor, Day, Minutes } from "../schema";
import {
  calendarDays,
  calendarHourRange,
  DAY_SHORT_NAMES,
  formatTime,
  formatTimeRange,
  packLanes,
  sectionWeekItems,
} from "../time";

// Share's "Copy picture" (docs/decisions.md, "Share: link, picture or
// calendar"): a plan's week as a picture, laid out here and painted on a
// canvas in src/features/share. Everything is in CSS pixels; the painter
// scales for the screen. The grid follows the calendar's own rules (SPEC
// §3.3): at least 8am–5pm, weekend columns only when a class meets then,
// overlapping classes side by side.

/** Sizes the painter shares with the layout, so text and boxes agree. */
export const WEEK_PICTURE = {
  width: 760,
  padding: 20,
  /** The plan's name and term, on one line. */
  titleHeight: 32,
  titleSize: 15,
  /** "Mon", "Tue"… over each column. */
  dayHeaderHeight: 24,
  daySize: 12,
  /** The hour labels' column. */
  gutter: 44,
  hourHeight: 48,
  hourSize: 11,
  /** A class's course code. */
  codeSize: 12,
  /** A class's times, under its code. */
  timeSize: 11,
  /** Room inside a class's box, around its words. */
  blockPadding: 5,
  blockRadius: 4,
  /** "No set times: …", under the grid. */
  footerHeight: 28,
  footerSize: 11,
} as const;

/** Tall enough for the code and the times on two lines (a 50-minute class is). */
const TWO_LINES = 34;
/** Space between side-by-side classes and around each column's edge. */
const GAP = 2;

export type WeekPictureRect = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export type WeekPictureClass = WeekPictureRect & {
  readonly color: CourseColor;
  readonly code: CourseCode;
  /** "10am–10:50am", or null where the box is too short for a second line. */
  readonly time: string | null;
};

export type WeekPictureLayout = {
  readonly width: number;
  readonly height: number;
  /** The plan's name. */
  readonly title: string;
  /** The term's name, after the title. */
  readonly subtitle: string;
  /** Baseline of the title line. */
  readonly titleBaseline: number;
  /** The hours under the columns, from the first hour line to the last. */
  readonly grid: WeekPictureRect;
  readonly days: readonly (WeekPictureRect & {
    readonly day: Day;
    readonly label: string;
  })[];
  /** One per hour line, top to bottom: "8am" at the line's height. */
  readonly hours: readonly { readonly label: string; readonly y: number }[];
  readonly classes: readonly WeekPictureClass[];
  /** "No set times: ENGL393", or null when every class has set times. */
  readonly footer: string | null;
};

/**
 * Lays out a plan's week: one column per day, a box per class meeting in
 * its course color with its code and times. Sections with no set times
 * have no place on a grid, so the footer names them instead of leaving them
 * out silently.
 */
export function weekPictureLayout({
  title,
  subtitle,
  sections,
  colors,
}: {
  title: string;
  subtitle: string;
  sections: readonly SectionRef[];
  colors: Readonly<Partial<Record<CourseCode, CourseColor>>>;
}): WeekPictureLayout {
  const resolved = courseColors(
    sections.map((s) => ({
      courseCode: s.course.code,
      meetings: s.section.meetings,
    })),
    colors,
  );
  const items = sections.flatMap((ref) =>
    sectionWeekItems(ref.course.code, ref.section).map((item) => ({
      day: item.day,
      start: item.start,
      end: item.end,
      code: ref.course.code,
    })),
  );
  const untimed = sections
    .filter(
      (ref) => sectionWeekItems(ref.course.code, ref.section).length === 0,
    )
    .map((ref) => ref.course.code);

  const P = WEEK_PICTURE;
  const range = calendarHourRange(items);
  const dayList = calendarDays(items);
  const gridTop = P.padding + P.titleHeight + P.dayHeaderHeight;
  const gridLeft = P.padding + P.gutter;
  const gridWidth = P.width - gridLeft - P.padding;
  const gridHeight = ((range.end - range.start) / 60) * P.hourHeight;
  const columnWidth = gridWidth / dayList.length;
  const y = (m: Minutes) => gridTop + ((m - range.start) / 60) * P.hourHeight;

  const days = dayList.map((day, i) => ({
    day,
    label: DAY_SHORT_NAMES[day],
    x: gridLeft + i * columnWidth,
    y: P.padding + P.titleHeight,
    width: columnWidth,
    height: P.dayHeaderHeight + gridHeight,
  }));

  const hours: { label: string; y: number }[] = [];
  for (let m = range.start; m <= range.end; m += 60)
    hours.push({ label: formatTime(m % (24 * 60)), y: y(m) });

  const classes = days.flatMap((column) =>
    packLanes(items.filter((i) => i.day === column.day)).map((item) => {
      const laneWidth = (column.width - GAP) / item.lanes;
      const top = y(item.start) + GAP / 2;
      const height = Math.max(y(item.end) - y(item.start) - GAP, 12);
      return {
        x: column.x + GAP + item.lane * laneWidth,
        y: top,
        width: laneWidth - GAP,
        height,
        color: resolved[item.code] ?? "blue",
        code: item.code,
        time:
          height >= TWO_LINES ? formatTimeRange(item.start, item.end) : null,
      };
    }),
  );

  const footer =
    untimed.length === 0
      ? null
      : `No set times: ${[...new Set(untimed)].join(", ")}`;
  const height =
    gridTop + gridHeight + (footer ? P.footerHeight : 0) + P.padding;

  return {
    width: P.width,
    height,
    title,
    subtitle,
    titleBaseline: P.padding + P.titleSize,
    grid: { x: gridLeft, y: gridTop, width: gridWidth, height: gridHeight },
    days,
    hours,
    classes,
    footer,
  };
}

/** Characters no file system takes in a name, and control characters. */
const UNSAFE = new Set('\\/:*?"<>|');

/** "Plan A week.png": the plan's name, made safe for any file system. */
export function weekPictureFileName(planName: string): string {
  const safe = [...planName]
    .map((ch) => (UNSAFE.has(ch) || ch.charCodeAt(0) < 32 ? " " : ch))
    .join("")
    .replace(/\s+/g, " ")
    .trim()
    // A leading dot hides the file on macOS and Linux.
    .replace(/^\.+/, "")
    .slice(0, 80)
    .trim();
  return `${safe || "Schedule"} week.png`;
}
