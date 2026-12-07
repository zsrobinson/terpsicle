import { Link, type LinkProps } from "@tanstack/react-router";
import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { Button } from "./button";
import { GoogleButton, type GoogleButtonProps } from "./google-button";
import { WithTooltip } from "./tooltip";

// The empty and first-visit template (docs/COHESION.md §1.6), the same in all
// five products: the product's mark, a headline, one sentence, then one
// filled action and at most a quiet link. Where the owner made the paths
// equal (Schedule's two ways to start, Plan's import or sample), they're two
// filled buttons of one size, and any third way is the quiet link. No cards
// around the paths: one composition, not a menu of boxes. A first visit can
// also show what the page will hold (11B, the owner's pick, 2026-12-07):
// with `example`, the same words and buttons sit on one card over a faded
// sketch of it (./empty-example.tsx), which nobody can mistake for theirs.
//
// A list's one-line "nothing here" note is `PanelNote` in src/components/panel.tsx.

/**
 * An action: a route to go to, something to do here, or an address outside
 * the router (sign-in's start, which the Worker answers).
 */
export type EmptyAction = {
  /**
   * Its words. A way into another product is the product's
   * `IntegrationLabel`, its mark before the words (docs/DESIGN.md §7.9).
   */
  label: ReactNode;
  /** A 14px icon before the label (filled buttons only). */
  icon?: ReactNode;
  /** The tooltip, when the label alone doesn't say where it goes. */
  hint?: string;
  /** Its keyboard shortcut, shown in the tooltip ("/"). */
  shortcut?: string;
} & (
  | {
      to: LinkProps["to"];
      search?: LinkProps["search"];
      params?: LinkProps["params"];
    }
  | { onClick: () => void }
  | {
      href: string;
      /** Runs as the page leaves (analytics). */
      onClick?: () => void;
      /**
       * Opens in a new tab, for a step done elsewhere that you come back
       * from (Todo's "Open your ELMS calendar").
       */
      newTab?: boolean;
    }
);

/**
 * Sign-in as the action: Google's own button (./google-button.tsx), never
 * a filled button in the product's hue, since Google's mark sits only on
 * Google's fill.
 */
export type GoogleAction = { google: GoogleButtonProps };

/** A new tab never gets a handle back to this page. */
function tabProps(action: EmptyAction) {
  return "href" in action && action.newTab
    ? { target: "_blank", rel: "noopener noreferrer" }
    : {};
}

type EmptyStateProps = {
  /** The product's `Mark` at 40px. */
  mark?: ReactNode;
  title: string;
  /** One sentence: what will appear here and how. */
  line: ReactNode;
  /** `start` on a page (at the top, left-aligned); `center` in a pane. */
  align?: "start" | "center";
  /** `h1` when it's the whole page (a first visit); `h2` in a page; `h3` in a panel. */
  headingLevel?: 1 | 2 | 3;
  /**
   * One small question every path needs answered first, between the
   * sentence and the actions (Plan's "I started at UMD in"). Rarely needed.
   */
  children?: ReactNode;
  /**
   * A sketch of what the page will hold (`ExampleWeek`, …), drawn faded
   * behind the words, which then sit on a card. For a first visit only.
   */
  example?: ReactNode;
  className?: string;
} & (
  | {
      equal?: false;
      primary: EmptyAction | GoogleAction;
      /** A quiet link after the button. */
      secondary?: EmptyAction;
      quiet?: never;
    }
  | {
      /** Two equal paths: both filled, the same size. */
      equal: true;
      primary: EmptyAction;
      secondary: EmptyAction;
      /** A third way, as a quiet link. */
      quiet?: EmptyAction;
    }
);

