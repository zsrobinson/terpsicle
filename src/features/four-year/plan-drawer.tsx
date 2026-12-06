import { ChevronDown, ChevronLeft, Search } from "lucide-react";
import type { ReactNode } from "react";
import { WorkbenchDrawer } from "~/components/workbench/drawer";
import type { PlanTab } from "~/core/schema";
import {
  ActionMenu,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
} from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { WithTooltip } from "~/ui/tooltip";
import { usePlanNav, useProblemCounts } from "./model";
import { PlanSidebarContent } from "./plan-sidebar";
import { chooseView } from "./view-nav";
import { PLAN_VIEWS, ProblemsBadge, planView } from "./views";
import { planDrawerSnap, usePlanWorkbench } from "./workbench-store";

// Plan on a phone: its sidebar in the workbench's bottom drawer, as the
// scheduler's (docs/design/hybrid.md §2). Its strip names the view you're
// in and opens the Views menu (GenEd, Problems with its count, Search,
// Samples, Import), with Search beside it. GenEd is Plan's home and rests
// at half; every other view is a pushed page, at full, led by Back to
// GenEd. Loaded on phones only.

export function PlanDrawer({
  view,
  onPreload,
}: {
  view: ReactNode;
  /** Loads a view's route: a touch comes well before the tap's click. */
  onPreload: (tab: PlanTab) => void;
}) {
  const snap = usePlanWorkbench((s) => s.drawerSnap);
  const setSnap = usePlanWorkbench((s) => s.setDrawerSnap);
  // What raises it on its own (a view or a course opened from elsewhere) is
  // the page's, which is there before this chunk (plan-page.tsx).
  return (
    <WorkbenchDrawer
      snap={snap}
      getSnap={planDrawerSnap}
      onSnap={setSnap}
      title="Sidebar"
      tabs={<PlanDrawerStrip onPreload={onPreload} />}
    >
      <PlanSidebarContent view={view} compact />
    </WorkbenchDrawer>
  );
}

function PlanDrawerStrip({ onPreload }: { onPreload: (tab: PlanTab) => void }) {
  const nav = usePlanNav();
  const { tab } = nav.search;
  const current = planView(tab);
  const Icon = current.icon;
  const counts = useProblemCounts();
  const problems = counts.error + counts.warning;
  // The badge is decoration: the name says the count.
  const name = `${current.label}${
    tab !== "problems" && problems > 0
      ? `, ${problems} ${problems === 1 ? "problem" : "problems"}`
      : ""
  }. Choose a view`;
  return (
    <nav
      aria-label="Plan views"
      // A container, so Search can drop its word when large text leaves
      // the view's name no room (the threshold is rem, so it scales too).
      className="@container flex shrink-0 items-center gap-1 border-hairline border-b px-2 pb-1.5"
    >
      {tab === "gened" ? null : (
        <WithTooltip label="Back to GenEd">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Back to GenEd"
            onClick={() => chooseView(nav, "gened")}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
        </WithTooltip>
      )}
      <ActionMenu
        title="Views"
        tooltip="GenEd, Problems, Search, Samples and Import"
        align="start"
        trigger={
          <button
            type="button"
            aria-label={name}
            className="hit relative flex h-9 min-w-0 items-center gap-1.5 rounded-xl px-2 font-medium text-base text-fg transition-colors hover:bg-hover data-popup-open:bg-hover"
          >
            <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
            <span className="truncate">{current.label}</span>
            <ChevronDown
              size={14}
              aria-hidden="true"
              className="shrink-0 text-muted"
            />
            {tab === "problems" ? null : (
              <ProblemsBadge className="static ml-0.5" />
            )}
          </button>
        }
      >
        <ActionMenuRadioGroup
          label="Views"
          value={tab}
          onValueChange={(value) => {
            const next = PLAN_VIEWS.find((v) => v.tab === value);
            if (next) chooseView(nav, next.tab);
          }}
        >
          {PLAN_VIEWS.map((v) => {
            const ViewIcon = v.icon;
            return (
              <ActionMenuRadioItem
                key={v.tab}
                value={v.tab}
                icon={<ViewIcon aria-hidden="true" className="text-muted" />}
                hint={
                  v.tab === "problems" && problems > 0
                    ? `${problems} to look at`
                    : undefined
                }
              >
                {v.label}
              </ActionMenuRadioItem>
            );
          })}
        </ActionMenuRadioGroup>
      </ActionMenu>
      <span className="flex-1" />
      {tab === "search" ? null : (
        <WithTooltip label="Search for a course" shortcut="/">
          <Button
            variant="outline"
            size="sm"
            className="shrink-0"
            onPointerDown={() => onPreload("search")}
            onClick={() => chooseView(nav, "search")}
          >
            <Search aria-hidden="true" />
            <span className="@max-[20rem]:sr-only">Search</span>
          </Button>
        </WithTooltip>
      )}
    </nav>
  );
}
