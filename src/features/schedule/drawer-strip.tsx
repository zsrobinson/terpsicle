import { ChevronDown, ChevronLeft, Redo2, Search, Undo2 } from "lucide-react";
import type { RailTab } from "~/core/schema";
import { useProblemCounts } from "~/state/hooks";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
  ActionMenuSeparator,
} from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { WithTooltip } from "~/ui/tooltip";
import { openTab, redo, undo } from "./actions";
import { ProblemBadge } from "./rail";
import { preloadView } from "./schedule-nav";
import { useSidebarStack } from "./sidebar-stack";
import { TABS, tabById } from "./tabs";

// The phone drawer's strip (docs/design/hybrid.md §2): where the desktop has
// its rail, a phone has the courses sheet's header. On Courses it names the
// tool you're in and opens the Tools menu (every rail tab, Problems with
// its count), with Search beside it. Any other tool is a
// pushed page: the drawer goes to full, the tab bar steps aside, and the
// strip leads with Back to Courses. A course's details and a generated plan
// stay at half, over the calendar, where their sections show as ghosts.

/** A tool from the strip or its menu: a pushed page, or Courses at half. */
export function chooseTool(tab: RailTab): void {
  openTab(tab, "click");
  useUi.getState().setDrawerSnap(tab === "courses" ? "half" : "full");
}

/** "N problems", for the Tools menu's Problems row; nothing when there are none. */
function problemsHint(errors: number, warnings: number): string | undefined {
  const n = errors + warnings;
  if (n === 0) return undefined;
  return n === 1 ? "1 to look at" : `${n} to look at`;
}

export function ScheduleDrawerStrip() {
  const tab = useSidebarStack().view.tab;
  const counts = useProblemCounts();
  // Undo and Redo's lasting place on a phone, where ⌘Z isn't, and the
  // toast's Undo lasts ten seconds: what each would change, as its hint.
  const undoLabel = useWorkspace((s) => s.past.at(-1)?.label ?? null);
  const redoLabel = useWorkspace((s) => s.future.at(-1)?.label ?? null);
  const current = tabById(tab);
  const Icon = current.icon;
  const problems = counts.error + counts.warning;
  // The badge is decoration: the name says the count.
  const name = `${current.label}${
    tab !== "problems" && problems > 0
      ? `, ${problems} ${problems === 1 ? "problem" : "problems"}`
      : ""
  }. Choose a tool`;
  const tools = (
    <ActionMenu
      title="Tools"
      tooltip="Courses, Search, Problems and the rest, then Undo and Redo"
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
            <ProblemBadge className="static ml-0.5" />
          )}
        </button>
      }
    >
      <ActionMenuRadioGroup
        label="Tools"
        value={tab}
        onValueChange={(value) => {
          const next = TABS.find((t) => t.id === value);
          if (next) chooseTool(next.id);
        }}
      >
        {TABS.map((t) => {
          const ToolIcon = t.icon;
          return (
            <ActionMenuRadioItem
              key={t.id}
              value={t.id}
              icon={<ToolIcon aria-hidden="true" className="text-muted" />}
              hint={
                t.id === "problems"
                  ? problemsHint(counts.error, counts.warning)
                  : undefined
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
  );
  return (
    <nav
      aria-label="Tools"
      // A container, so Search can drop its word when large text leaves
      // the tool's name no room (the threshold is rem, so it scales too).
      className="@container flex shrink-0 items-center gap-1 border-hairline border-b px-2 pb-1.5"
    >
      {tab === "courses" ? null : (
        <WithTooltip label="Back to Courses">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Back to Courses"
            onClick={() => chooseTool("courses")}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
        </WithTooltip>
      )}
      {tools}
      <span className="flex-1" />
      {tab === "search" ? null : (
        <WithTooltip label="Search for a course" shortcut="/">
          <Button
            variant="outline"
            size="sm"
            className="shrink-0"
            onPointerDown={() => preloadView({ tab: "search", drill: null })}
            onClick={() => chooseTool("search")}
          >
            <Search aria-hidden="true" />
            <span className="@max-[20rem]:sr-only">Search</span>
          </Button>
        </WithTooltip>
      )}
    </nav>
  );
}
