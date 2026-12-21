import type { Course, SectionCode } from "~/core/schema";
import { hasSetTimes } from "~/core/time";
import { useIsMobile } from "~/hooks/use-media-query";
import type { DrillEntry } from "~/state/drill";
import { useCurrentPlan, useTermCatalog } from "~/state/hooks";
import { useUi } from "~/state/ui-store";

// What tapping a section on a phone's week does, said by the drawer that
// opened it and never over the week: beside Back while the drawer is up, and
// on its one row while it rests. A computer's week says it in the canvas
// hint (~/features/calendar/strips), where the days have room for one.

export type PickNote = {
  /** Under the week it's about: "Tap a section above to add it". */
  raised: string;
  /** After the course's code, on the resting row. */
  resting: string;
};

/** Null where there's nothing on the week to tap. */
export function pickNote(
  course: Pick<Course, "sections">,
  placedCode: SectionCode | null,
  readOnly: boolean,
): PickNote | null {
  if (!course.sections.some((s) => s.code !== placedCode && hasSetTimes(s)))
    return null;
  const does = placedCode ? "to switch" : "to add it";
  if (readOnly) {
    const words = `Save a copy ${does}`;
    return { raised: words, resting: words };
  }
  return {
    raised: `Tap a section above ${does}`,
    resting: `Tap a section ${does}`,
  };
}

/** The open course's, on a phone. */
export function usePickNote(drill: DrillEntry | null): string | null {
  const mobile = useIsMobile();
  const snap = useUi((s) => s.drawerSnap);
  const current = useCurrentPlan();
  const catalog = useTermCatalog(current?.termId ?? null);
  if (!mobile || !current || drill?.kind !== "course" || snap === "full")
    return null;
  const code = drill.courseCode;
  const course = catalog?.index.courses.get(code);
  if (!course) return null;
  const placed = current.plan.courses.find((c) => c.courseCode === code);
  const note = pickNote(course, placed?.sectionCode ?? null, current.readOnly);
  return (snap === "peek" ? note?.resting : note?.raised) ?? null;
}
