import { createContext, type ReactNode, useContext, useMemo } from "react";

// The drawer note (CONTEXT.md): what the week behind a phone's raised drawer
// shows, or what a tap on it does. The drawer's owner says it here and the
// open panel draws it in a row it already has, so it costs no row of its own:
// at the end of a drill-in's Back row, or as the first line of a list to
// preview from. At rest the resting row says it.

type RaisedNote = {
  text: string | null;
  /** Whose it is: the open drill-in's, or the tool's under it. */
  of: "drill" | "tool";
  /**
   * The strip's control (`ToolStrip`'s `end`), for a drill-in's Back row to
   * keep in the same place while there's no note there.
   */
  end?: ReactNode;
};

const DrawerNoteContext = createContext<RaisedNote>({ text: null, of: "tool" });

export function DrawerNoteProvider({
  text,
  of,
  end,
  children,
}: RaisedNote & { children: ReactNode }) {
  const note = useMemo(() => ({ text, of, end }), [text, of, end]);
  return <DrawerNoteContext value={note}>{children}</DrawerNoteContext>;
}

/** What a drill-in's Back row ends in: the note, or the strip's control. */
export function useDrillRowEnd(): { note: string | null; end: ReactNode } {
  const { text, of, end } = useContext(DrawerNoteContext);
  if (of !== "drill") return { note: null, end: null };
  return { note: text, end: text ? null : end };
}

/**
 * The note as a line of a tool's own (Generate's results), while the tool is
 * what's open: under a drill-in it stays mounted, and slides. Never on a
 * desktop, whose canvas says it.
 */
export function DrawerNoteLine() {
  const { text: note, of } = useContext(DrawerNoteContext);
  return note && of === "tool" ? (
    <p data-drawer-note="" className="px-4 pt-2 text-muted text-xs">
      {note}
    </p>
  ) : null;
}
