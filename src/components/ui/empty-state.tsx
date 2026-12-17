import { Link, type LinkProps } from "@tanstack/react-router";
import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { Button } from "./button";
import { GoogleButton, type GoogleButtonProps } from "./google-button";
import { WithTooltip } from "./tooltip";

// The empty and first-visit template (docs/PRODUCT-MODEL.md §4.4 rule 11),
// the same in all five products: the product's mark, a title naming the
// object, one sentence saying what to do, then one filled action and at
// most one outline beside it. Two equally valid paths (Schedule's Search or
// Generate, Plan's sample or transcript) are that pair: equally reachable,
// not equally loud (rule 7). It sits on a workbench's canvas or in a
// reading page's content, with nothing behind it: no card, no example. An
// example, where one helps, goes below it in flow (`EmptyExample`,
// ./empty-example.tsx).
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
  /** `start` on a page (at the top, left-aligned); `center` on a canvas or in a pane. */
  align?: "start" | "center";
  /** `h1` when it's the whole page (a first visit); `h2` in a page; `h3` in a panel. */
  headingLevel?: 1 | 2 | 3;
  /**
   * One small question every path needs answered first, between the
   * sentence and the actions (Plan's "I started at UMD in"). Rarely needed.
   */
  children?: ReactNode;
  /** The one filled action, or Google's button on the signed-out template. */
  primary: EmptyAction | GoogleAction;
  /** The other path: an outline button beside the filled one. */
  secondary?: EmptyAction;
  className?: string;
};

export function EmptyState({
  mark,
  title,
  line,
  align = "start",
  headingLevel = 2,
  primary,
  secondary,
  children,
  className,
}: EmptyStateProps) {
  const Heading = `h${headingLevel}` as const;
  const center = align === "center";
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "flex max-w-[460px] flex-col items-start gap-3",
        center && "m-auto items-center text-center",
        className,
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
          // A phone stacks them at one width, the longer label's (RULES L3;
          // review round 22: wrapped, each centred at its own, 181 and
          // 188px); wider, side by side.
          "mt-1 flex w-fit gap-3 max-sm:flex-col max-sm:items-stretch sm:flex-wrap sm:items-center",
          center && "sm:justify-center max-sm:self-center",
        )}
      >
        <ActionButton action={primary} variant="default" />
        {secondary ? (
          <ActionButton action={secondary} variant="outline" />
        ) : null}
      </div>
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
