import { courseName, scheduleTitle } from "~/core/seo/tab-title";
import { useLiveTitle } from "~/hooks/use-live-title";
import { useActiveTerm, useCurrentPlan, useTermCatalog } from "~/state/hooks";
import { planLabel } from "./plan-label";
import { useInView, useOpenCourse, useOpenDrillName } from "./schedule-view";
import { tabById } from "./tabs";

/**
 * The browser tab's title says where you are (WCAG 2.4.2). The routes name the
 * tool or the course; this adds what they can't know, the schedule's name, its
 * term and the course's title. It follows the URL as the sidebar does, so it
 * changes with the click even while a tool's code is on its way.
 */
export function ScheduleTabTitle() {
  const current = useCurrentPlan();
  const { term, termId } = useActiveTerm();
  const tool = useInView((view) =>
    view.tab === "courses" ? null : tabById(view.tab).label,
  );
  const code = useOpenCourse();
  const drill = useOpenDrillName();
  const index = useTermCatalog(termId)?.index;
  const course = code ? index?.courses.get(code)?.title : null;
  useLiveTitle(
    scheduleTitle({
      drill: code ? courseName(code, course) : drill,
      tool,
      schedule: current ? planLabel(current) : null,
      term: term?.name,
    }),
  );
  return null;
}

/** The schedule and its term, over the week on paper. */
export function PaperTitle() {
  const current = useCurrentPlan();
  const { term } = useActiveTerm();
  return [current ? planLabel(current) : null, term?.name]
    .filter(Boolean)
    .join(" · ");
}
