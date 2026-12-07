import { create } from "zustand";
import type { CourseCode, LocalId, PlanCourse } from "~/core/schema";
import { useWorkspace } from "~/state/workspace-store";

// Undo where it was (owner's pick 10C, 2026-12-07): a class taken off the
// calendar leaves a dashed outline in its slot with Undo inside, instead of a
// toast. It stays until the next change (any commit, undo or redo), so the
// outline's Undo always undoes exactly this removal, as ⌘Z would.

export interface RemovedInPlace {
  planId: LocalId;
  /** The course as it was in the plan, placed, so the calendar can draw its slot. */
  entry: PlanCourse;
  /** The workspace change that removed it; any later one clears the outline. */
  seq: number;
}

interface RemovedState {
  removed: RemovedInPlace | null;
}

export const useRemovedInPlace = create<RemovedState>()(() => ({
  removed: null,
}));

/** Whether a removed course has a slot on the calendar to leave an outline in. */
export function hasSlot(entry: PlanCourse): boolean {
  return entry.snapshot?.meetings.some((m) => m.timed) ?? false;
}

/** Marks the change just committed as a removal shown in place. */
export function markRemovedInPlace(planId: LocalId, entry: PlanCourse): void {
  const seq = useWorkspace.getState().notice?.seq;
  if (seq === undefined) return;
  useRemovedInPlace.setState({ removed: { planId, entry, seq } });
}

/** The outline for this plan, when it's still the latest change. */
export function removedFor(
  removed: RemovedInPlace | null,
  planId: LocalId | undefined,
  courses: readonly { courseCode: CourseCode }[],
): PlanCourse | null {
  if (!removed || removed.planId !== planId) return null;
  // Put back some other way (a second tab, sync): nothing left to show.
  if (courses.some((c) => c.courseCode === removed.entry.courseCode))
    return null;
  return removed.entry;
}

// Moving on clears it: the next change, or undoing this one.
useWorkspace.subscribe((state) => {
  const { removed } = useRemovedInPlace.getState();
  if (removed && state.notice?.seq !== removed.seq)
    useRemovedInPlace.setState({ removed: null });
});
