import type { CourseCode, Plan } from "~/core/schema";
import {
  hasSlot,
  markRemovedInPlace,
} from "~/features/calendar/removed-in-place";
import { openTab, startGenerate } from "~/features/schedule/actions";
import { currentView, openDrill } from "~/features/schedule/schedule-nav";
import { track } from "~/lib/analytics";
import { readActiveTermId } from "~/state/hooks";
import { nowIso } from "~/state/ids";
import { activePlanId } from "~/state/plan-ops";
import { useShare } from "~/state/share-store";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";

// What people do with the courses in a plan. Each change is one undoable
// commit whose label becomes the Undo toast (SPEC §3.1), and each records its
// analytics event, so the Courses tab and course details count the same way.

/** The person's open plan in the term on screen; null in a shared view. */
export function editablePlan(): Plan | null {
  if (useShare.getState().shared) return null;
  const termId = readActiveTermId();
  if (!termId) return null;
  const w = useWorkspace.getState();
  const id = activePlanId(w, termId);
  return w.plans.find((p) => p.id === id) ?? null;
}

/** Opens a course's details over the current tab (SPEC §1: one way to open things). */
export function openCourse(courseCode: CourseCode): void {
  openDrill({ kind: "course", courseCode });
}

/** "Sections" by name (a class's tools, a course's menu): its details, at its section list. */
export function openSections(courseCode: CourseCode): void {
  const ui = useUi.getState();
  const { drill } = currentView();
  ui.requestSections(courseCode);
  // Already open is no move, so nothing else raises a phone's resting drawer
  // (mobile-drawer.tsx does as the view changes).
  if (
    drill?.kind === "course" &&
    drill.courseCode === courseCode &&
    ui.drawerSnap === "peek"
  )
    ui.setDrawerSnap("half");
  openCourse(courseCode);
}

/**
 * Removes a course (placed or bookmarked) from the open plan. Undoable.
 * From the calendar (`inPlace`), a class with a slot leaves a dashed outline
 * there with Undo, in place of the toast (./calendar/removed-in-place).
 */
export function removeCourse(
  courseCode: CourseCode,
  via: "menu" | "details",
  options: { inPlace?: boolean } = {},
): boolean {
  const plan = editablePlan();
  const entry = plan?.courses.find((c) => c.courseCode === courseCode);
  if (!plan || !entry) return false;
  const inPlace = options.inPlace === true && hasSlot(entry);
  useWorkspace
    .getState()
    .dispatch(
      { type: "course/remove", planId: plan.id, courseCode, now: nowIso() },
      `Removed ${courseCode} from ${plan.name}`,
      { toast: !inPlace },
    );
  if (inPlace) markRemovedInPlace(plan.id, entry);
  track("course_removed", { via });
  return true;
}

/** Takes a placed course off the calendar and keeps it bookmarked. Undoable. */
export function bookmarkInstead(
  courseCode: CourseCode,
  via: "menu" | "details",
): boolean {
  const plan = editablePlan();
  const entry = plan?.courses.find((c) => c.courseCode === courseCode);
  if (!plan || !entry || entry.sectionCode === null) return false;
  useWorkspace.getState().dispatch(
    {
      type: "course/save-for-later",
      planId: plan.id,
      courseCode,
      now: nowIso(),
    },
    `Bookmarked ${courseCode}`,
  );
  track("course_saved_for_later", { via });
  return true;
}

/** The first-visit guide's two paths (SPEC §3.2). */
export function chooseFirstVisitPath(path: "build" | "generate"): void {
  track("first_visit_path_chosen", { path });
  if (path === "build") {
    openTab("search", "click");
    useUi.getState().requestFocus("search");
  } else {
    // Generate's own tab is where plans get generated (SPEC §3.9), ready
    // for the first course.
    startGenerate();
  }
}
