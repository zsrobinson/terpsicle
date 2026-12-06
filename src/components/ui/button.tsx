import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import type * as React from "react";
import { HapticTap } from "./haptic";

// shadcn/ui button (docs/DESIGN.md §7): a soft shadow on the filled and
// outline variants, and a press that moves the button down a pixel, as
// Rhea's do. Ghost and link buttons stay flat, so a row of icon buttons
// doesn't turn into a row of boxes.
const PRESS = "active:translate-y-px";

const buttonVariants = cva(
  "inline-flex max-w-full shrink-0 items-center justify-center gap-1.5 text-balance text-center rounded-2xl font-medium transition-[color,background-color,box-shadow,translate] focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50 disabled:shadow-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        // Filled in the product's hue (ink on Home and Settings).
        default: `bg-primary text-primary-fg shadow-offset-filled hover:bg-primary/85 ${PRESS}`,
        outline: `border border-hairline-strong bg-raised text-fg shadow-offset hover:bg-hover ${PRESS}`,
        ghost: "text-muted hover:bg-hover hover:text-fg",
        link: "text-fg underline-offset-4 hover:underline",
      },
      // On phones (below md), where a finger presses it, a page's actions
      // are 44px tall, and the compact sizes keep Rhea's look with a 44×44
      // hit area around them (`hit`; docs/ACCESSIBILITY.md, "Touch
      // targets"). Pages never add their own phone heights. Heights are
      // minimums: a label wider than the room it has wraps instead of
      // running off the screen (200% text, WCAG 1.4.4).
      size: {
        default: "min-h-8 px-3 max-md:min-h-11",
        // A first visit's actions (EmptyState): 36px on a desktop.
        lg: "min-h-9 px-4 max-md:min-h-11",
        sm: "min-h-7 px-2.5 max-md:hit max-md:min-h-9",
        // The one size for actions inside list rows ("Switch", "Stop watching").
        row: "min-h-6 rounded-xl px-2 text-sm max-md:hit max-md:min-h-8",
        icon: "size-8 max-md:hit max-md:size-10",
        "icon-sm": "size-7 max-md:hit max-md:size-9",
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

export { Button, buttonVariants };
