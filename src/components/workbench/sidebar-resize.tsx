import { cn } from "cn";
import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { clampSidebarWidth, SIDEBAR_WIDTH } from "~/core/schema";
import { useMediaQuery } from "~/hooks/use-media-query";
import {
  applySidebarWidth,
  COMPACT_SIDEBAR_QUERY,
  holdToastsBeside,
  setSidebarWidthVar,
  shownSidebarWidth,
} from "~/lib/sidebar-width";
import { WithTooltip } from "~/ui/tooltip";

// A workbench sidebar's right edge, draggable from 320 to 480px (the owner:
// "draggable would be sick"). A drag moves `--sidebar-width` once per frame
// and saves once, on release; the canvas is flex-1, so it just reflows.
// Arrow keys, Home and End do the same from the keyboard; a double-click
// goes back to the default. Phones have the drawer instead, so a workbench
// only mounts this on desktop, and below 1024px the sidebar is held at its
// minimum, so there's no edge to drag. The width is one preference for every
// workbench, which the head script sets before first paint; each product
// passes the saved value and where to save a new one.

/** How far one arrow key moves the edge. */
export const SIDEBAR_KEY_STEP = 16;

/** The width a key asks for, or null for keys the handle doesn't use. */
export function sidebarWidthForKey(width: number, key: string): number | null {
  switch (key) {
    case "ArrowLeft":
      return clampSidebarWidth(width - SIDEBAR_KEY_STEP);
    case "ArrowRight":
      return clampSidebarWidth(width + SIDEBAR_KEY_STEP);
    case "Home":
      return SIDEBAR_WIDTH.min;
    case "End":
      return SIDEBAR_WIDTH.max;
    default:
      return null;
  }
}

export function SidebarResizeHandle({
  controls,
  width: saved,
  onWidth: setWidth,
}: {
  /** The sidebar's id. */
  controls: string;
  /** The saved width. */
  width: number;
  /** Saves a new width: once per drag, key or double-click. */
  onWidth: (px: number) => void;
}) {
  const compact = useMediaQuery(COMPACT_SIDEBAR_QUERY);
  // What's on screen: drags, keys and the value read from here.
  const width = shownSidebarWidth(saved, compact);
  const [dragging, setDragging] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; start: number; next: number } | null>(null);
  const frame = useRef(0);

  // The saved width (and every change to it) reaches the layout here.
  useEffect(() => applySidebarWidth(saved, width), [saved, width]);
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      if (drag.current) holdToastsBeside(null);
    },
    [],
  );

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, start: width, next: width };
    setDragging(true);
    holdToastsBeside(width);
    // The pointer can outrun the 9px handle: keep the cursor and stop text
    // selection everywhere until release.
    const root = document.documentElement.style;
    root.cursor = "col-resize";
    root.userSelect = "none";
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    d.next = clampSidebarWidth(d.start + event.clientX - d.x);
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const next = drag.current?.next;
      if (next === undefined) return;
      setSidebarWidthVar(next);
      ref.current?.setAttribute("aria-valuenow", String(next));
    });
  };

  const endDrag = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    setDragging(false);
    holdToastsBeside(null);
    const root = document.documentElement.style;
    root.cursor = "";
    root.userSelect = "";
    // The store saves it; if it's unchanged, put the variable back.
    if (d.next === width) setSidebarWidthVar(width);
    else setWidth(d.next);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = sidebarWidthForKey(width, event.key);
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    setWidth(next);
  };

  // A tablet's sidebar is always the minimum (`shownSidebarWidth`): an
  // edge that moves nothing isn't offered.
  if (compact) return null;

  return (
    <WithTooltip label="Drag to resize · double-click to reset" side="right">
      {/* biome-ignore lint/a11y/useSemanticElements: a focusable window splitter (WAI-ARIA), not an <hr> */}
      <div
        ref={ref}
        role="separator"
        aria-orientation="vertical"
        aria-label="Sidebar width"
        aria-controls={controls}
        aria-valuemin={SIDEBAR_WIDTH.min}
        aria-valuemax={SIDEBAR_WIDTH.max}
        aria-valuenow={width}
        tabIndex={0}
        data-dragging={dragging || undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onDoubleClick={() => setWidth(SIDEBAR_WIDTH.default)}
        onKeyDown={onKeyDown}
        // Centred on the sidebar's line, 4px either side of it, so the line
        // itself and the pixels beside it all resize (review round 4: the
        // line gave no resize cursor). The sidebar's clip reaches past its
        // edge to let it out (./layout, `overflow-clip-margin`), and it's
        // above the canvas, so a drag never selects the calendar's text.
        className="group absolute inset-y-0 -right-1 z-30 w-[9px] cursor-col-resize touch-none outline-none"
      >
        {/* Over the sidebar's own hairline; shows only on hover, focus or drag. */}
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-y-0 left-[3px] w-[3px] transition-colors duration-(--dur-quick)",
            dragging
              ? "bg-fg/40"
              : "-outline-offset-1 bg-transparent outline-ring group-hover:bg-hairline-strong group-focus-visible:bg-ring group-focus-visible:outline-1",
          )}
        />
      </div>
    </WithTooltip>
  );
}
