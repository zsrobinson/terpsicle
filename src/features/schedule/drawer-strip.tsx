import type { ReactNode } from "react";
import { ToolStrip, ToolStripItem } from "~/components/workbench/tool-strip";
import { openTab } from "./actions";
import { ProblemBadge } from "./rail";
import { preloadView } from "./schedule-nav";
import { SIDEBAR_PANEL_ID } from "./sidebar";
import { useSidebarStack } from "./sidebar-stack";
import { TABS } from "./tabs";

// The phone drawer's header (docs/PRODUCT-MODEL.md §2.3): where the desktop
// has its rail, a phone has the tool strip, the rail turned sideways. Every
// tool shows; the one you're on is a named pill, as in the tab bar. Day and
// Week are at its end, where the resting row has them. A drill-in's Back row
// takes the strip's place (mobile-drawer.tsx).

export function ScheduleDrawerStrip({ end }: { end: ReactNode }) {
  const tab = useSidebarStack().view.tab;
  return (
    <ToolStrip label="Tools" end={end}>
      {TABS.map((t) => (
        <ToolStripItem
          key={t.id}
          icon={t.icon}
          label={t.label}
          shortcut={t.shortcut}
          current={t.id === tab}
          controls={SIDEBAR_PANEL_ID}
          onClick={() => openTab(t.id, "click")}
          onPreload={() => preloadView({ tab: t.id, drill: null })}
          badge={t.id === "problems" ? <ProblemBadge /> : null}
        />
      ))}
    </ToolStrip>
  );
}
