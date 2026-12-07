import { useEffect } from "react";
import { useShortcut } from "~/lib/shortcuts";
import { clearJustChecked, undoJustChecked } from "./just-checked";

/**
 * On a page that checks to-dos off in their rows (/todo, Home): ⌘Z undoes
 * the latest check, as its row's Undo does, and leaving the page moves on.
 */
export function useRowUndo(): void {
  useEffect(() => clearJustChecked, []);
  useShortcut({ key: "z", mod: true, shift: false }, () => undoJustChecked());
}
