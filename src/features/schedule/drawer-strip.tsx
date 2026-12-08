import { Redo2, Undo2 } from "lucide-react";
import {
  ToolStrip,
  ToolStripItem,
  ToolStripMore,
} from "~/components/workbench/tool-strip";
import type { RailTab } from "~/core/schema";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
  ActionMenuSeparator,
} from "~/ui/action-menu";
import { openTab, redo, undo } from "./actions";
import { ProblemBadge } from "./rail";
import { preloadView } from "./schedule-nav";
import { SIDEBAR_PANEL_ID } from "./sidebar";
import { useSidebarStack } from "./sidebar-stack";
import { MORE_TABS, STRIP_TABS } from "./tabs";

// The phone drawer's header (docs/PRODUCT-MODEL.md §2.3): where the desktop
// has its rail, a phone has the tool strip, the rail turned sideways. Every
// tool shows; the one you're on is a named pill, as in the tab bar. Travel
// and Blocks, until they fold into Problems and Courses, are in its More
// menu with Undo and Redo, whose lasting place this is on a phone. A
// drill-in's Back row takes the strip's place (mobile-drawer.tsx).

/**
 * A tool from the strip, its More menu, or the calendar: the tool, in the
 * drawer where it is (a resting drawer rises to half, so it shows). Moving
 * between tools is a tab, not a push: nothing else moves.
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
  const folded = MORE_TABS.find((t) => t.id === tab) ?? null;
  return (
    <ToolStrip label="Tools">
      {STRIP_TABS.map((t) => (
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
        current={folded}
        menu={(trigger) => (
          <ActionMenu
            title="More tools"
            tooltip="Travel and Blocks, then Undo and Redo"
            align="end"
            trigger={trigger}
          >
            <ActionMenuRadioGroup
              label="Tools"
              value={folded?.id ?? ""}
              onValueChange={(value) => {
                const next = MORE_TABS.find((t) => t.id === value);
                if (next) chooseTool(next.id);
              }}
            >
              {MORE_TABS.map((t) => {
                const ToolIcon = t.icon;
                return (
                  <ActionMenuRadioItem
                    key={t.id}
                    value={t.id}
                    icon={
                      <ToolIcon aria-hidden="true" className="text-muted" />
                    }
                  >
                    {t.label}
                  </ActionMenuRadioItem>
                );
              })}
            </ActionMenuRadioGroup>
            <ActionMenuSeparator />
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
