import { DrillBackBar } from "~/components/workbench/back-bar";
import { DrillTitleScope } from "~/components/workbench/drill-title";
import type { CourseCode } from "~/core/schema";
import { CoursePanel } from "./course-panel";
import { RemoveFooter } from "./entry-controls";
import { CLOSE_DRILL, useModel, usePlanNav } from "./model";
import { planView } from "./views";

// Plan's course drill-in (`/plan/course/CMSC351?tab=search`; docs/
// PRODUCT-MODEL.md §2.6), shown in the sidebar over the view it was opened
// from, with one Back to it, as the scheduler's drill-ins are. Its own
// route, so course details load when a course first opens, not with Plan.

export function PlanCourseDrill({ code }: { code: CourseCode }) {
  const nav = usePlanNav();
  const { doc } = useModel();
  const back = { label: planView(nav.search.tab).label, mono: false };
  return (
    <section
      aria-label={`About ${code}`}
      // Focus lands here as it opens (~/components/workbench/drill-focus).
      data-layer=""
      data-active=""
      tabIndex={-1}
      className="flex min-h-0 flex-1 flex-col outline-none"
    >
      <DrillTitleScope>
        <DrillBackBar
          back={back}
          name={code}
          mono
          onBack={() => nav.back(CLOSE_DRILL)}
        />
        <div
          // The drawer scrolls what a toast covers clear of it. Its height
          // decides whether Remove stays pinned (below).
          data-panel-body=""
          className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-y-contain [container-type:size]"
        >
          <div className="flex min-h-full flex-col">
            <CoursePanel code={code} />
            {/* Pinned at the bottom while the panel has room. In a short
                one (a phone's half drawer, 360×640) a pinned Remove was
                all the panel showed under the title, with the semester and
                the grade out of sight: there it comes after them, with
                the details. A height rule, not a width one. */}
            <div className="sticky bottom-0 mt-auto [@container(max-height:26rem)]:static">
              <RemoveFooter
                entries={doc.entries.filter(
                  (e) => e.kind === "course" && e.code === code,
                )}
                onGone={() => nav.back(CLOSE_DRILL)}
              />
            </div>
          </div>
        </div>
      </DrillTitleScope>
    </section>
  );
}
