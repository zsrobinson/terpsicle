import { Redo2, Undo2 } from "lucide-react";
import {
  ToolStrip,
  ToolStripItem,
  ToolStripMore,
} from "~/components/workbench/tool-strip";
import type { RailTab } from "~/core/schema";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import { ActionMenu, ActionMenuItem } from "~/ui/action-menu";
import { openTab, redo, undo } from "./actions";
import { ProblemBadge } from "./rail";
import { preloadView } from "./schedule-nav";
import { SIDEBAR_PANEL_ID } from "./sidebar";
import { useSidebarStack } from "./sidebar-stack";
import { TABS } from "./tabs";

// The phone drawer's header (docs/PRODUCT-MODEL.md §2.3): where the desktop
// has its rail, a phone has the tool strip, the rail turned sideways. Every
// tool shows; the one you're on is a named pill, as in the tab bar. The
// menu at its end is Undo and Redo, whose lasting place this is on a phone.
// A drill-in's Back row takes the strip's place (mobile-drawer.tsx).

/**
 * A tool from the strip or the calendar: the tool, in the drawer where it is
 * (a resting drawer rises to half, so it shows). Moving between tools is a
 * tab, not a push: nothing else moves.
 */
export function chooseTool(tab: RailTab): void {
  openTab(tab, "click");
  const ui = useUi.getState();
  if (ui.drawerSnap === "peek") ui.setDrawerSnap("half");
}

export function ScheduleDrawerStrip() {
  const tab = useSidebarStack().view.tab;
  // Undo and Redo's lasting place on a phone, where ⌘Z isn't, and the
  // toast's Undo lasts ten seconds: what each would change, as its hint.
  const undoLabel = useWorkspace((s) => s.past.at(-1)?.label ?? null);
  const redoLabel = useWorkspace((s) => s.future.at(-1)?.label ?? null);
  return (
    <ToolStrip label="Tools">
      {TABS.map((t) => (
        <ToolStripItem
          key={t.id}
          icon={t.icon}
          label={t.label}
          shortcut={t.shortcut}
          current={t.id === tab}
          controls={SIDEBAR_PANEL_ID}
          onClick={() => chooseTool(t.id)}
          onPreload={() => preloadView({ tab: t.id, drill: null })}
          badge={t.id === "problems" ? <ProblemBadge /> : null}
        />
      ))}
      <ToolStripMore
        label="Undo and Redo"
        menu={(trigger) => (
          <ActionMenu
            title="Undo and Redo"
            tooltip="Undo and Redo"
            align="end"
            trigger={trigger}
          >
            <ActionMenuItem
              icon={<Undo2 aria-hidden="true" className="text-muted" />}
              hint={undoLabel ?? "Nothing to undo"}
              disabled={undoLabel === null}
              onSelect={() => undo("menu")}
            >
              Undo
            </ActionMenuItem>
            <ActionMenuItem
              icon={<Redo2 aria-hidden="true" className="text-muted" />}
              hint={redoLabel ?? "Nothing to redo"}
              disabled={redoLabel === null}
              onSelect={() => redo()}
            >
              Redo
            </ActionMenuItem>
          </ActionMenu>
        )}
      />
    </ToolStrip>
  );
}
