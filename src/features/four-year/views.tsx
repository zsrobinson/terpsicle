import {
  CircleAlert,
  FileText,
  LayoutList,
  type LucideIcon,
  Search,
} from "lucide-react";
import { type ReactNode, useId } from "react";
import {
  PanelBody,
  PanelFacts,
  PanelHeader,
  PanelSearchHeader,
} from "~/components/panel";
import { CountBadge } from "~/components/workbench/rail";
import type { PlanTab } from "~/core/schema";
import { useModel, useProblemCounts } from "./model";

// Plan's places (docs/PRODUCT-MODEL.md §2.1, §3). Three tools on its rail
// and its phone drawer's strip, in this order, matching Schedule's first
// three in role and icon (what's in it, find, check): Progress, Search,
// Problems. Import is a reading page. Each is a route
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
  /** `1`–`3`, as the scheduler's `1`–`3` for the same roles. */
  readonly shortcut: string;
};

/** The rail's tools. */
export const PLAN_VIEWS: readonly PlanToolInfo[] = [
  {
    tab: "progress",
    label: "Progress",
    tip: "Credits and GenEds",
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
  {
    tab: "problems",
    label: "Problems",
    tip: "Prerequisites and credits",
    icon: CircleAlert,
    shortcut: "3",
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

/** A tool on the rail's key: Problems' is `3`. */
export function planToolShortcut(tab: PlanTab): string | undefined {
  return PLAN_VIEWS.find((v) => v.tab === tab)?.shortcut;
}

/** Whether a place is a tool on the rail (Import isn't). */
export function isPlanTool(tab: PlanTab): boolean {
  return PLAN_VIEWS.some((v) => v.tab === tab);
}

/**
 * Errors and warnings on the Problems view, as the scheduler's rail counts
 * them; notes don't count. Red only for an error.
 */
export function ProblemsBadge({ className }: { className?: string }) {
  const { problemsState } = useModel();
  const counts = useProblemCounts();
  // Says nothing until the bar and the Problems view do.
  if (problemsState !== "ready") return null;
  return (
    <CountBadge
      count={counts.error + counts.warning}
      tone={counts.error > 0 ? "error" : "warn"}
      className={className}
    />
  );
}

/**
 * A view's panel: its header (with a Back before it, off the rail), then its
 * body, the one scroll area, then an optional pinned `footer`. The body
 * takes Tab, since a view may have nothing focusable to scroll to.
 */
export function PlanView({
  tab,
  facts,
  lead,
  field,
  footer,
  children,
}: {
  tab: PlanTab;
  /** Counts beside the title: "2", "1 note". */
  facts?: readonly ReactNode[];
  /** Before the title: a panel view's Back. */
  lead?: ReactNode;
  /** Search's field, which is its header (`PanelSearchHeader`). */
  field?: ReactNode;
  /** Pinned under the body: the panel's one action, or Progress's way out. */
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
          facts={facts}
          lead={lead}
        />
      )}
      <PanelBody
        focusable
        labelledBy={titleId}
        className="flex flex-col *:shrink-0"
      >
        {/* The strip's badge is Problems' count. */}
        {facts && !lead && tab !== "problems" ? (
          <PanelFacts facts={facts} />
        ) : null}
        {children}
      </PanelBody>
      {footer}
    </section>
  );
}
