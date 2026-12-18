import type { DragEvent } from "react";
import { create } from "zustand";
import { type SlotGrid, slotAt } from "~/core/four-year/drop-slot";
import type { LocalId } from "~/core/schema";
import type { FourYearEntry, FourYearTerm } from "~/core/schema/four-year";
import { ROW_GAP_PX } from "~/ui/list-row";
import { moveEntry } from "./actions";
import { useModel } from "./model";

// Dragging a course between semesters, on the browser's own drag and drop.
// The semester under the pointer opens the slot a drop would fill
// (~/core/four-year/drop-slot has the arithmetic) and the row lifts as the
// drag's picture. The same move by keyboard or touch is the row's "Move
// to…" menu.

/** The drag's payload type: an entry id, only between Plan's own semesters. */
const ENTRY_DRAG_TYPE = "application/x-terpsicle-four-year-entry";

/** What a semester shows while something's dragged over it. */
export type DropState =
  | { readonly kind: "slot"; readonly at: number; readonly grid: SlotGrid }
  /** Credit from before UMD can't move to a semester. */
  | { readonly kind: "refused" };

type Drag = {
  /** The entry being dragged: a drag's data can't be read until the drop. */
  readonly id: LocalId | null;
  /** The semester under the pointer. */
  readonly over: {
    readonly term: FourYearTerm;
    readonly drop: DropState;
  } | null;
};

const IDLE: Drag = { id: null, over: null };

/** The one drag that's on, if there is one. */
export const useDrag = create<Drag>(() => IDLE);

/** What the pointer carries: the row itself on the popover's surface. */
function liftRow(row: HTMLElement, event: DragEvent): void {
  const box = row.getBoundingClientRect();
  const picture = row.cloneNode(true) as HTMLElement;
  picture.removeAttribute("data-entry-id");
  for (const menu of picture.querySelectorAll("[data-row-menu]")) menu.remove();
  picture.className += " bg-popover shadow-lg";
  Object.assign(picture.style, {
    position: "fixed",
    top: "-200px",
    left: "0",
    width: `${box.width}px`,
    listStyle: "none",
  });
  document.body.append(picture);
  event.dataTransfer.setDragImage(
    picture,
    event.clientX - box.left,
    event.clientY - box.top,
  );
  // The browser takes its picture as this handler returns.
  setTimeout(() => picture.remove());
}

/** A row's own half: it lifts, and says what's dragged. */
export function dragHandlers(entry: FourYearEntry) {
  return {
    draggable: true,
    onDragStart: (event: DragEvent<HTMLElement>) => {
      event.dataTransfer.setData(ENTRY_DRAG_TYPE, entry.id);
      event.dataTransfer.effectAllowed = "move";
      liftRow(event.currentTarget, event);
      // A change to the dragged row inside its own dragstart cancels the
      // drag in Chrome.
      setTimeout(() => useDrag.setState({ id: entry.id, over: null }));
    },
    onDragEnd: () => useDrag.setState(IDLE),
  };
}

/** A list's slots, from its layout: its offsets, which no transform moves. */
function measure(card: HTMLElement): { list: HTMLElement; grid: SlotGrid } {
  // A semester always draws its list and its "Add a course" row, which is
  // as tall as a course's.
  const list = card.querySelector<HTMLElement>("ul") ?? card;
  const add = card.querySelector<HTMLElement>("[data-add-course]");
  const style = getComputedStyle(list);
  const columns =
    style.display === "grid"
      ? Math.max(1, style.gridTemplateColumns.split(" ").length)
      : 1;
  const gap = Number.parseFloat(style.columnGap) || 0;
  return {
    list,
    grid: {
      columns,
      stepX: (list.clientWidth + gap) / columns,
      stepY: (add?.offsetHeight ?? 32) + ROW_GAP_PX,
    },
  };
}

/** A semester as a place to drop a course. */
export function useDrop(term: FourYearTerm) {
  const { doc } = useModel();
  const over = useDrag((s) => (s.over?.term === term ? s.over.drop : null));
  const setOver = (drop: DropState) =>
    useDrag.setState({ over: { term, drop } });
  const find = (id: string | null) =>
    doc.entries.find((e) => e.id === id) ?? null;
  const slotOf = (event: DragEvent<HTMLElement>, id: string) => {
    const { list, grid } = measure(event.currentTarget);
    const box = list.getBoundingClientRect();
    const count = doc.entries.filter(
      (e) => e.term === term && e.id !== id,
    ).length;
    const at = slotAt(
      { x: event.clientX - box.left, y: event.clientY - box.top },
      grid,
      count,
    );
    return { at, grid };
  };
  return {
    over,
    handlers: {
      onDragOver: (event: DragEvent<HTMLElement>) => {
        if (!event.dataTransfer.types.includes(ENTRY_DRAG_TYPE)) return;
        const entry = find(useDrag.getState().id);
        if (!entry) return;
        if (entry.kind === "credit" && term !== "before") {
          // Not accepted, so the browser shows its own "no drop" cursor.
          if (over?.kind !== "refused") setOver({ kind: "refused" });
          return;
        }
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        const { at, grid } = slotOf(event, entry.id);
        if (
          over?.kind !== "slot" ||
          over.at !== at ||
          over.grid.columns !== grid.columns ||
          over.grid.stepX !== grid.stepX
        )
          setOver({ kind: "slot", at, grid });
      },
      onDragLeave: (event: DragEvent<HTMLElement>) => {
        const inside = event.currentTarget.contains(
          event.relatedTarget as Node | null,
        );
        if (!inside && over) useDrag.setState({ over: null });
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        const entry = find(event.dataTransfer.getData(ENTRY_DRAG_TYPE));
        if (!entry) return;
        event.preventDefault();
        const { at } = slotOf(event, entry.id);
        // With the move, in one paint: the rows already stand where it puts
        // them.
        useDrag.setState(IDLE);
        moveEntry(doc, entry, term, "drag", at);
      },
    },
  };
}
