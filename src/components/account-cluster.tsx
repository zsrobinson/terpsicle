import { cn } from "cn";
import { MessageSquareText, Settings } from "lucide-react";
import type { FeedbackProduct } from "~/core/schema/feedback";
import { AccountButton } from "~/features/auth/account-button";
import { useAccount } from "~/features/auth/account-store";
import { CoffeeButton, CoffeeMenuItem } from "~/features/coffee/coffee-button";
import {
  FeedbackButton,
  openFeedbackSheet,
} from "~/features/feedback/feedback-button";
import {
  NotificationsBell,
  NotificationsMenuItem,
  useBellShown,
  useUnreadNote,
} from "~/features/notifications/bell";
import { InstallAppMenuItem } from "~/features/pwa/install-entry";
import {
  ActionMenuItem,
  ActionMenuLinkItem,
  ActionMenuSeparator,
  usePhoneMenus,
} from "~/ui/action-menu";
import { AboutItems } from "./product-menu";
import { ThemeToggle } from "./theme-toggle";

// The account cluster (the owner, 2026-09-30): the end of the family bar,
// the same on every page, so no page reorders it or drops a label. Feedback
// (its icon and "Feedback" from 1100px), the bell (signed in), Support (the
// coffee button) and the account. Whatever a page adds (its status, its
// tools, Share) sits to the left of it (docs/COHESION.md §4). On phones,
// and on the scheduler's measured phone layout, the bell, Feedback and
// Support are items in the account menu, and the avatar wears the dot for
// what's unread.

export function AccountCluster({
  feedback,
  pathname,
  compact,
  crowded,
  tabbed,
  accountOnly = false,
  side = "bottom",
  className,
}: {
  /** Where feedback is filed; null where there's no Feedback (`/privacy`). */
  feedback: FeedbackProduct | null;
  /** Where an admin's pinned notes are looked up. */
  pathname: string;
  /** The scheduler's phone layout, which measures instead of using CSS. */
  compact: boolean;
  /** A phone's bar, or `compact`: the cluster folds into the account menu. */
  crowded: boolean;
  /** The page has the phone's tab bar, which took the product menu's place. */
  tabbed: boolean;
  /**
   * The account button alone, with Feedback, Notifications and Support as
   * its menu's items: a page with the desktop sidebar, whose foot holds
   * them and hosts their sheets (one host, so one sheet opens), so the
   * bar is the same on the server as on a phone and nothing in it moves.
   */
  accountOnly?: boolean;
  /**
   * Where its tooltips, the list, Support's card and the account menu open:
   * under the bar, or beside the desktop sidebar's foot, where opening up
   * would cover the controls above.
   */
  side?: "bottom" | "right";
  /** The desktop sidebar's foot lays it out its own way. */
  className?: string;
}) {
  const phoneMenus = usePhoneMenus();
  // Until /api/me answers, a phone's Feedback doesn't show, so nothing
  // flashes before it moves into the menu.
  const accountLoading = useAccount((s) => s.status === "loading");
  const bellShown = useBellShown();
  const bellButton = !accountOnly && !crowded;
  const unreadNote = useUnreadNote();
  const folded = crowded || accountOnly;
  const inMenu = folded && feedback !== null;
  return (
    <div
      data-slot="account-cluster"
      className={cn("flex shrink-0 items-center gap-1", className)}
    >
      {feedback && !accountOnly ? (
        <FeedbackButton
          product={feedback}
          pathname={pathname}
          compact={compact}
          showButton={!inMenu && !(crowded && accountLoading)}
          side={side}
        />
      ) : null}
      {accountOnly ? null : (
        <NotificationsBell showButton={!crowded} side={side} />
      )}
      {bellButton && accountLoading ? (
        // The bell's place while the account answers, where this browser
        // was last signed in (the head script's mark, ~/lib/boot-hints):
        // nothing beside it moves when it arrives.
        <span
          aria-hidden="true"
          data-testid="bell-placeholder"
          className="hidden size-8 shrink-0 [:root[data-boot-account=in]_&]:block"
        />
      ) : null}
      {feedback && !inMenu ? <CoffeeButton side={side} /> : null}
      <AccountButton
        compact={compact}
        // Where signing in is off there's no account menu: its stand-in
        // holds what the account menu would, so a phone still reaches
        // Settings, Feedback, Support and About (docs/design/phone-parity.md).
        fallback={
          <ThemeToggle side="bottom" more>
            <MoreItems feedback={inMenu} />
          </ThemeToggle>
        }
        signInPage={isSignInPath(pathname)}
        side={side}
        items={
          <MenuItems
            feedback={inMenu}
            bell={folded && bellShown}
            about={tabbed && phoneMenus}
          />
        }
        note={folded ? unreadNote : null}
      />
    </div>
  );
}

/** Sign-in's own pages: `/signin`, and test mode's `/auth/test`. */
function isSignInPath(pathname: string): boolean {
  return pathname === "/signin" || pathname.startsWith("/auth/");
}

/**
 * The "More" menu's items, where sign-in is off: Install and Settings, then
 * (on a phone, where the bar has no room for their buttons) Send feedback
 * and Support, then About, Privacy, Terms and the early-access note.
 */
function MoreItems({ feedback }: { feedback: boolean }) {
  return (
    <>
      <InstallAppMenuItem />
      <ActionMenuSeparator />
      <ActionMenuLinkItem
        href="/settings"
        tooltip="Download your data, or add a data file"
        icon={<Settings aria-hidden="true" className="text-muted" />}
      >
        Settings
      </ActionMenuLinkItem>
      {feedback ? (
        <>
          <ActionMenuItem
            icon={
              <MessageSquareText aria-hidden="true" className="text-muted" />
            }
            onSelect={() => openFeedbackSheet()}
          >
            Send feedback
          </ActionMenuItem>
          <CoffeeMenuItem />
        </>
      ) : null}
      <ActionMenuSeparator />
      <AboutItems icons />
    </>
  );
}

/** What a phone's bar moves into the account menu. */
function MenuItems({
  feedback,
  bell,
  about,
}: {
  /** Feedback and Support. */
  feedback: boolean;
  bell: boolean;
  /** The product menu's foot, where the tab bar took its place. */
  about: boolean;
}) {
  if (!feedback && !bell && !about) return null;
  return (
    <>
      {feedback || bell ? <ActionMenuSeparator /> : null}
      {feedback ? (
        <ActionMenuItem
          icon={<MessageSquareText aria-hidden="true" className="text-muted" />}
          onSelect={() => openFeedbackSheet()}
        >
          Send feedback
        </ActionMenuItem>
      ) : null}
      {bell ? <NotificationsMenuItem /> : null}
      {feedback ? <CoffeeMenuItem /> : null}
      {about ? (
        <>
          <ActionMenuSeparator />
          <AboutItems icons />
        </>
      ) : null}
    </>
  );
}
