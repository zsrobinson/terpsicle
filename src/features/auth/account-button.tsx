import { cn } from "cn";
import {
  Ellipsis,
  LogIn,
  LogOut,
  MonitorX,
  Settings,
  ShieldCheck,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { AboutItems } from "~/components/product-menu";
import { ThemeMenuItems } from "~/components/theme-toggle";
import type { MeUser } from "~/core/schema";
import { InstallAppMenuItem } from "~/features/pwa/install-entry";
import { SaveLine } from "~/features/sync/save-dot";
import { useMediaQuery } from "~/hooks/use-media-query";
import { track } from "~/lib/analytics";
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuLinkItem,
  ActionMenuSeparator,
  ActionMenuText,
} from "~/ui/action-menu";
import { BAR_BUTTON, BAR_ICON_BUTTON, buttonVariants } from "~/ui/button";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import {
  REMOVE_NOTE,
  SIGN_OUT_NOTE,
  signOutFailure,
  useAccount,
} from "./account-store";
import { Avatar } from "./avatar";
import { currentPath } from "./sign-in-panel";

// The account control (docs/PRODUCT-MODEL.md §2.5): one control, last in the
// bar, at every size. Signed in, your initials, whose menu holds who you are,
// where your changes are (the save dot's long form), Settings, the theme,
// Install, on a phone Feedback, Support and Notifications, About, and Sign
// out last. Signed out, an outline "Sign in" that goes to /signin, and ⋯
// beside it with the same menu's rows 3 to 7. One menu at every size, the
// kit's ActionMenu (a sheet on phones). Sign-in is invited, never required.
//
// While /api/me answers it draws what this browser last saw, from the frame
// snapshot the head script read before the first paint (~/lib/boot-hints):
// the initials in their circle, or "Sign in" and ⋯. Nothing moves when
// the answer comes.

/** The signed-out "Sign in": an outline, never filled, as small as the bar's. */
const SIGN_IN_CLASS = cn(
  buttonVariants({ variant: "outline", size: "sm" }),
  // On a phone too narrow for its words, its icon alone, as quiet as the
  // bar's other icon buttons (`BAR_ICON_BUTTON`).
  "w-whole max-md:min-h-7 max-[430px]:w-7 max-[430px]:border-transparent max-[430px]:bg-transparent max-[430px]:px-0 max-[430px]:text-muted",
);

/** Where `SIGN_IN_CLASS` and `SignInFace` draw the icon alone. */
const SIGN_IN_ICON_ALONE = "(max-width: 430px)";

export function AccountButton({
  phoneItems = null,
  note = null,
  signInPage = false,
  side = "bottom",
}: {
  /** Where its menu opens: under it, or beside it. */
  side?: "bottom" | "right";
  /**
   * The page is sign-in itself: "Sign in" is drawn as the page you're on.
   */
  signInPage?: boolean;
  /**
   * Rows a phone's bar has no room for (Send feedback, Support,
   * Notifications), between Install and About.
   */
  phoneItems?: ReactNode;
  /**
   * Something in the menu waiting to be seen ("3 unread notifications",
   * when a phone's bar has no room for the bell): a dot on the initials,
   * and these words after the name.
   */
  note?: string | null;
}) {
  const status = useAccount((s) => s.status);
  const last = useAccount((s) => s.lastKnown);
  const user = useAccount((s) => s.user);
  const signIn = useAccount((s) => s.flags.signIn);
  // Before any answer or remembered flags (a first visit whose first ask
  // failed), Sign in's place is the head script's: drawn, as it was.
  const unsure = useAccount((s) => s.status === "loading" || !s.flagsKnown);
  if (status === "loading" && last !== "signed-out")
    return <AccountPlaceholder />;
  if (status === "signed-in" && user)
    return (
      <AccountMenu
        user={user}
        phoneItems={phoneItems}
        note={note}
        side={side}
      />
    );
  return (
    <span data-account-entry="" className="flex items-center gap-1">
      {/* While /api/me answers after a signed-out visit, the flags are
          this browser's last: sign-in's place follows the head script's
          mark, so nothing moves if it was turned off. */}
      {signIn || unsure ? (
        <SignInLink
          here={signInPage}
          className={
            unsure ? "[:root[data-boot-signin=off]_&]:hidden" : undefined
          }
        />
      ) : null}
      <MoreMenu phoneItems={phoneItems} side={side} />
    </span>
  );
}

