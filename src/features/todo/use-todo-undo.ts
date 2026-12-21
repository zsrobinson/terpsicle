import { useEffect } from "react";
import { useShortcut } from "~/lib/shortcuts";
import { openUndoPage, undoLatest } from "./todo-undo";

/**
 * On a page that changes to-dos (/todo, Home): ⌘Z takes back the latest
 * change, as its row's or its toast's Undo does, and leaving the page moves
 * on.
 */
export function useTodoUndo(): void {
  useEffect(openUndoPage, []);
  useShortcut({ key: "z", mod: true, shift: false }, undoLatest);
}
