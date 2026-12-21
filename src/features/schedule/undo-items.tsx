import { Redo2, Undo2 } from "lucide-react";
import { useWorkspace } from "~/state/workspace-store";
import { ActionMenuItem } from "~/ui/action-menu";
import { redo, undo } from "./actions";

/**
 * Undo and Redo's lasting place on a phone, where ⌘Z isn't and a toast's Undo
 * lasts ten seconds: the first rows of the schedule's own menu, with what
 * each would change as its hint.
 */
export function UndoItems() {
  const undoLabel = useWorkspace((s) => s.past.at(-1)?.label ?? null);
  const redoLabel = useWorkspace((s) => s.future.at(-1)?.label ?? null);
  return (
    <>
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
    </>
  );
}
