import { FileText, LayoutList, type LucideIcon, Search } from "lucide-react";
import { type ReactNode, useId } from "react";
import { PanelBody, PanelHeader, PanelSearchHeader } from "~/components/panel";
import type { PlanTab } from "~/core/schema";

// Plan's places. Two tools on its rail and its phone drawer's strip, one for
// each thing a student comes to the side for: Overview (where the plan
// stands: credits, GPA, the GenEds left and any problems) and Search (what to
// add). Import is a reading page. Each is a route
// (~/core/routing/plan-location); a tool's panel fills the sidebar under a
// panel header, as the scheduler's tabs do.

export type PlanViewInfo = {
  readonly tab: PlanTab;
  readonly label: string;
  /** What it's for: the name of its region in the sidebar. */
  readonly tip: string;
  readonly icon: LucideIcon;
};

/** A tool on the rail, with its key. */
export type PlanToolInfo = PlanViewInfo & {
  /** `1` or `2`. */
  readonly shortcut: string;
};

/** The rail's tools. */
export const PLAN_VIEWS: readonly PlanToolInfo[] = [
  {
    tab: "overview",
    label: "Overview",
    tip: "Where your plan stands",
    icon: LayoutList,
    shortcut: "1",
  },
  {
    tab: "search",
    label: "Search",
    tip: "Find a course to add",
    icon: Search,
    shortcut: "2",
  },
];

/** The places off the rail. */
const OTHER_VIEWS: readonly PlanViewInfo[] = [
  {
    tab: "import",
    label: "Import",
    tip: "Import your transcript",
    icon: FileText,
  },
];

export function planView(tab: PlanTab): PlanViewInfo {
  const view = [...PLAN_VIEWS, ...OTHER_VIEWS].find((v) => v.tab === tab);
  if (!view) throw new Error(`Unknown Plan view ${tab}`);
  return view;
}

/** Whether a place is a tool on the rail (Import isn't). */
export function isPlanTool(tab: PlanTab): boolean {
  return PLAN_VIEWS.some((v) => v.tab === tab);
}

/**
 * A view's panel: its header (with a Back before it, off the rail), then its
 * body, the one scroll area, then an optional pinned `footer`. The body
 * takes Tab, since a view may have nothing focusable to scroll to.
 */
export function PlanView({
  tab,
  lead,
  field,
  footer,
  children,
}: {
  tab: PlanTab;
  /** Before the title: a panel view's Back. */
  lead?: ReactNode;
  /** Search's field, which is its header (`PanelSearchHeader`). */
  field?: ReactNode;
  /** Pinned under the body: the panel's one action, or Overview's way out. */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const view = planView(tab);
  const titleId = useId();
  return (
    <section aria-label={view.tip} className="flex min-h-0 flex-1 flex-col">
      {field ? (
        <PanelSearchHeader title={view.label} titleId={titleId}>
          {field}
        </PanelSearchHeader>
      ) : (
        <PanelHeader
          tool={!lead}
          title={<span id={titleId}>{view.label}</span>}
          lead={lead}
        />
      )}
      <PanelBody
        focusable
        labelledBy={titleId}
        className="flex flex-col *:shrink-0"
      >
        {children}
      </PanelBody>
      {footer}
    </section>
  );
}
