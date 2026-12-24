import { cn } from "cn";
import type { CSSProperties, ReactNode } from "react";
import { PANEL_HEADER_HEIGHT, UnseenTitle } from "~/ui/page-header";

/** The week's hours' rail (styles.css): wider with larger text. */
export const WEEK_GUTTER = "var(--week-gutter)";

/**
 * Centered over the week's grid, right of its hours and under its day names:
 * an empty schedule's way in. Shared, not the calendar's, as the Worker draws
 * it before the calendar's code (~/features/site/first-visit), where it stays.
 */
export function CanvasCenter({
  bottom = 0,
  children,
}: {
  /** What covers the grid's foot, in px. */
  bottom?: number;
  children: ReactNode;
}) {
  return (
    <div
      // Its height decides what fits (`short`), and what still doesn't
      // runs past the bottom, never up over the day names. It ends where
      // the drawer does. Not by a padding there: that keeps its height,
      // and WebKit only asks a container's question again when the height
      // changes.
      className="canvas-box pointer-events-none absolute inset-x-0 z-10 flex items-center-safe justify-center p-4"
      style={{ top: PANEL_HEADER_HEIGHT, bottom, paddingLeft: WEEK_GUTTER }}
    >
      {children}
    </div>
  );
}

/**
 * The scheduler's canvas before the scheduler: `children` where the calendar
 * will have them, past the rail and the sidebar as this browser last left it,
 * or above a phone's drawer (./layout's own measures). It's the page's main
 * part and holds its title until the scheduler's own is here.
 */
export function PendingCanvas({
  title,
  phoneFoot,
  children,
}: {
  title: string;
  /** What the drawer covers at peek, as CSS. */
  phoneFoot: string;
  children: ReactNode;
}) {
  return (
    <main
      className="pointer-events-none absolute inset-0 flex max-md:pb-(--phone-foot)"
      style={{ "--phone-foot": phoneFoot } as CSSProperties}
    >
      <UnseenTitle>{title}</UnseenTitle>
      <div className="w-14 shrink-0 max-md:hidden" />
      <div
        className={cn(
          "flex min-h-0 min-w-0 flex-1",
          // The sheet's inset and its hairline.
          "border-transparent md:mr-2 md:mb-2 md:border",
        )}
      >
        <div className="w-sidebar shrink-0 max-md:hidden [:root[data-boot-sidebar=closed]_&]:hidden" />
        <div className="relative min-w-0 flex-1">{children}</div>
      </div>
    </main>
  );
}
