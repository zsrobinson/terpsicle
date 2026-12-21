import { cn } from "cn";
import { courseColors } from "~/core/color";
import {
  type CourseCode,
  type CourseColor,
  DAYS,
  type Day,
  type SectionKey,
} from "~/core/schema";
import { type SectionTimes, sectionWeekItems } from "~/core/time";
import { dotStyle } from "~/features/calendar/tint";
import { RADIUS } from "~/ui/radius";

// A plan's week at thumbnail size: one column per weekday, a bar per class
// in the course color. Conflicting ones (near-misses) get an amber ring.

const WEEKDAYS: readonly Day[] = ["M", "Tu", "W", "Th", "F"];
/** 8am to 6pm unless a class is outside it. */
const DEFAULT_START = 8 * 60;
const DEFAULT_END = 18 * 60;

export function MiniWeek({
  sections,
  index,
  colors,
  marks,
  className,
}: {
  sections: readonly SectionKey[];
  /** The catalog's own index, or a sample's few sections (/agents). */
  index: {
    readonly sections: ReadonlyMap<
      SectionKey,
      {
        readonly course: { readonly code: CourseCode };
        readonly section: SectionTimes;
      }
    >;
  };
  colors: Readonly<Partial<Record<CourseCode, CourseColor>>>;
  /** Sections that conflict. */
  marks?: ReadonlySet<SectionKey>;
  className?: string;
}) {
  // A course without a stored color shows the one adding this plan gives it.
  const resolved = courseColors(
    sections.flatMap((key) => {
      const ref = index.sections.get(key);
      return ref
        ? [{ courseCode: ref.course.code, meetings: ref.section.meetings }]
        : [];
    }),
    colors,
  );
  const items = sections.flatMap((key) => {
    const ref = index.sections.get(key);
    if (!ref) return [];
    const color = resolved[ref.course.code] ?? "blue";
    return sectionWeekItems(ref.course.code, ref.section).map((item) => ({
      ...item,
      key,
      color,
    }));
  });
  const weekend = DAYS.filter(
    (d) => !WEEKDAYS.includes(d) && items.some((i) => i.day === d),
  );
  const days = [...WEEKDAYS, ...weekend];
  const start = Math.min(DEFAULT_START, ...items.map((i) => i.start));
  const end = Math.max(DEFAULT_END, ...items.map((i) => i.end));
  const pct = (m: number) => ((m - start) / (end - start)) * 100;
  return (
    <div
      aria-hidden
      className={cn("grid h-full gap-0.5", className)}
      style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
    >
      {days.map((day) => (
        <div
          key={day}
          className={cn("relative overflow-hidden bg-hover-weak", RADIUS.mark)}
        >
          {items
            .filter((i) => i.day === day)
            .map((i) => {
              return (
                <div
                  key={`${i.key}-${i.source.meetingIndex}`}
                  className={cn(
                    // Square: the mark's 4px corner would make a dot of it.
                    "forced-fill absolute inset-x-0",
                    marks?.has(i.key) && "ring-1 ring-warn ring-inset",
                  )}
                  style={{
                    ...dotStyle(i.color),
                    top: `${pct(i.start)}%`,
                    height: `${Math.max(pct(i.end) - pct(i.start), 3)}%`,
                  }}
                />
              );
            })}
        </div>
      ))}
    </div>
  );
}
