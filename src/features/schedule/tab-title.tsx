import { courseName, scheduleTitle } from "~/core/seo/tab-title";
import { LiveTitle } from "~/lib/live-title";
import { useActiveTerm, useCurrentPlan, useTermCatalog } from "~/state/hooks";
import { planLabel } from "./plan-label";
import { drillName, useInView, useOpenCourse } from "./schedule-view";
import { tabById } from "./tabs";

/**
 * The browser tab's title says where you are (WCAG 2.4.2): a screen reader
 * reads it when switching tabs or windows. The routes name the tool or the
 * course; this adds what they can't know, the schedule's name, its term and
 * the course's title. It follows the URL as the sidebar does, so it changes
 * with the click even while a tool's code is on its way.
 */
export function ScheduleTabTitle() {
  const current = useCurrentPlan();
  const { term, termId } = useActiveTerm();
  const tool = useInView((view) =>
    view.tab === "courses" ? null : tabById(view.tab).label,
  );
  const code = useOpenCourse();
  const drill = useInView((view) =>
    view.drill ? drillName(view.drill) : null,
  );
  const index = useTermCatalog(termId)?.index;
  const course = code ? index?.courses.get(code)?.title : null;
  return (
    <LiveTitle
      title={scheduleTitle({
        drill: code ? courseName(code, course) : drill,
        tool,
        schedule: current ? planLabel(current) : null,
        term: term?.name,
      })}
    />
  );
}
