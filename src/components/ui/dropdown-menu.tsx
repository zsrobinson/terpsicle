import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { cn } from "cn";
import * as React from "react";
import { GlideFill } from "./glide";
import { HapticTap } from "./haptic";
import {
  MENU_ITEM,
  MENU_LABEL,
  MENU_POPUP,
  POPUP_LAYER,
  POSITIONER,
  underBar,
} from "./popup";
import { focusBackQuietly } from "./popup-focus";
import { useDismissOnly } from "./popup-press";

// The kit's dropdown menu, on Base UI's Menu, in Ink: a raised card with a
// hairline, 14px items and a quick pop-in (reference prototype `Menu`).

function DropdownMenu({ modal = false, ...props }: MenuPrimitive.Root.Props) {
  // Not modal: a modal menu locks the page's scroll and blocks the rest of
  // it. Focus still moves into the menu, arrows and Esc work, and closing
  // returns focus to the trigger.
  return (
    <MenuPrimitive.Root
      modal={modal}
      // The arrows stop at the first and last item.
      loopFocus={false}
      {...props}
    />
  );
}

function DropdownMenuTrigger(props: MenuPrimitive.Trigger.Props) {
  return <MenuPrimitive.Trigger data-slot="dropdown-menu-trigger" {...props} />;
}

/**
 * A menu's positioner, placed as every kit popup is and clear of the family
 * bar (`underBar`). A component of its own because a portal renders what's in
 * it only while it's open: the bar was measured by every closed menu each
 * time it drew, and a list with one per row laid the page out again for each.
 */
function MenuPositioner({
  collisionPadding = 8,
  ...props
}: MenuPrimitive.Positioner.Props) {
  return (
    <MenuPrimitive.Positioner
      {...POSITIONER}
      className={POPUP_LAYER}
      collisionPadding={underBar(collisionPadding)}
      {...props}
    />
  );
}

type ContentProps = MenuPrimitive.Popup.Props &
  Pick<
    MenuPrimitive.Positioner.Props,
    "side" | "align" | "sideOffset" | "alignOffset" | "collisionPadding"
  >;

function DropdownMenuContent({
  className,
  side,
  sideOffset = 6,
  align = "start",
  alignOffset,
  collisionPadding = 8,
  finalFocus,
  children,
  ...props
}: ContentProps) {
  const popup = React.useRef<HTMLDivElement>(null);
  // A press outside only closes it (docs/RULES.md).
  useDismissOnly(popup);
  return (
    <MenuPrimitive.Portal>
      <MenuPositioner
        side={side}
        sideOffset={sideOffset}
        align={align}
        alignOffset={alignOffset}
        // Keeps menus off the screen's edge on phones.
        collisionPadding={collisionPadding}
      >
        <MenuPrimitive.Popup
          ref={popup}
          data-slot="dropdown-menu-content"
          // Focus goes back to the trigger: its tooltip would open over
          // what the person was looking at.
          finalFocus={focusBackQuietly(finalFocus, popup)}
          className={cn(MENU_POPUP, className)}
          {...props}
        >
          <GlideFill />
          {children}
        </MenuPrimitive.Popup>
      </MenuPositioner>
    </MenuPrimitive.Portal>
  );
}

type ItemProps = MenuPrimitive.Item.Props & {
  variant?: "default" | "destructive";
};

/**
 * A pick: `onClick` runs on a press, Enter or Space, and the menu closes
 * (`closeOnClick={false}` keeps it open). `render` draws it as a link.
 */
function DropdownMenuItem({
  className,
  variant = "default",
  children,
  ...props
}: ItemProps) {
  const destructive = variant === "destructive";
  return (
    <MenuPrimitive.Item
      data-slot="dropdown-menu-item"
      data-variant={variant}
      className={cn(MENU_ITEM, destructive && "text-error", className)}
      {...props}
    >
      {children}
      {/* An iPhone's tick on a tap (./haptic), never on a destructive item. */}
      {destructive ? null : <HapticTap />}
    </MenuPrimitive.Item>
  );
}

/**
 * A heading over the items that follow. A plain line: Base UI's group
 * label only works inside a group, and these head a run of items.
 */
function DropdownMenuLabel({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dropdown-menu-label"
      data-glide-skip=""
      className={cn(MENU_LABEL, className)}
      {...props}
    />
  );
}

export {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
  MenuPositioner,
};
