import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import type * as React from "react";
import { HapticTap } from "./haptic";

// The one button (docs/RULES.md §7): flat, with a transparent border that
// becomes the focus ring's solid edge, a soft halo around it, and a press
// that moves it down a pixel. The fill runs under the border, so a filled
// button is as tall as the outlined one beside it.
const buttonVariants = cva(
  "group/button inline-flex max-w-full shrink-0 items-center justify-center gap-1.5 text-balance text-center rounded-lg border border-transparent text-sm font-medium outline-hidden select-none transition-[color,background-color,border-color,box-shadow,translate] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        // Filled in the product's hue (ink on Home and Settings), a tenth
        // toward the text color on hover.
        default:
          "bg-primary text-primary-fg hover:bg-[color-mix(in_oklab,var(--primary),var(--fg)_10%)]",
        outline:
          "border-hairline bg-bg hover:bg-hover hover:text-fg aria-expanded:bg-hover aria-expanded:text-fg data-popup-open:bg-hover dark:bg-transparent dark:hover:bg-hover",
        secondary:
          "bg-hover text-fg hover:bg-[color-mix(in_oklab,var(--hover),var(--fg)_5%)] aria-expanded:bg-hover data-popup-open:bg-hover",
        ghost:
          "hover:bg-hover hover:text-fg aria-expanded:bg-hover aria-expanded:text-fg data-popup-open:bg-hover data-popup-open:text-fg",
        // A soft red fill, never a solid one (docs/DESIGN.md §5: don't yell).
        destructive:
          "bg-error/10 text-error hover:bg-error/20 focus-visible:border-error/40 focus-visible:ring-error/20",
        // The same red as words alone: a delete at the foot of a sheet, or in
        // a row, that has Undo. Taking something off (Remove) is a ghost.
        "ghost-destructive":
          "text-error hover:bg-error/10 focus-visible:border-error/40 focus-visible:ring-error/20",
        link: "text-fg underline-offset-4 hover:underline",
      },
      // Heights are minimums: a label wider than the room it has wraps
      // instead of running off the screen (200% text, WCAG 1.4.4). On
      // phones (below md), where a finger presses it, a page's actions are
      // 44px tall, and the compact sizes keep their look with a 44×44 hit
      // area around them (`hit`; docs/ACCESSIBILITY.md, "Touch targets").
      // Pages never add their own phone heights.
      size: {
        default: "min-h-8 px-3 max-md:min-h-11",
        // A first visit's actions (EmptyState): 36px on a desktop.
        lg: "min-h-9 px-4 max-md:min-h-11",
        sm: "min-h-7 gap-1 px-3 max-md:hit max-md:min-h-9",
        // The one size for actions inside list rows ("Switch", "Stop
        // watching"). `row` is its older name.
        xs: "min-h-6 gap-1 px-2.5 text-xs max-md:hit max-md:min-h-8 [&_svg:not([class*='size-'])]:size-3",
        row: "min-h-6 gap-1 px-2.5 text-xs max-md:hit max-md:min-h-8 [&_svg:not([class*='size-'])]:size-3",
        icon: "size-8 max-md:hit max-md:size-10",
        "icon-xs":
          "size-6 max-md:hit max-md:size-8 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-7 max-md:hit max-md:size-9",
        "icon-lg": "size-9 max-md:hit max-md:size-10",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    /**
     * Another element to draw as the button, such as a link: Base UI's
     * `render` (`render={<Link to="/plan" />}`), with the button's classes
     * and the children given here.
     */
    render?: React.ReactElement<Record<string, unknown>>;
    /**
     * A tick on iPhone when a finger presses it (`./haptic`). Off by
     * default: turn it on for a commit that changes the plan ("Add 0101",
     * "Switch"), never on ghost or link buttons.
     */
    haptic?: boolean;
  };

function Button({
  className,
  variant,
  size,
  render,
  haptic = false,
  children,
  ref,
  ...props
}: ButtonProps) {
  const inner = haptic ? (
    <>
      {children}
      <HapticTap />
    </>
  ) : (
    children
  );
  return useRender({
    defaultTagName: "button",
    render,
    ref,
    props: {
      "data-slot": "button",
      // Which look it has: e2e/screens checks at most one filled
      // ("default") button shows per view (docs/QUALITY-GATE.md).
      "data-variant": variant ?? "default",
      // Base UI would make a bare <button> type="button"; ours stay plain,
      // so one in a form still submits it, as before.
      type: undefined,
      className: cn(
        buttonVariants({ variant, size }),
        haptic && "relative",
        className,
      ),
      ...props,
      children: inner,
    },
  });
}

/**
 * A bar's icon button (the top bar's theme, share, bell, feedback): the
 * ghost icon button at the bar's one control height, 28px, on phones too (a
 * 44px hit area around it). For a trigger that has to stay a plain element
 * (an ActionMenu's or a popover's). Its icon rests in the muted gray and
 * darkens on hover, so the bar's chrome stays quiet.
 */
const BAR_ICON_BUTTON = cn(
  buttonVariants({ variant: "ghost", size: "icon-sm" }),
  "text-muted max-md:size-7",
);

/**
 * A bar's labeled button ("Feedback", the account): the small ghost, as
 * wide as its words rounded up to a whole pixel, so nothing after it sits
 * on a half pixel.
 */
const BAR_BUTTON = cn(
  buttonVariants({ variant: "ghost", size: "sm" }),
  "w-whole px-2 text-muted max-md:min-h-7",
);

/**
 * A picker in a bar (the term, a plan's name, "2 more"): a ghost control in
 * ink whose chevron (`data-icon="inline-end"`) says it opens choices. A
 * button that isn't a picker never has one; options are a ⋯.
 */
const BAR_PICKER =
  "flex h-7 w-whole min-w-0 max-w-full items-center gap-1.5 rounded-lg px-2 font-medium text-sm text-fg outline-hidden transition-colors hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/30 has-data-[icon=inline-end]:pr-1.5 data-popup-open:bg-hover [&_svg:not([class*='size-'])]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-muted";

export { BAR_BUTTON, BAR_ICON_BUTTON, BAR_PICKER, Button, buttonVariants };
