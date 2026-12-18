import type { Section, SectionSnapshot } from "~/core/schema";
import { formatDays, formatTime } from "~/core/time";
import { compactTimeRange } from "~/features/course-details/words";

// How a section reads on a course's row:
// "Keiko Ashdown · MWF 11–11:50am + discussion F 12pm".

/** When a section meets: the first meeting whole, each other by its start. */
export interface SectionTimes {
  /** "MWF 11–11:50am", "Online" or "No set times". */
  first: string;
  /** "F 12pm", and what it is where that isn't a lecture. */
  more: readonly { kind: "discussion" | "lab" | null; when: string }[];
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
    more: rest.map((m) => ({
      kind: m.kind === "discussion" || m.kind === "lab" ? m.kind : null,
      when: `${formatDays(m.days)} ${formatTime(m.start)}`,
    })),
  };
}

/** "MWF 11–11:50am + discussion F 12pm". */
export function sectionTimesWords({ first, more }: SectionTimes): string {
  return [
    first,
    ...more.map(({ kind, when }) => (kind ? `${kind} ${when}` : when)),
  ].join(" + ");
}

/** "A. Rivera, B. Chen", or "Instructor TBA". */
export function instructorsLabel(
  section: Pick<Section | SectionSnapshot, "instructors">,
): string {
  return section.instructors.length > 0
    ? section.instructors.join(", ")
    : "Instructor TBA";
}
