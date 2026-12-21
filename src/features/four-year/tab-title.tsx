import { displayTitle } from "~/core/four-year/display-title";
import { courseName, planTitle } from "~/core/seo/tab-title";
import { LiveTitle } from "~/lib/live-title";
import { useIndexEntry } from "./data";
import { useModel, usePlanNav } from "./model";
import { planView } from "./views";

/**
 * Plan's tab title (WCAG 2.4.2), as the scheduler's
 * (~/features/schedule/tab-title): its routes name the tool or the course,
 * and this adds the plan's name and the course's title.
 */
export function PlanTabTitle() {
  const { tab, course, credit } = usePlanNav().search;
  const { doc } = useModel();
  const entry = useIndexEntry(course ?? null);
  const given = doc.entries.find((e) => e.id === credit);
  return (
    <LiveTitle
      title={planTitle({
        drill: course
          ? courseName(course, entry?.title)
          : credit
            ? given?.kind === "credit"
              ? displayTitle(given.title)
              : "Credit"
            : null,
        tool: tab === "progress" ? null : planView(tab).label,
        plan: doc.name,
      })}
    />
  );
}