export function EmptyState(props: EmptyStateProps) {
  const {
    mark,
    title,
    line,
    align = "start",
    headingLevel = 2,
    primary,
    secondary,
    quiet,
    equal,
    children,
    example,
    className,
  } = props;
  const Heading = `h${headingLevel}` as const;
  const center = align === "center";
  const link = equal ? quiet : secondary;
  const words = (
    <div
      className={cn(
        "flex max-w-[460px] flex-col items-start gap-3",
        center && "m-auto items-center text-center",
        example
          ? // Positioned, so it paints over the example behind it.
            "relative w-full rounded-[min(var(--radius-4xl),24px)] bg-raised p-6 shadow-sm ring-1 ring-fg/5 dark:ring-fg/10"
          : className,
      )}
    >
      {mark ? (
        <div className="flex size-10 items-center justify-center">{mark}</div>
      ) : null}
      <div className="flex flex-col gap-1">
        <Heading className="font-medium text-lg tracking-tight">
          {title}
        </Heading>
        <p className="emph-secondary text-pretty">{line}</p>
      </div>
      {children}
      <div
        className={cn(
          "mt-1 flex flex-wrap items-center gap-3",
          center && "justify-center",
          equal && "self-stretch",
        )}
      >
        {/* Equal paths: both filled and the same size. They share a row
            equally, and when it's too narrow each takes a whole row. */}
        <ActionButton action={primary} className={equal ? EQUAL : undefined} />
        {equal ? <ActionButton action={secondary} className={EQUAL} /> : null}
        {link ? <QuietLink action={link} /> : null}
      </div>
    </div>
  );
  if (!example) return words;
  return (
    <div
      data-slot="empty-example"
      // 32px above and below: the card never reaches the "Example" in the
      // corner, even where it fills a phone's width (docs/QUALITY-GATE.md).
      className={cn(
        "relative isolate flex min-h-[340px] w-full items-center justify-center overflow-hidden rounded-3xl border border-hairline border-dashed bg-bg px-4 py-8",
        className,
      )}
    >
      {/* A drawing, not your data: faded, unlabeled for screen readers and
          out of reach, with a word in its corner saying so. */}
      <div
        aria-hidden="true"
        inert
        className="pointer-events-none absolute inset-0 select-none opacity-30"
      >
        {example}
      </div>
      <span
        aria-hidden="true"
        className="absolute right-3 bottom-2 text-faint text-xs"
      >
        Example
      </span>
      {words}
    </div>
  );
}

function withHint(action: EmptyAction, node: ReactElement) {
  return action.hint ? (
    <WithTooltip label={action.hint} shortcut={action.shortcut}>
      {node}
    </WithTooltip>
  ) : (
    node
  );
}

/** An equal path: grows from nothing, so two share a row evenly. */
const EQUAL = "min-w-fit flex-1 basis-0";

function ActionButton({
  action,
  className,
}: {
  action: EmptyAction | GoogleAction;
  className?: string;
}) {
  if ("google" in action) return <GoogleButton {...action.google} />;
  const content = (
    <>
      {action.icon}
      {action.label}
    </>
  );
  return withHint(
    action,
    "href" in action ? (
      <Button
        size="lg"
        className={className}
        render={
          <a
            href={action.href}
            onClick={action.onClick}
            {...tabProps(action)}
          />
        }
      >
        {content}
      </Button>
    ) : "onClick" in action ? (
      <Button size="lg" onClick={action.onClick} className={className}>
        {content}
      </Button>
    ) : (
      <Button
        size="lg"
        className={className}
        render={
          <Link to={action.to} search={action.search} params={action.params} />
        }
      >
        {content}
      </Button>
    ),
  );
}

const QUIET =
  "font-medium text-muted underline decoration-hairline-strong underline-offset-2 transition-colors hover:text-fg hover:decoration-fg max-md:py-3";

function QuietLink({ action }: { action: EmptyAction }) {
  return withHint(
    action,
    "href" in action ? (
      <a
        href={action.href}
        onClick={action.onClick}
        className={QUIET}
        {...tabProps(action)}
      >
        {action.label}
      </a>
    ) : "onClick" in action ? (
      <button type="button" onClick={action.onClick} className={QUIET}>
        {action.label}
      </button>
    ) : (
      <Link
        to={action.to}
        search={action.search}
        params={action.params}
        className={QUIET}
      >
        {action.label}
      </Link>
    ),
  );
}
