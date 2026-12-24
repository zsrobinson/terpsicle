import type { Course, SectionCode } from "~/core/schema";
import { courseNoTimes, hasSetTimes } from "~/core/time";
import {
  placedKeys,
  previewChanges,
  previewWords,
} from "~/features/calendar/layout";
import { usePhoneView } from "~/features/calendar/phone-view";
import { COARSE_POINTER, useMediaQuery } from "~/hooks/use-media-query";
import { courseSettled, useCurrentPlan, useTermCatalog } from "~/state/hooks";
import { useOpenOption } from "./open-option";
import { type ScheduleView, useGenerateResults } from "./schedule-view";

// What a phone's week is showing and what a tap on it does, said by the
// drawer and never over the week: in the open panel while the drawer is up
// (~/components/workbench/drawer-note), and on its one row while it rests. A computer's week says the same in the
// canvas hint (~/features/calendar/strips), where the days have room for one.

export type DrawerNote = {
  /** Beside the open panel's Back, or its first line. */
  raised: string | null;
  /** After the tool's or the course's name, on the resting row. */
  resting: string | null;
};

const NOTHING: DrawerNote = { raised: null, resting: null };

const both = (words: string): DrawerNote => ({ raised: words, resting: words });

/**
 * An open course's: what tapping one of its sections on the week does, or
 * why the week has none of them. Null once it has nothing else to show.
 */
export function pickNote(
  course: Pick<Course, "sections">,
  placedCode: SectionCode | null,
  readOnly: boolean,
): string | null {
  switch (courseNoTimes(course)) {
    // Testudo's own sentence is on the section's row, right under this.
    case "contact-department":
      return "No set times";
    case "online":
      return "Online, no set times";
    case "times-tba":
      return "No set times yet";
    case null:
      break;
  }
  if (!course.sections.some((s) => s.code !== placedCode && hasSetTimes(s)))
    return null;
  const does = placedCode ? "to switch" : "to add it";
  return readOnly ? `Save a copy ${does}` : `Tap a section ${does}`;
}

/** The note for what's open, on a phone. */
export function useDrawerNote({ tab, drill }: ScheduleView): DrawerNote {
  const current = useCurrentPlan();
  const catalog = useTermCatalog(current?.termId ?? null);
  // The open option from the address, as the week has it (./open-option).
  const preview = useOpenOption();
  const results = useGenerateResults();
  const touch = useMediaQuery(COARSE_POINTER);
  const view = usePhoneView();
  if (!current) return NOTHING;
  if (drill?.kind === "course") {
    const course = catalog?.index.courses.get(drill.courseCode);
    // At rest these are all a link to the course shows; raised, details say it.
    if (!course)
      return catalog && courseSettled(catalog, drill.courseCode)
        ? { raised: null, resting: "Not offered this term" }
        : NOTHING;
    if (course.sections.length === 0)
      return { raised: null, resting: "No sections this term" };
    const placed = current.plan.courses.find(
      (c) => c.courseCode === drill.courseCode,
    );
    // On its day, a phone shows none of the sections to tap.
    if (view === "day" && !courseNoTimes(course)) return NOTHING;
    const note = pickNote(
      course,
      placed?.sectionCode ?? null,
      current.readOnly,
    );
    return note ? both(note) : NOTHING;
  }
  if (drill?.kind === "generated-plan" && preview) {
    const { differ } = previewChanges(
      placedKeys(current.plan),
      placedKeys(preview.plan),
    );
    // The bar over the week names the schedule it's compared with.
    return differ ? both(previewWords(differ)) : NOTHING;
  }
  if (drill) return NOTHING;
  // A list to preview from: at rest it's out of sight, so there's nothing
  // to press.
  if (tab === "generate" && results)
    return {
      raised: `${touch ? "Tap" : "Hover"} a schedule to see it above`,
      resting: null,
    };
  return NOTHING;
}
