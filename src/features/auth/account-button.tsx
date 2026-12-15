import { cn } from "cn";
import {
  Ellipsis,
  LogIn,
  LogOut,
  Settings,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { AboutItems } from "~/components/product-menu";
import { ThemeMenuItems } from "~/components/theme-toggle";
import { signInPitch } from "~/core/auth";
import type { MeUser } from "~/core/schema";
import { InstallAppMenuItem } from "~/features/pwa/install-entry";
import { SaveLine } from "~/features/sync/save-dot";
import { track } from "~/lib/analytics";
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuLinkItem,
  ActionMenuSeparator,
  ActionMenuText,
  usePhoneMenus,
} from "~/ui/action-menu";
import { BAR_BUTTON, BAR_ICON_BUTTON, buttonVariants } from "~/ui/button";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import { REMOVE_TOOLTIP, signOutFailure, useAccount } from "./account-store";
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
  // As wide as its words, on whole pixels, so the bar's end is too (L6).
  "w-whole max-md:min-h-7",
  // Its words wherever they fit, its icon alone, a square, only where they
  // truly don't (the owner, review round 15): under 430px, a phone's bar,
  // and below 1024px at a bar's level 6, where the plans control needs the
  // room (~/features/schedule/bar-room). From 1024px, where the plan tabs
  // are, the signed-out bar's one way in keeps its word: a schedule goes
  // into "N more" first (review round 18: "Sign in" a bare icon at 1024).
  // The tooltip and screen readers keep the words. 28px, the bar's one
  // control size (docs/RULES.md, L6) and the least a touch screen's bar
  // gives a link (styles.css): its first paint's placeholder, a span the
  // touch rule skips, is the same width as the link it becomes.
  "max-[430px]:w-7 max-[430px]:px-0",
  "max-lg:[:root[data-bar-crowd~='6']_&]:w-7 max-lg:[:root[data-bar-crowd~='6']_&]:px-0",
);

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
 * away, leaving a hole in the bar).
 */
function SignInLink({
  here,
  className,
}: {
  here: boolean;
  className?: string;
}) {
  if (here)
    return (
      // Its tooltip is the pitch it has on every page: never its own
      // words again (CLAUDE.md), and its name where it's its icon alone.
      <WithTooltip label={signInPitch(pagePathname())}>
        <a
          href="/signin"
          aria-current="page"
          className={cn(SIGN_IN_CLASS, className)}
        >
          <SignInFace />
        </a>
      </WithTooltip>
    );
  return (
    <WithTooltip label={signInPitch(pagePathname())}>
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
  const phone = usePhoneMenus();
  return (
    <>
      <ActionMenuLinkItem
        href="/settings"
        tooltip="Your account, notifications and your data"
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
      {/* The early-access note is a phone's: a desktop's bar shows the chip. */}
      <AboutItems icons earlyAccess={phone} />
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

/**
 * The page's pathname, for the pitch. The bar re-renders as the route
 * changes; on the server there's no page yet, and the pitch only shows once
 * its tooltip opens.
 */
function pagePathname(): string {
  return typeof window === "undefined" ? "/" : window.location.pathname;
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
        tooltip="Your schedules and plans stay on this device"
        icon={<LogOut aria-hidden="true" className="text-muted" />}
        onSelect={() => run(false)}
      >
        Sign out
      </ActionMenuItem>
      <ActionMenuItem
        keepOpen
        tooltip={REMOVE_TOOLTIP}
        icon={<Trash2 aria-hidden="true" className="text-muted" />}
        onSelect={() => run(true)}
      >
        Sign out and remove plans from this device
      </ActionMenuItem>
      {failed ? (
        <ActionMenuText className="max-w-[240px]">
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
        aria-hidden="true"
        className="hidden max-[430px]:block max-lg:[:root[data-bar-crowd~='6']_&]:block"
      />
      <span className="max-[430px]:sr-only max-lg:[:root[data-bar-crowd~='6']_&]:sr-only">
        Sign in
      </span>
    </>
  );
}
