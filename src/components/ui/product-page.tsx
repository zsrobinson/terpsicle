import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import type { ReactNode } from "react";
import { STAY_PARAM } from "~/core/routing";
import { RowSize } from "./list-row";
import { WithTooltip } from "./tooltip";

// A page picks a width by how it's read; it never invents one
// (docs/COHESION.md §1.4). This is the page under the app bar: the frame
// draws the bar, and this draws `main` and, on pages you read, the footer.
//
//   text     720  a page of words: Settings, Reviews' pages, the legal
//                  pages, one-column Home, Plan's Import
//   wide    1120  a page of words in two columns: Home, Reviews' landing
//                  and its course and instructor pages
//   note     560  one thing to read or one form: sign-in
//   app     1120  a list you scan across columns: Todo
//   full          a tool with panes, edge to edge: Chat's split
//
// One column, centred on the sheet, at the kit's three widths
// (docs/RULES.md §2). A page of words (`text`, `wide`) starts 32px under
// the bar (16px on a phone) and its column is the named width, with the
// gutter outside it; the others start 16px under the bar. Every width
// keeps a gutter and never scrolls sideways; a canvas scrolls inside its
// own pane.

export type PageWidth = "text" | "wide" | "note" | "app" | "full";

/** A page of words' gutter, outside its column. */
const READING_GUTTER = "w-full px-4 md:px-6";

/** The column's max width, by page kind. */
export const PAGE_WIDTH: Record<Exclude<PageWidth, "full">, string> = {
  text: "max-w-[720px]",
  wide: "max-w-[1120px]",
  note: "max-w-[560px]",
  app: "max-w-[1120px]",
};

/**
 * From a tablet up, a page is a sheet on the frame's chrome: paper, one
 * hairline, 12px corners, 8px in from the window's edges (docs/DESIGN.md
 * §7, "The frame"). A phone's page is the screen itself.
 */
export const PAGE_SHEET =
  "md:mx-2 md:mb-2 md:rounded-xl md:border md:border-hairline md:bg-bg";

type ProductPageProps = {
  children: ReactNode;
  className?: string;
} & (
  | {
      width: "text" | "note";
      /** Privacy, Terms of use and About Terpsicle; on by default. */
      footer?: boolean;
    }
  | {
      /**
       * App pages have no footer unless they're read like a website
       * (Reviews' two-column pages); nothing sits under a canvas.
       */
      width: "app" | "wide";
      footer?: boolean;
    }
  | {
      /** Panes have no footer: nothing sits under a canvas. */
      width: "full";
      footer?: never;
    }
);

export function ProductPage(props: ProductPageProps) {
  const { width, children, className } = props;
  if (width === "full")
    return (
      <main
        className={cn(
          // A phone's panes end above the tab bar (styles.css).
          "flex min-h-0 flex-1 flex-col pb-(--tab-bar-space)",
          PAGE_SHEET,
          "md:overflow-hidden",
          className,
        )}
      >
        {children}
      </main>
    );
  const footer =
    props.width === "note" || props.width === "text"
      ? (props.footer ?? true)
      : (props.footer ?? false);
  if (width === "text" || width === "wide")
    return (
      <div
        data-sheet=""
        className={cn(
          "flex min-h-0 flex-1 flex-col pb-[max(var(--safe-bottom),var(--tab-bar-space))]",
          PAGE_SHEET,
        )}
      >
        <div className={cn(READING_GUTTER, "flex flex-1 flex-col")}>
          <main
            data-reading-column={width}
            className={cn(
              "mx-auto flex w-full flex-1 flex-col gap-6 pt-4 pb-8 md:pt-8",
              PAGE_WIDTH[width],
              className,
            )}
          >
            <RowSize size="reading">{children}</RowSize>
          </main>
        </div>
        {footer ? (
          <div className={READING_GUTTER}>
            <PageFooter className={cn(PAGE_WIDTH[width], "px-0")} />
          </div>
        ) : null}
      </div>
    );
  return (
    // The page's end scrolls up clear of the tab bar and the home indicator.
    <div
      data-sheet=""
      className={cn(
        "flex min-h-0 flex-1 flex-col pb-[max(var(--safe-bottom),var(--tab-bar-space))]",
        PAGE_SHEET,
      )}
    >
      <main
        className={cn(
          "mx-auto flex w-full flex-1 flex-col gap-4 px-4 pt-4 pb-8",
          PAGE_WIDTH[width],
          className,
        )}
      >
        {/* A note is read like a page; an app's lists are scanned. */}
        {width === "note" ? (
          <RowSize size="reading">{children}</RowSize>
        ) : (
          children
        )}
      </main>
      {footer ? <PageFooter className={PAGE_WIDTH[width]} /> : null}
    </div>
  );
}

/**
 * A 40px muted line (44px on a phone): Privacy, Terms of use and About
 * Terpsicle, each a tap target the line's height. Feedback is in the bar.
 * With large text it takes two lines rather than run past the screen.
 */
export function PageFooter({ className }: { className?: string }) {
  return (
    <footer
      data-page-footer
      className={cn(
        // Wraps where large text needs it (200%): never wider than the page.
        "mx-auto flex w-full shrink-0 flex-wrap items-stretch gap-x-4 px-4 text-muted text-xs max-[359px]:gap-x-2 *:flex *:min-h-10 *:items-center max-md:*:min-h-11",
        className,
      )}
    >
      <WithTooltip label="What Terpsicle keeps about you, and why">
        <Link to="/privacy" className="hover:text-fg">
          Privacy
        </Link>
      </WithTooltip>
      <WithTooltip label="How Terpsicle works, in plain words">
        <Link to="/terms" className="hover:text-fg">
          Terms of use
        </Link>
      </WithTooltip>
      <WithTooltip label="Connect Claude or another AI agent to Terpsicle's course data">
        <Link to="/agents" className="hover:text-fg">
          AI agents
        </Link>
      </WithTooltip>
      {/* ?stay: returning visitors would otherwise skip to the scheduler.
          A plain link, since `/` decides that before the router runs. */}
      <WithTooltip label="What Terpsicle is, and its five products">
        <a href={`/?${STAY_PARAM}`} className="hover:text-fg">
          About Terpsicle
        </a>
      </WithTooltip>
    </footer>
  );
}
