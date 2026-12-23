import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { placedSections } from "~/core/catalog";
import type { SeatsMap } from "~/core/seats";
import { planConnections } from "~/core/travel";
import { useOpenOption } from "~/features/schedule/open-option";
import {
  useOpenConnection,
  useOpenCourse,
} from "~/features/schedule/schedule-view";
import {
  type CurrentPlan,
  useCurrentPlan,
  useFitContext,
  usePlanConnections,
  useTermCatalog,
  useTravel,
} from "~/state/hooks";
import { useUi } from "~/state/ui-store";
import {
  buildCalendarModel,
  type CalendarModel,
  type PreviewDiffer,
  placedKeys,
  previewChanges,
} from "./layout";
import { removedFor, useRemovedInPlace } from "./removed-in-place";

export interface CalendarView {
  model: CalendarModel | null;
  current: CurrentPlan | null;
  /** Ghosts come from the course open in the sidebar (clickable), not a hover. */
  ghostsFromOpenCourse: boolean;
  /** A generated plan shown instead of the open one (read-only). */
  previewing: {
    /** "Option 3"; null while a reloaded option's run goes again. */
    label: string | null;
    /** The sections outlined as changes (`previewChanges`). */
    changed: ReadonlySet<string>;
    differ: PreviewDiffer | null;
  } | null;
  seats: SeatsMap | null;
  /** The course open in the sidebar, as the week draws it. */
  openCourse: string | null;
}

/**
 * The course open in the sidebar, a render after its details' title. An
 * ordinary update, not a `useDeferredValue`: that shares one render with the
 * rest of the details, which starts over each time something loads for the
 * course, so a slow phone's drawer would settle over a week still without the
 * course's sections. (A transition would wait for the router's own.)
 */
function useOpenCourseOnWeek(): string | null {
  const open = useOpenCourse();
  const [drawn, setDrawn] = useState(open);
  useEffect(() => setDrawn(open), [open]);
  return drawn;
}

/** The calendar model for what's on screen, rebuilt only when an input changes. */
export function useCalendarModel(): CalendarView {
  const current = useCurrentPlan();
  const catalog = useTermCatalog(current?.termId ?? null);
  const connections = usePlanConnections();
  const fit = useFitContext();
  const openCourse = useOpenCourseOnWeek();
  // A pointed-at result's ghosts give way to whatever comes next: its hover
  // and a key typed over the results paint first, and passing over ten
  // results draws only the last one's.
  const ghostCode = useDeferredValue(useUi((s) => s.hoverCourse)) ?? openCourse;
  const preview = useUi((s) => s.previewSection);
  // An open option is the week's from the address (~/features/schedule/
  // open-option), never from its details publishing it a render or a chunk
  // later; a row pointed at in the list publishes its own.
  const open = useOpenOption();
  const published = useUi((s) => s.previewPlan);
  const planPreview = open ?? published;
  const selectedConnection = useOpenConnection();
  const removedState = useRemovedInPlace((s) => s.removed);
  const removed =
    current && !current.readOnly
      ? removedFor(removedState, current.plan.id, current.plan.courses)
      : null;

  const ghostCourse =
    (ghostCode ? catalog?.index.courses.get(ghostCode) : undefined) ?? null;
  const index = catalog?.index;
  const seats = catalog?.seats?.seats ?? null;
  const { travel, campus } = useTravel();
  // A previewed plan (Generate) gets its own connections, through the same
  // path as the open plan's, so its pills say what its details say.
  const previewConnections = useMemo(
    () =>
      planPreview && index
        ? planConnections(
            placedSections(planPreview.plan, index),
            travel,
            campus,
          )
        : null,
    [planPreview, index, travel, campus],
  );

  const model = useMemo(
    () =>
      current && index
        ? buildCalendarModel({
            // A removed class keeps its slot, drawn as an outline with Undo.
            plan:
              planPreview?.plan ??
              (removed
                ? {
                    ...current.plan,
                    courses: [...current.plan.courses, removed],
                  }
                : current.plan),
            removed: planPreview ? null : (removed?.courseCode ?? null),
            index,
            blocks: current.blocks,
            colors: current.colors,
            connections: previewConnections ?? connections,
            ghostCourse: planPreview ? null : ghostCourse,
            fit,
            seats,
            preview,
            selectedConnection,
          })
        : null,
    [
      current,
      index,
      connections,
      previewConnections,
      ghostCourse,
      fit,
      seats,
      preview,
      planPreview,
      selectedConnection,
      removed,
    ],
  );
  const previewing = useMemo(() => {
    if (!planPreview || !current) return null;
    const { outlined, differ } = previewChanges(
      placedKeys(current.plan),
      placedKeys(planPreview.plan),
    );
    return { label: planPreview.label, changed: outlined, differ };
  }, [planPreview, current]);

  return {
    model,
    current,
    ghostsFromOpenCourse:
      !planPreview && ghostCode !== null && ghostCode === openCourse,
    previewing,
    seats,
    openCourse,
  };
}
