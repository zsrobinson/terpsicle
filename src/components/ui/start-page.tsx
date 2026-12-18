import { cn } from "cn";
import type { ReactNode } from "react";
import { EmptyExample } from "./empty-example";
import { type EmptyAction, EmptyState, type GoogleAction } from "./empty-state";
import { PAGE_WIDTH, PageFooter, ProductPage } from "./product-page";

// A product's start page (docs/RULES.md §9): its first visit, or what it
// shows signed out, where that's the whole page. One composition in every
// product, so going from one to the next changes the words and nothing else:
// the product's mark a fixed way down from the sheet's top, the title, one
// sentence, the actions, then, 32px on, what helps you decide: words at the
// reading width, or an example at the page's.
//
// It starts at a fixed offset and isn't centered in the height left over,
// which put Plan's mark 230px lower than Todo's and moved it with the
// window. An empty state in a region of a workbench (a canvas, a room) is
// centered there instead: that's a plain `EmptyState`.

/** How far the mark stands from the sheet's top: 64px, 32px on a phone. */
const START = "flex flex-col gap-8 pt-8 md:pt-16";

export type StartPageProps = {
  /** The product's `Mark` at 40px. */
  mark: ReactNode;
  /** The page's h1: what this is for, or what to start. */
  title: string;
  /** One sentence. */
  line: ReactNode;
  primary: EmptyAction | GoogleAction;
  secondary?: EmptyAction;
  /** One small question both actions need answered first (`EmptyState`). */
  question?: ReactNode;
  /** Words to read before starting, at the reading width. */
  children?: ReactNode;
  /** What the page will hold, drawn under "Example" at the page's width. */
  example?: ReactNode;
  /**
   * In a workbench's canvas, which is already the page's `main` (Todo's,
   * which keeps one frame as the account arrives): the page scrolls inside
   * it, at the same offsets.
   */
  inCanvas?: boolean;
};

export function StartPage({
  mark,
  title,
  line,
  primary,
  secondary,
  question,
  children,
  example,
  inCanvas = false,
}: StartPageProps) {
  const content = (
    <>
      <EmptyState
        headingLevel={1}
        mark={mark}
        title={title}
        line={line}
        primary={primary}
        {...(secondary ? { secondary } : {})}
        // Held to the top, never centered in the height left over.
        className="my-0"
      >
        {question}
      </EmptyState>
      {children ? (
        <div
          className={cn(
            "mx-auto flex w-full flex-col gap-8",
            PAGE_WIDTH.reading,
          )}
        >
          {children}
        </div>
      ) : null}
      {example ? <EmptyExample>{example}</EmptyExample> : null}
    </>
  );
  // Read like a page, so it has the footer.
  if (!inCanvas)
    return (
      <ProductPage width="app" footer className={START}>
        {content}
      </ProductPage>
    );
  return (
    <div className="scroll-thin flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div
        className={cn("mx-auto w-full flex-1 px-4 pb-8", START, PAGE_WIDTH.app)}
      >
        {content}
      </div>
      <PageFooter className={PAGE_WIDTH.app} />
    </div>
  );
}
