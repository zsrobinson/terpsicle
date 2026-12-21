import type { Course, SectionCode } from "~/core/schema";
import { courseNoTimes, hasSetTimes } from "~/core/time";
import {
  placedKeys,
  previewChanges,
  previewWords,
} from "~/features/calendar/layout";
import { COARSE_POINTER, HOVERS, useMediaQuery } from "~/hooks/use-media-query";
import { useCurrentPlan, useTermCatalog } from "~/state/hooks";
import { useUi } from "~/state/ui-store";
import { type ScheduleView, useGenerateResults } from "./schedule-view";

// What a phone's week is showing and what a tap on it does, said by the
// drawer and never over the week: beside the grabber while the drawer is up,
// and on its one row while it rests. A computer's week says the same in the
// canvas hint (~/features/calendar/strips), where the days have room for one.

export type DrawerNote = {
  /** Under the week it's about: "Tap a section above to add it". */
  raised: string | null;
  /** After the tool's or the course's name, on the resting row. */
  resting: string | null;
};

const NOTHING: DrawerNote = { raised: null, resting: null };

const both = (words: string): DrawerNote => ({ raised: words, resting: words });

/**
 * An open course's: what tapping one of its sections does, or why the week
 * has none of them. Null once it has nothing else to show.
 */
export function pickNote(
  course: Pick<Course, "sections">,
  placedCode: SectionCode | null,
  readOnly: boolean,
): DrawerNote | null {
  switch (courseNoTimes(course)) {
    // Testudo's own sentence is on the section's row, right under this.
    case "contact-department":
      return both("No set times");
    case "online":
      return both("Online, no set times");
    case "times-tba":
      return both("No set times yet");
    case null:
      break;
  }
  if (!course.sections.some((s) => s.code !== placedCode && hasSetTimes(s)))
    return null;
  const does = placedCode ? "to switch" : "to add it";
  if (readOnly) return both(`Save a copy ${does}`);
  return {
    raised: `Tap a section above ${does}`,
    resting: `Tap a section ${does}`,
  };
}

/** The note for what's open, on a phone. */
export function useDrawerNote({ tab, drill }: ScheduleView): DrawerNote {
  const current = useCurrentPlan();
  const catalog = useTermCatalog(current?.termId ?? null);
  const preview = useUi((s) => s.previewPlan);
  const results = useGenerateResults();
  const hoverable = useUi((s) => s.searchHoverable);
  const hovers = useMediaQuery(HOVERS);
  const touch = useMediaQuery(COARSE_POINTER);
  if (!current) return NOTHING;
  if (drill?.kind === "course") {
    const course = catalog?.index.courses.get(drill.courseCode);
    if (!course) return NOTHING;
    const placed = current.plan.courses.find(
      (c) => c.courseCode === drill.courseCode,
    );
    return (
      pickNote(course, placed?.sectionCode ?? null, current.readOnly) ?? NOTHING
    );
  }
  if (drill?.kind === "generated-plan" && preview) {
    const { differ } = previewChanges(
      placedKeys(current.plan),
      placedKeys(preview.plan),
    );
    return {
      raised: previewWords(differ, current.plan.name),
      resting: previewWords(differ),
    };
  }
  if (drill) return NOTHING;
  // A list to preview from: at rest it's out of sight, so there's nothing
  // to press.
  if (tab === "generate" && results)
    return {
      raised: `${touch ? "Tap" : "Hover"} a schedule to see it above`,
      resting: null,
    };
  if (tab === "search" && hoverable && hovers)
    return {
      raised: "Hover a result to see its sections above",
      resting: null,
    };
  return NOTHING;
}