/**
 * The control's box while /api/me answers, from the frame snapshot: the
 * initials where this browser was last signed in, else "Sign in" and ⋯,
 * drawn as they'll be. A placeholder, so nothing in it can be pressed.
 */
function AccountPlaceholder() {
  return (
    <span
      aria-hidden="true"
      data-testid="account-placeholder"
      className="flex items-center"
    >
      <span
        className={cn(
          BAR_BUTTON,
          "pointer-events-none px-1.5 [:root[data-boot-account=out]_&]:hidden",
        )}
      >
        {/* The initials' circle, as Avatar draws it, with the snapshot's
            letters (empty, never a guess, when there are none). */}
        <span
          className={cn(
            "flex size-6 shrink-0 items-center justify-center bg-accent font-medium text-2xs text-accent-fg before:content-(--boot-initials)",
            RADIUS.dot,
          )}
        />
      </span>
      {/* Drawn, as they'll be: the bar's end is its final shape from the
          first frame, not filled in after the rest (review round 9). */}
      <span className="pointer-events-none hidden items-center gap-1 [:root[data-boot-account=out]_&]:flex">
        <span
          className={cn(
            SIGN_IN_CLASS,
            "[:root[data-boot-signin=off]_&]:hidden",
          )}
        >
          <SignInFace />
        </span>
        <span className={BAR_ICON_BUTTON}>
          <Ellipsis size={16} strokeWidth={1.75} />
        </span>
      </span>
    </span>
  );
}

/**
 * "Sign in", to /signin and back to this page. On the sign-in page itself
 * it's drawn all the same, the page you're on (`here`): the bar's end is
 * the same everywhere, and what its first frame drew stays (the owner,
 * review round 14: an unseen placeholder painted "Sign in", then took it
 * away, leaving a hole in the bar). There it goes nowhere, so it isn't a
 * stop for Tab, and a press can't reload the page and lose the way back.
 */
function SignInLink({
  here,
  className,
}: {
  here: boolean;
  className?: string;
}) {
  const iconAlone = useMediaQuery(SIGN_IN_ICON_ALONE);
  if (here)
    return (
      // biome-ignore lint/a11y/useValidAnchor: the page you're on, so nowhere to go
      <a
        role="link"
        aria-disabled="true"
        aria-current="page"
        className={cn(SIGN_IN_CLASS, "pointer-events-none", className)}
      >
        <SignInFace />
      </a>
    );
  return (
    // Its words say it where they fit; its icon alone needs the tooltip (a
    // narrow window, or a desktop zoomed in, has a pointer too).
    <WithTooltip label="Sign in" disabled={!iconAlone}>
      <a
        href="/signin"
        onClick={(event) => {
          // Back to this very page, search and all, as it is when pressed.
          event.currentTarget.href = `/signin?return=${encodeURIComponent(currentPath())}`;
        }}
        className={cn(SIGN_IN_CLASS, className)}
      >
        <SignInFace />
      </a>
    </WithTooltip>
  );
}

/** Signed out: ⋯, the account menu's rows 3 to 7. */
function MoreMenu({
  phoneItems,
  side,
}: {
  phoneItems: ReactNode;
  side: "bottom" | "right";
}) {
  return (
    <ActionMenu
      title="More"
      tooltip="Settings, theme and more"
      align="end"
      side={side}
      // At least 300px, and as wide as its widest row (the Theme row), so
      // nothing in it ever runs past its edge or scrolls it sideways; in
      // whole pixels, so its end-aligned edge isn't on a half pixel
      // (review round 10: x = 963.5).
      className="w-whole min-w-[300px]"
      trigger={
        <button type="button" aria-label="More" className={BAR_ICON_BUTTON}>
          <Ellipsis size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      }
    >
      <MenuRows phoneItems={phoneItems} />
    </ActionMenu>
  );
}

/**
 * The rows every account menu shares (§2.5's 3 to 7): Settings, the theme,
 * Install, a phone's own rows, then About.
 */
