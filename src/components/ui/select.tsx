import { Select as SelectPrimitive } from "@base-ui/react/select";
import { cn } from "cn";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import * as React from "react";
import { GlideFill } from "./glide";
import { HapticTap } from "./haptic";
import {
  MENU_CHECK,
  MENU_CHECK_ROOM,
  MENU_SEPARATOR,
  POPUP_CARD,
  POPUP_LAYER,
  POPUP_MOTION,
  POPUP_SCROLL,
  POSITIONER,
  underBar,
} from "./popup";
import { focusBackQuietly } from "./popup-focus";
import { useDismissOnly } from "./popup-press";

// The kit's select, on Base UI: a field like `Input` (32px, 28px small) whose
// chevron opens the menus' own card under it.

type ChangeDetails = SelectPrimitive.Root.ChangeEventDetails;

type SelectProps = {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string, details: ChangeDetails) => void;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean, details: ChangeDetails) => void;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  children?: React.ReactNode;
};

/**
 * The items' values and labels, read from the `SelectItem`s among the
 * children, so the trigger shows the chosen item's label rather than its
 * value.
 */
function itemsIn(
  node: React.ReactNode,
  items: { value: string; label: React.ReactNode }[] = [],
) {
  React.Children.forEach(node, (child) => {
    if (
      !React.isValidElement<{ children?: React.ReactNode; value?: string }>(
        child,
      )
    )
      return;
    if (child.type === SelectItem && child.props.value !== undefined)
      items.push({ value: child.props.value, label: child.props.children });
    else itemsIn(child.props.children, items);
  });
  return items;
}

function Select({
  value,
  defaultValue,
  onValueChange,
  open,
  defaultOpen,
  onOpenChange,
  children,
  ...props
}: SelectProps) {
  return (
    <SelectPrimitive.Root<string>
      items={itemsIn(children)}
      value={value}
      defaultValue={defaultValue}
      onValueChange={(next, details) => {
        if (next !== null) onValueChange?.(next, details);
      }}
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange}
      // Not modal, as the kit's menus aren't. A modal select keeps
      // blocking the page while its list fades out, so a press on the
      // next field in a form (Ends, right after Starts) went nowhere.
      modal={false}
      {...props}
    >
      {children}
    </SelectPrimitive.Root>
  );
}

function SelectValue(props: SelectPrimitive.Value.Props) {
  return <SelectPrimitive.Value data-slot="select-value" {...props} />;
}

function SelectTrigger({
  className,
  size = "default",
  children,
  ...props
}: SelectPrimitive.Trigger.Props & {
  size?: "sm" | "default";
}) {
  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      data-size={size}
      className={cn(
        // A field (docs/RULES.md §7): a hairline border on paper and the focus ring.
        "flex w-fit min-w-0 items-center justify-between gap-1.5 whitespace-nowrap rounded-lg border border-hairline bg-bg text-fg outline-hidden transition-[color,background-color,box-shadow,border-color]",
        "hover:border-hairline-strong hover:bg-hover-weak focus-ring aria-expanded:bg-hover-weak disabled:pointer-events-none disabled:opacity-50 data-placeholder:text-muted",
        // The heights of the Input and Button beside it: 32px, and 28px small.
        "data-[size=default]:h-8 data-[size=default]:px-2.5 data-[size=default]:text-sm data-[size=sm]:h-7 data-[size=sm]:px-2.5 data-[size=sm]:text-sm",
        // On phones, 44px, and small is 36px with a 44px hit area, like the
        // Button sizes beside it. Scoped by size like the heights above, so
        // it outranks them.
        "finger:data-[size=default]:h-11 finger:data-[size=sm]:hit max-md:data-[size=sm]:h-9",
        "*:data-[slot=select-value]:truncate",
        className,
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon className="flex shrink-0">
        <ChevronDownIcon className="size-4 text-muted" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

function SelectContent({
  className,
  children,
  side,
  align = "start",
  sideOffset = 4,
  collisionPadding = 8,
  finalFocus,
  ...props
}: SelectPrimitive.Popup.Props &
  Pick<
    SelectPrimitive.Positioner.Props,
    "side" | "align" | "sideOffset" | "collisionPadding"
  >) {
  const popup = React.useRef<HTMLDivElement>(null);
  // A press outside only closes it (docs/RULES.md).
  useDismissOnly(popup);
  return (
    <SelectPrimitive.Portal>
      <SelectPositioner
        // The list opens under the trigger, not over it (macOS-style).
        alignItemWithTrigger={false}
        side={side}
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
      >
        <SelectPrimitive.Popup
          ref={popup}
          data-slot="select-content"
          finalFocus={focusBackQuietly(finalFocus, popup)}
          className={cn(
            POPUP_CARD,
            POPUP_MOTION,
            POPUP_SCROLL,
            "relative isolate min-w-[max(--spacing(36),var(--anchor-width))] p-1",
            className,
          )}
          {...props}
        >
          <GlideFill />
          <SelectPrimitive.List>{children}</SelectPrimitive.List>
        </SelectPrimitive.Popup>
      </SelectPositioner>
    </SelectPrimitive.Portal>
  );
}

/** As `MenuPositioner`: measures the bar only while the list is open. */
function SelectPositioner({
  collisionPadding,
  ...props
}: SelectPrimitive.Positioner.Props) {
  return (
    <SelectPrimitive.Positioner
      {...POSITIONER}
      className={POPUP_LAYER}
      collisionPadding={underBar(collisionPadding)}
      {...props}
    />
  );
}

function SelectItem({
  className,
  children,
  note,
  ...props
}: SelectPrimitive.Item.Props & {
  value: string;
  /**
   * Muted words after the option's own, in the list only (the trigger
   * shows the option alone): "didn't teach" beside a term an instructor
   * has no grades in. Words, so it never rests on a look alone.
   */
  note?: React.ReactNode;
}) {
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      className={cn(
        // Its highlight is the list's gliding fill
        // (`GlideFill`); a finger, which the fill skips, gets its own.
        "relative flex min-h-8 finger:min-h-11 w-full select-none items-center gap-2 rounded-lg py-1.5 pl-2 text-sm outline-none [&_svg:not([class*='size-'])]:size-4",
        MENU_CHECK_ROOM,
        // The chosen option is medium beside its check (docs/RULES.md).
        "data-disabled:pointer-events-none pointer-coarse:data-highlighted:bg-hover-weak data-selected:font-medium data-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      {note ? (
        <span className="ml-auto whitespace-nowrap text-muted text-xs">
          {note}
        </span>
      ) : null}
      <span className={MENU_CHECK}>
        <SelectPrimitive.ItemIndicator>
          <CheckIcon className="size-4" />
        </SelectPrimitive.ItemIndicator>
      </span>
      {/* A tick on an iPhone's tap (./haptic). */}
      <HapticTap />
    </SelectPrimitive.Item>
  );
}

function SelectSeparator({
  className,
  ...props
}: SelectPrimitive.Separator.Props) {
  return (
    <SelectPrimitive.Separator
      data-slot="select-separator"
      className={cn(MENU_SEPARATOR, className)}
      {...props}
    />
  );
}

export {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
};
