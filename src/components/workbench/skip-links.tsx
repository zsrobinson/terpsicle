import { type MouseEvent, type ReactNode, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { WithTooltip } from "~/ui/tooltip";
import { SKIP_LINKS_SLOT_ID } from "./skip-links-slot";

// A workbench's first stops for a keyboard: jump past the bar (and the rail)
// to the canvas or the open panel. Hidden until focused. Real in-page links,
// with the focusing done here so the URL doesn't change.

const linkClass =
  "sr-only rounded-xl border border-keyline bg-raised px-3 py-1.5 font-medium text-base shadow-pop focus:not-sr-only focus:fixed focus:top-2 focus:z-50";

/** Into the slot once it's there (the browser's; the server draws none). */
function AtTheTop({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById(SKIP_LINKS_SLOT_ID)), []);
  return slot ? createPortal(children, slot) : children;
}

export function SkipLinks({
  canvasId,
  canvasName,
  sidebarId,
  onSidebar,
}: {
  /** The canvas's element, which takes focus. */
  canvasId: string;
  /** "calendar", "semesters". */
  canvasName: string;
  /** The open panel's element, the link's target. */
  sidebarId?: string;
  /** Opens a collapsed sidebar or resting drawer, then focuses the panel. */
  onSidebar?: () => void;
}) {
  const toCanvas = (event: MouseEvent) => {
    event.preventDefault();
    document.getElementById(canvasId)?.focus();
  };
  const toSidebar = (event: MouseEvent) => {
    event.preventDefault();
    onSidebar?.();
  };
  return (
    <AtTheTop>
      <WithTooltip label={`Jump past the top bar to the ${canvasName}`}>
        <a
          href={`#${canvasId}`}
          className={`${linkClass} focus:left-2`}
          onClick={toCanvas}
        >
          Skip to {canvasName}
        </a>
      </WithTooltip>
      {sidebarId ? (
        <WithTooltip label="Jump past the top bar to the open panel">
          <a
            href={`#${sidebarId}`}
            className={`${linkClass} focus:left-40`}
            onClick={toSidebar}
          >
            Skip to sidebar
          </a>
        </WithTooltip>
      ) : null}
    </AtTheTop>
  );
}
