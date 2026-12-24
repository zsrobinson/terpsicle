import { cn } from "cn";
import {
  type ComponentType,
  type LazyExoticComponent,
  lazy,
  type ReactNode,
  Suspense,
  useState,
} from "react";
import { MOBILE_QUERY } from "~/hooks/use-media-query";
import { usePrinting } from "~/hooks/use-printing";
import { PEEK_REM } from "~/lib/drawer-heights";
import { ChunkLoadError, PanelLoadBoundary } from "../panel-load-boundary";
import { SidebarResizeHandle } from "./sidebar-resize";

/**
 * The sheet a desktop page's content sits on: paper, one hairline, 12px
 * corners, 8px in from the window's right and bottom edges. The bar and
 * the rail sit on the chrome around it.
 */
export const SHEET =
  "mr-2 mb-2 flex min-h-0 min-w-0 flex-1 overflow-hidden rounded-xl border border-hairline bg-bg";

/** The drawer at peek: its strip, then the tab bar and the home indicator's inset. */
export const PEEK_CSS = `calc(${PEEK_REM}rem + var(--tab-bar-height) + var(--safe-bottom))`;

// The workbench (CONTEXT.md; docs/COHESION.md §4): a product laid out like
// the scheduler. Its part of the top bar; a rail of the product's views, one sidebar
// panel and a canvas that fills the rest; on phones (below 768px) the same
// pieces with the sidebar in a bottom drawer. Schedule and Plan are
// workbenches: each brings its own part, views and canvas, and this lays
// them out the same way.

export function Workbench({
  mobile,
  bar,
  rail,
  sidebar,
  drawer,
  canvas,
  canvasId,
  canvasClassName,
  before,
  after,
  paperTitle,
}: {
  mobile: boolean;
  /** The product's part of the top bar (~/components/page-bar). */
  bar: ReactNode;
  /** Desktop: a `WorkbenchRail`, or null where there's one tool. */
  rail: ReactNode;
  /** Desktop: a `WorkbenchSidebar`. */
  sidebar: ReactNode;
  /** Phones: the product's drawer, a lazy component (`lazyDrawer`). */
  drawer: ReactNode;
  /** The calendar, the board. */
  canvas: ReactNode;
  /** The canvas's id, for skip links and focus. */
  canvasId: string;
  canvasClassName?: string;
  /** Before the bar: skip links. */
  before?: ReactNode;
  /** After everything: toasts. */
  after?: ReactNode;
  /** What the canvas is, over it on paper, where there's no bar to say so. */
  paperTitle?: ReactNode;
}) {
  const main = (
    <main
      id={canvasId}
      tabIndex={-1}
      className={cn(
        mobile ? "min-h-0 flex-1 outline-none" : "min-w-0 flex-1 outline-none",
        // No drawer (Todo signed out): it ends above the tab bar.
        mobile && !drawer && "pb-(--tab-bar-space)",
        canvasClassName,
      )}
      // The drawer at peek, on the tab bar: room to scroll the last thing
      // clear of it, and scrolling into view (focus, a link to a place)
      // stops above it, never under it (WCAG 2.4.11).
      style={
        mobile && drawer
          ? { paddingBottom: PEEK_CSS, scrollPaddingBottom: PEEK_CSS }
          : undefined
      }
    >
      {paperTitle ? <PaperTitle>{paperTitle}</PaperTitle> : null}
      {canvas}
    </main>
  );
  return (
    <div data-app-shell="" className="flex min-h-0 flex-1 flex-col">
      {before}
      {bar}
      {mobile ? (
        // The canvas paints at once, with its own loading state (a phone's
        // day skeleton), and the drawer joins it at peek once its code is
        // in (lazyDrawer has fetched it since the product's module ran,
        // alongside its data). Waiting for the drawer left a slow phone's
        // page blank under the bar for seconds (review round 6). A drawer
        // that fails to load shows its error in place, and the canvas stays.
        // It waits beside the canvas, never around it: a canvas in the
        // boundary mounts afresh as the drawer arrives, dropping its scroll,
        // focus and state.
        <>
          {main}
          <PanelLoadBoundary title="Sidebar">
            <Suspense fallback={null}>{drawer}</Suspense>
          </PanelLoadBoundary>
        </>
      ) : (
        <div className="flex min-h-0 flex-1">
          {rail}
          {/* The sheet: the panel and the canvas, one surface on the chrome;
              8px in on the left too where there's no rail. */}
          <div
            data-sheet={rail ? "rail" : ""}
            className={cn(SHEET, !rail && "ml-2")}
          >
            {sidebar}
            {main}
          </div>
        </div>
      )}
      {after}
    </div>
  );
}

