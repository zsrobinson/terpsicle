import { cn } from "cn";
import type { ReactNode } from "react";

// "Which one of several" (docs/PRODUCT-MODEL.md §5): the one you're on is a
// 40px pill holding its icon and its name; the others are their icons alone,
// their names kept for screen readers and tooltips. The phone's tab bar
// (~/ui/tab-bar-item) and the workbench drawer's tool strip
// (~/components/workbench/tool-strip) both draw it. Its fill is the hover's
// own, never a product's tint (docs/RULES.md).
//
// It's the inside of a control: the caller's link or button is the target (44px
// at least), and its `group` lets a press show on the pill at once.

export function SlidingPill({
  current,
  icon,
  label,
  rest = "opacity-50 grayscale",
  after,
}: {
  current: boolean;
  /** Drawn as decoration: the label names it. */
  icon: ReactNode;
  /** One word, beside the icon while current. */
  label: ReactNode;
  /**
   * The icon's look while not current: the tab bar's colored marks rest in
   * gray at half strength; a tool's icon is already muted ink.
   */
  rest?: string;
  /** Inside the name, after it: an outside link's arrow. */
  after?: ReactNode;
}) {
  return (
    <span
      data-tab-pill=""
      className={cn(
        "flex h-10 items-center rounded-full px-3",
        // A finger's press shows at once; lifting it eases back.
        "transition-colors duration-(--dur-base) group-pressed:bg-hover group-pressed:duration-0",
        current && "bg-hover-weak",
      )}
    >
      <span
        data-tab-icon=""
        className={cn(
          "flex shrink-0 transition-[filter,opacity] duration-(--dur-base)",
          !current && rest,
        )}
      >
        {icon}
      </span>
      <span
        data-tab-label=""
        className={cn(
          "overflow-hidden whitespace-nowrap font-medium text-sm leading-none",
          "transition-[max-width,margin,opacity] duration-(--dur-slow) ease-out motion-reduce:transition-none",
          current ? "ml-1.5 max-w-24 opacity-100" : "ml-0 max-w-0 opacity-0",
        )}
      >
        {label}
        {after}
      </span>
    </span>
  );
}
