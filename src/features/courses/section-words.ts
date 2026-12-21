import type { Section, SectionSnapshot } from "~/core/schema";
import { formatDays, formatTime } from "~/core/time";
import {
  compactTimeRange,
  meetingKindWords,
} from "~/features/course-details/words";

// How a section reads on a course's row:
// "Keiko Ashdown · MWF 11–11:50am + Discussion F 12–12:50pm".

/** When a section meets: its first meeting, and any after it. */
export interface SectionTimes {
  /** "MWF 11–11:50am", "Online" or "No set times". */
  first: string;
  more: readonly {
    /** Its place in the section: two meetings can share their times. */
    id: number;
    /** "Discussion F 12–12:50pm"; a lecture's kind goes without saying. */
    words: string;
    /** "F 12pm", where the row has no room for the rest. */
    start: string;
  }[];
}

export function sectionTimes(
  section: Pick<Section | SectionSnapshot, "meetings" | "delivery">,
): SectionTimes {
  const [first, ...rest] = section.meetings.flatMap((m) =>
    m.timed ? [m] : [],
  );
  if (!first)
    return {
      first: section.delivery === "online-async" ? "Online" : "No set times",
      more: [],
    };
  return {
    first: `${formatDays(first.days)} ${compactTimeRange(first.start, first.end)}`,
    more: rest.map((m, id) => {
      const days = formatDays(m.days);
      const when = `${days} ${compactTimeRange(m.start, m.end)}`;
      return {
        id,
        words:
          m.kind === "lecture"
            ? when
            : `${meetingKindWords(m.kind).long} ${when}`,
        start: `${days} ${formatTime(m.start)}`,
      };
    }),
  };
}

/** "MWF 11–11:50am + Discussion F 12–12:50pm". */
export function sectionTimesWords({ first, more }: SectionTimes): string {
  return [first, ...more.map((m) => m.words)].join(" + ");
}

/** Their last names, where a line has no room for the whole ones. */
export function instructorsShort(
  section: Pick<Section | SectionSnapshot, "instructors">,
): string | null {
  const last = section.instructors.map((n) => n.trim().split(/\s+/).at(-1));
  return last.length > 0 ? last.join(", ") : null;
}

/** "A. Rivera, B. Chen", or "Instructor TBA". */
export function instructorsLabel(
  section: Pick<Section | SectionSnapshot, "instructors">,
): string {
  return section.instructors.length > 0
    ? section.instructors.join(", ")
    : "Instructor TBA";
}