function MenuRows({
  phoneItems,
  admin = false,
}: {
  phoneItems: ReactNode;
  admin?: boolean;
}) {
  return (
    <>
      <ActionMenuLinkItem
        href="/settings"
        icon={<Settings aria-hidden="true" className="text-muted" />}
      >
        Settings
      </ActionMenuLinkItem>
      {admin ? (
        <ActionMenuLinkItem
          href="/admin"
          icon={<ShieldCheck aria-hidden="true" className="text-muted" />}
        >
          Admin
        </ActionMenuLinkItem>
      ) : null}
      <ThemeMenuItems />
      <InstallAppMenuItem />
      {phoneItems ? (
        <>
          <ActionMenuSeparator />
          {phoneItems}
        </>
      ) : null}
      <ActionMenuSeparator />
      <AboutItems icons />
    </>
  );
}

/** The initials, and the account's menu. */
function AccountMenu({
  user,
  phoneItems,
  note,
  side,
}: {
  user: MeUser;
  phoneItems: ReactNode;
  note: string | null;
  side: "bottom" | "right";
}) {
  const [open, setOpen] = useState(false);
  return (
    <ActionMenu
      open={open}
      onOpenChange={setOpen}
      title="Account"
      tooltip="Your account, settings and theme"
      align="end"
      side={side}
      className="w-[336px]"
      trigger={
        <button
          type="button"
          data-account-entry=""
          data-private=""
          aria-label={
            note ? `Account: ${user.name}, ${note}` : `Account: ${user.name}`
          }
          // px-1.5 over the bar button's px-2: the placeholder's 36px.
          className={cn(BAR_BUTTON, "relative px-1.5")}
        >
          <Avatar name={user.name} />
          {note ? (
            <span
              aria-hidden="true"
              data-testid="account-note"
              className={cn(
                "absolute top-0.5 right-0.5 size-2 bg-fg ring-2 ring-bg",
                RADIUS.dot,
              )}
            />
          ) : null}
        </button>
      }
    >
      <AccountItems
        user={user}
        phoneItems={phoneItems}
        onSignedOut={() => setOpen(false)}
      />
    </ActionMenu>
  );
}

/** Who's signed in and where their changes are, the shared rows, then Sign out. */
function AccountItems({
  user,
  phoneItems,
  onSignedOut,
}: {
  user: MeUser;
  phoneItems: ReactNode;
  /** Closes the menu: it stays open through a sign-out to say if it failed. */
  onSignedOut: () => void;
}) {
  const signOut = useAccount((s) => s.signOut);
  const [failed, setFailed] = useState<string | null>(null);
  const run = (removeLocal: boolean) => {
    setFailed(null);
    signOut({ removeLocal })
      .then(() => {
        track("signed_out", { removedLocal: removeLocal });
        onSignedOut();
      })
      .catch((error: unknown) => setFailed(signOutFailure(error)));
  };
  return (
    <>
      <ActionMenuText className="py-2">
        <span
          data-private=""
          className="block truncate font-medium text-sm text-fg"
        >
          {user.name}
        </span>
        <span data-private="" className="block truncate text-muted text-xs">
          {user.email}
        </span>
      </ActionMenuText>
      <SaveLine />
      <ActionMenuSeparator />
      <MenuRows phoneItems={phoneItems} admin={user.isAdmin} />
      <ActionMenuSeparator />
      <ActionMenuItem
        keepOpen
        note={SIGN_OUT_NOTE}
        icon={<LogOut aria-hidden="true" className="text-muted" />}
        onSelect={() => run(false)}
      >
        Sign out
      </ActionMenuItem>
      <ActionMenuItem
        keepOpen
        note={`For a shared computer. ${REMOVE_NOTE}`}
        // Taken off this device, not deleted: they stay on the account.
        icon={<MonitorX aria-hidden="true" className="text-muted" />}
        onSelect={() => run(true)}
      >
        Sign out and remove plans from this device
      </ActionMenuItem>
      {failed ? (
        <ActionMenuText>
          <p role="status">{failed}</p>
        </ActionMenuText>
      ) : null}
    </>
  );
}

/** "Sign in": its words, or where they don't fit its icon with the words unseen. */
function SignInFace() {
  return (
    <>
      <LogIn
        strokeWidth={1.75}
        aria-hidden="true"
        className="hidden max-[430px]:block"
      />
      <span className="max-[430px]:sr-only">Sign in</span>
    </>
  );
}
