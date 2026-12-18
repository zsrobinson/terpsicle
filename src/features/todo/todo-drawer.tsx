import { Plus } from "lucide-react";
import { useRef } from "react";
import { WorkbenchDrawer } from "~/components/workbench/drawer";
import type { IsoDate } from "~/core/schema";
import { totalOf, weekStartOf } from "~/core/todo";
import { Button } from "~/ui/button";
import { useCelebrate } from "~/ui/celebrate";
import { WithTooltip } from "~/ui/tooltip";
import { startTask } from "./composer";
import {
  doneOfWords,
  TodoSidebar,
  type TodoSidebarProps,
  UNDATED_ID,
  weekConfetti,
} from "./sidebar";
import {
  setTodoDrawerSnap,
  todoDrawerSnap,
  useTodoWorkbench,
} from "./workbench-store";

// Todo on a phone: the panel in the workbench's bottom drawer, as Schedule's
// and Plan's. At rest it says how much of the week is done, and its + opens
// the field that adds a task. Loaded on phones only.

/**
 * Where a task just added went: the drawer steps down, and its day (or No
 * date) comes into view. One dated another week says so in a toast (the
 * composer's), and the week holds still.
 */
function showAdded(date: IsoDate | null, weekFirst: IsoDate): void {
  if (document.activeElement instanceof HTMLElement)
    document.activeElement.blur();
  setTodoDrawerSnap("peek");
  if (date !== null && weekStartOf(date) !== weekFirst) return;
  const id = date === null ? UNDATED_ID : `day-${date}`;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // After the render that draws it.
  requestAnimationFrame(() =>
    requestAnimationFrame(() =>
      document.getElementById(id)?.scrollIntoView({
        block: "nearest",
        behavior: still ? "auto" : "smooth",
      }),
    ),
  );
}

export function TodoDrawer({
  sidebar,
  quietAdd,
}: {
  sidebar: TodoSidebarProps;
  /** The week's own empty state has the filled button. */
  quietAdd: boolean;
}) {
  const snap = useTodoWorkbench((s) => s.drawerSnap);
  const shown = sidebar.rows.filter((r) => !r.hidden);
  const total = totalOf(shown);
  // At rest, the week's confetti comes from here: its bar is out of sight.
  const confetti = useRef<HTMLDivElement>(null);
  useCelebrate(confetti, {
    identity: sidebar.weekFirst,
    ...total,
    colors: weekConfetti(sidebar.rows),
    size: "large",
    quiet: snap !== "peek",
    celebrated: sidebar.celebrated,
  });
  // Narrowed to a course, the week's own place to say so.
  const picked = shown.find((r) => r.key === sidebar.course);
  return (
    <WorkbenchDrawer
      snap={snap}
      getSnap={todoDrawerSnap}
      onSnap={setTodoDrawerSnap}
      title="Sidebar"
      peek={{
        name: "Your tasks",
        status:
          sidebar.phase === "loading"
            ? null
            : picked
              ? `${picked.code ?? "one course"}, ${doneOfWords(picked)}`
              : total.total > 0
                ? doneOfWords(total)
                : undefined,
        action: (
          <div ref={confetti}>
            <WithTooltip label="Add a task" shortcut="Q">
              <Button
                size="icon"
                variant={quietAdd ? "outline" : "default"}
                aria-label="Add a task"
                onClick={() => startTask()}
              >
                <Plus aria-hidden="true" />
              </Button>
            </WithTooltip>
          </div>
        ),
      }}
      // One tool, so no strip: the panel's own header leads.
      header={null}
    >
      <TodoSidebar
        {...sidebar}
        phone
        onSaved={(date) => showAdded(date, sidebar.weekFirst)}
      />
    </WorkbenchDrawer>
  );
}
