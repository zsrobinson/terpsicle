import { cn } from "cn";
import { MessageSquareText } from "lucide-react";
import { useEffect } from "react";
import type { FeedbackProduct } from "~/core/schema/feedback";
import { AccountButton } from "~/features/auth/account-button";
import { useAccount } from "~/features/auth/account-store";
import { CoffeeButton, CoffeeMenuItem } from "~/features/coffee/coffee-button";
import {
  FeedbackButton,
  openFeedbackSheet,
  warmFeedbackSheet,
} from "~/features/feedback/feedback-button";
import {
  NotificationsBell,
  NotificationsMenuItem,
  useBellShown,
  useUnreadNote,
} from "~/features/notifications/bell";
import { ActionMenuItem } from "~/ui/action-menu";

// The account cluster (docs/PRODUCT-MODEL.md §2.2 and §2.5; the owner,
// 2026-09-30): the end of the bar, identical on every page at a given width
// and sign-in state (the gate's `frame-same`), so no page reorders it.
// Feedback, the bell (signed in), Support, then the account control, last.
// Whatever a page adds (its save dot, status, tools, Share) sits to the
// left of it (docs/COHESION.md §4). On phones, and on the scheduler's
// measured phone layout, it's the account control alone: Feedback, Support
// and the bell are rows of its menu, and the initials wear the dot for
// what's unread.

export function AccountCluster({
  feedback,
  pathname,
  compact,
  crowded,
  tabbed,
  side = "bottom",
  className,
}: {
  /**
   * Where feedback is filed; null on a page that's no product's (`/privacy`),
   * which files it as the site's, so the cluster is the same there too.
   */
  feedback: FeedbackProduct | null;
  /** Where an admin's pinned notes are looked up. */
  pathname: string;
  /** The scheduler's phone layout, which measures instead of using CSS. */
  compact: boolean;
  /** A phone's bar, or `compact`: the cluster folds into the account menu. */
  crowded: boolean;
  /** The page has the phone's tab bar, which took the product menu's place. */
  tabbed: boolean;
  /** Where its tooltips, the list and the account menu open. */
  side?: "bottom" | "right";
  className?: string;
}) {
  // Until /api/me answers, the bell holds its place (below).
  const accountLoading = useAccount((s) => s.status === "loading");
  const bellShown = useBellShown();
  // On a page with the tab bar, the bell is drawn at every width and CSS
  // hides it on phones, so the server's bar is a phone's and a desktop's
  // alike and nothing moves as it hydrates; the menu's row and the
  // initials' dot take its place there once the page knows it's a phone.
  // Feedback and Support are hidden on phones the same way.
  const bellByCss = tabbed && !compact;
  const bellButton = bellByCss || !crowded;
  const unreadNote = useUnreadNote();
  const product = feedback ?? "site";
  return (
    <div
      data-slot="account-cluster"
      className={cn("flex shrink-0 items-center gap-1 max-md:gap-2", className)}
    >
      <FeedbackButton
        product={product}
        pathname={pathname}
        compact={compact}
        showButton={!compact}
        side={side}
        className="max-md:hidden"
      />
      <NotificationsBell
        showButton={bellButton}
        side={side}
        className={bellByCss ? "max-md:hidden" : undefined}
      />
      {bellButton && accountLoading ? (
        // The bell's place while the account answers, where this browser
        // was last signed in (the head script's mark, ~/lib/boot-hints):
        // nothing beside it moves when it arrives.
        <span
          aria-hidden="true"
          data-testid="bell-placeholder"
          className={cn(
            "hidden size-7 shrink-0 [:root[data-boot-account=in]_&]:block",
            bellByCss && "max-md:hidden!",
          )}
        />
      ) : null}
      {compact ? null : <CoffeeButton side={side} />}
      <AccountButton
        signInPage={isSignInPath(pathname)}
        side={side}
        phoneItems={crowded ? <PhoneItems bell={bellShown} /> : null}
        note={crowded ? unreadNote : null}
      />
    </div>
  );
}

/** Sign-in's own pages: `/signin`, and test mode's `/auth/test`. */
function isSignInPath(pathname: string): boolean {
  return pathname === "/signin" || pathname.startsWith("/auth/");
}

/**
 * What a phone's bar moves into the account menu (§2.5's row 6): Send
 * feedback, Support and, signed in, Notifications.
 */
function PhoneItems({ bell }: { bell: boolean }) {
  // Rendered as the menu opens: the sheet is ready by the time it's picked.
  useEffect(() => warmFeedbackSheet(), []);
  return (
    <>
      <ActionMenuItem
        icon={<MessageSquareText aria-hidden="true" className="text-muted" />}
        onSelect={() => openFeedbackSheet()}
      >
        Send feedback
      </ActionMenuItem>
      <CoffeeMenuItem />
      {bell ? <NotificationsMenuItem /> : null}
    </>
  );
}
