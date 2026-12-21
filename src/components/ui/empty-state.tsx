import { Link, type LinkProps } from "@tanstack/react-router";
import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { Button } from "./button";
import { GoogleButton, type GoogleButtonProps } from "./google-button";
import { WithTooltip } from "./tooltip";

// The one empty state (docs/RULES.md §9), the same in all five products:
// the product's mark, a headline naming what's empty, one sentence saying
// what to do, then one filled action and at most one outline beside it. It
// sits centered in its region (a canvas, a pane, a page's column) with
// nothing behind it. Where it's the whole page, a product's first visit or
// signed out, it's `StartPage` (./start-page.tsx), which holds it a fixed way
// down and puts an example below it. In a canvas too short for all of it (a
// phone's, over its raised drawer), it's the title and the actions.
//
// A list's one-line "nothing here" note is `PanelNote` in src/components/panel.tsx.

/**
 * An action: a route to go to, something to do here, or an address outside
 * the router (a step done in ELMS).
 */
export type EmptyAction = {
  /**
   * Its words. A way into another product is the product's
   * `IntegrationLabel`, its mark before the words (docs/DESIGN.md §7.9).
   */
  label: ReactNode;
  /** A 14px icon before the label. */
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
 * Google's fill. Only the signed-out template gives one
 * (`SignedOutPage`, src/features/auth/signed-out-page.tsx; rule 12).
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
  /** Names the object that's empty ("Plan A is empty"). */
  title: string;
  /** One sentence: what to do. */
  line: ReactNode;
  /** `h1` when it's the whole page (a first visit); `h2` in a page; `h3` in a panel. */
  headingLevel?: 1 | 2 | 3;
  /**
   * One small question every path needs answered first, between the
   * sentence and the actions (Plan's "I started at UMD in"). Rarely needed.
   */
  children?: ReactNode;
  /**
   * The one filled action, or Google's button on the signed-out template.
   * None where what to do next is already beside it: a room's composer, the
   * search box right above a panel's empty list.
   */
  primary?: EmptyAction | GoogleAction;
  /** The other path: an outline button beside the filled one. */
  secondary?: EmptyAction;
  className?: string;
};

export function EmptyState({
  mark,
  title,
  line,
  headingLevel = 2,
  primary,
  secondary,
  children,
  className,
}: EmptyStateProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "m-auto flex max-w-sm flex-col items-center gap-4 text-center short:gap-3",
        className,
      )}
    >
      {mark ? (
        <div
          data-slot="empty-state-mark"
          className="flex size-10 items-center justify-center short:hidden"
        >
          {mark}
        </div>
      ) : null}
      <div className="flex flex-col gap-1">
        <Heading className="emph-title text-balance text-xl">{title}</Heading>
        <p className="emph-secondary text-balance text-sm short:hidden">
          {line}
        </p>
      </div>
      {children}
      {primary || secondary ? (
        <div
          // A phone stacks them at one width, the longer label's.
          className="flex w-fit gap-2 max-sm:flex-col max-sm:items-stretch sm:flex-wrap sm:items-center sm:justify-center short:flex-col short:items-stretch"
        >
          {primary ? <ActionButton action={primary} variant="default" /> : null}
          {secondary ? (
            <ActionButton action={secondary} variant="outline" />
          ) : null}
        </div>
      ) : null}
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

function ActionButton({
  action,
  variant,
}: {
  action: EmptyAction | GoogleAction;
  variant: "default" | "outline";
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
        variant={variant}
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
      <Button size="lg" variant={variant} onClick={action.onClick}>
        {content}
      </Button>
    ) : (
      <Button
        size="lg"
        variant={variant}
        render={
          <Link to={action.to} search={action.search} params={action.params} />
        }
      >
        {content}
      </Button>
    ),
  );
}