/** Over the canvas on paper. Drawn only then: on screen the bar says it. */
function PaperTitle({ children }: { children: ReactNode }) {
  if (!usePrinting()) return null;
  return <p className="emph-heading pb-2 text-base">{children}</p>;
}

/**
 * The desktop sidebar: one panel, its right edge draggable. `width` is the
 * saved width, or null while it loads (the head script has already drawn
 * it, so the handle waits rather than draw the default first).
 */
export function WorkbenchSidebar({
  id,
  open,
  width,
  onWidth,
  children,
}: {
  id: string;
  open: boolean;
  width: number | null;
  onWidth: (px: number) => void;
  children: ReactNode;
}) {
  // Slides only when it's opened or closed, never as it first draws
  // (styles.css, `[data-slide-panel]`). Set after mount, the slide could
  // land before the browser's first style pass, and `@starting-style`
  // then drew a first open from 0: Plan's board took the window's width
  // and the sidebar slid in over 4 frames, shoving it 359px (review round
  // 15). Only a change of `open` after the first render turns it on.
  const [slide, setSlide] = useState(false);
  const [drawnOpen, setDrawnOpen] = useState(open);
  if (open !== drawnOpen) {
    setDrawnOpen(open);
    setSlide(true);
  }
  return (
    <aside
      id={id}
      aria-label="Sidebar"
      hidden={!open}
      data-sheet-side=""
      data-slide-panel=""
      data-slide={slide ? "" : undefined}
      // Its slide clips what runs past it (styles.css), all but the resize
      // handle's half over the canvas: 4px past the line (5 from inside it).
      className="relative w-sidebar shrink-0 [overflow-clip-margin:5px]"
    >
      {/* Its own width while the panel's runs to 0, so its rows are clipped
          as it slides rather than squeezed; its last pixel is the line's. */}
      <div className="flex h-full min-h-0 w-sidebar flex-col pr-px">
        {children}
      </div>
      {/* The line between the sidebar and the canvas, one element for every
          workbench, drawn over the panel. A border can't be it: with the
          clip let out for the handle, a panel with a background painted
          over its own border (review round 4: Schedule lost its line). */}
      <span
        aria-hidden="true"
        data-sidebar-divider=""
        className="pointer-events-none absolute inset-y-0 right-0 z-20 w-px bg-hairline"
      />
      {width === null ? null : (
        <SidebarResizeHandle controls={id} width={width} onWidth={onWidth} />
      )}
    </aside>
  );
}

/**
 * A product's phone drawer, in its own chunk: desktops never load it, and
 * phones start fetching it as the product's module runs, alongside its
 * data. It's a layout, not a place, so it's a lazy component rather than a
 * route. A chunk that fails can be tried again (PanelLoadBoundary says so).
 */
export function lazyDrawer<P extends object>(
  load: () => Promise<ComponentType<P> | undefined>,
): LazyExoticComponent<ComponentType<P>> {
  let pending: Promise<ComponentType<P>> | undefined;
  const get = () => {
    pending ??= load()
      .then((component) => {
        // A failed chunk rejects, or is nothing where its failure was taken
        // on the way (a canceled `vite:preloadError`).
        if (!component) throw new Error("empty module");
        return component;
      })
      .catch((error: unknown) => {
        // A failed chunk (offline, a deploy in between) can be tried again.
        pending = undefined;
        throw new ChunkLoadError(error);
      });
    return pending;
  };
  if (typeof window !== "undefined" && window.matchMedia(MOBILE_QUERY).matches)
    get().catch(() => {});
  return lazy(() => get().then((component) => ({ default: component })));
}
