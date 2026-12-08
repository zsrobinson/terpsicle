import { DrillBackBar } from "~/components/workbench/back-bar";
import type { CourseCode } from "~/core/schema";
import { CoursePanel } from "./course-panel";
import { CLOSE_DRILL, usePlanNav } from "./model";
import { planView } from "./views";

// Plan's course drill-in (`/plan/course/CMSC351?tab=search`; docs/
// PRODUCT-MODEL.md §2.6), shown in the sidebar over the view it was opened
// from, with one Back to it, as the scheduler's drill-ins are. Its own
// route, so course details load when a course first opens, not with Plan.

export function PlanCourseDrill({ code }: { code: CourseCode }) {
  const nav = usePlanNav();
  const back = { label: planView(nav.search.tab).label, mono: false };
  return (
    <section
      aria-label={`About ${code}`}
      className="flex min-h-0 flex-1 flex-col"
    >
      <DrillBackBar
        back={back}
        name={code}
        mono
        onBack={() => nav.back(CLOSE_DRILL)}
      />
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
        <CoursePanel code={code} />
      </div>
    </section>
  );
}
