import { cn } from "cn";
import { Bell } from "lucide-react";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { create } from "zustand";
import { CountBadge } from "~/components/workbench/rail-face";
import { bellCount, bellLabel } from "~/core/notifications/bell";
import { useAccount } from "~/features/auth/account-store";
import { useIsMobile } from "~/hooks/use-media-query";
import { track } from "~/lib/analytics";
import { ActionMenuItem } from "~/ui/action-menu";
import { BAR_ICON_BUTTON } from "~/ui/button";
import { quietTooltips, WithTooltip } from "~/ui/tooltip";
import { useUnread, useUnreadPolling } from "./queries";

// The bell in the family bar (docs/V2.md §6.7), signed in only: the unread
// count, and Notifications behind it, a popover on desktop and a sheet on
// phones. Only the bell and its count are eager; the list, its words and
// the client load on first hover, focus or open (./inbox.tsx). Where a
// phone's bar is crowded (the scheduler, Chat's term), the bell moves into
// the account menu, the way Send feedback does, and the avatar wears a dot.

const loadInbox = () => import("./inbox");

const InboxSurface = lazy(() =>
  loadInbox().then((m) => ({ default: m.InboxSurface })),
);

function prefetch() {
  void loadInbox();
}

// Each page brings its own bar (the site's pages, Chat, Plan, the
// scheduler), so a page change swaps this bell for the next page's. The
// router shows the new address first and the new page a moment later, and
// the old bar still works in between. So the list's state isn't the bell's
// own: a list opened in between stays open when the page arrives. And focus
// on the bell, which would fall to the page with the old bar, goes to the
// new bell.

/** Whether Notifications is open: one list, whichever bar is showing it. */
const useOpen = create<{ open: boolean }>(() => ({ open: false }));

function setOpen(open: boolean): void {
  if (useOpen.getState().open === open) return;
  useOpen.setState({ open });
  if (open) track("notifications_opened", {});
}

/** The bell on the page, and whether the one before it left with focus. */
let shownBell: HTMLButtonElement | null = null;
let focusCarried = false;

/** A bell's ref: tracks the one on the page, and passes focus along. */
function bellMounted(bell: HTMLButtonElement): () => void {
  shownBell = bell;
  if (focusCarried && document.activeElement === document.body) {
    // No tooltip over the page that just arrived.
    quietTooltips();
    bell.focus({ preventScroll: true });
  }
  focusCarried = false;
  return () => {
    // Refs detach before the old bar leaves the document: it still has focus.
    if (document.activeElement === bell) {
      focusCarried = true;
      // Only the bell that replaces it, in the same commit, takes it.
      queueMicrotask(() => {
        focusCarried = false;
      });
    }
    if (shownBell === bell) shownBell = null;
  };
}

/**
 * Where the list hands focus as it closes: the bell on the page now, a new
 * one if the page changed as it closed. Not when the list is only moving to
 * the next page's bar, still open.
 */
function returnFocus(): void {
  if (!useOpen.getState().open) shownBell?.focus();
}

/** Opens Notifications, from the bell or the account menu. */
export function openNotifications(): void {
  prefetch();
  setOpen(true);
}

/** Test hook: closed, with no bell on the page. */
export function forgetBell(): void {
  useOpen.setState({ open: false });
  shownBell = null;
  focusCarried = false;
}

/** Whether the bell belongs on this page: signed in, and /api/me has answered. */
export function useBellShown(): boolean {
  return useAccount((s) => s.status === "signed-in" && s.user !== null);
}

/**
 * The bell, and the list it opens. Mounted wherever the bar is; with
 * `showButton` false (a crowded phone bar) the account menu opens it
 * instead (`openNotifications`). Keeps the count fresh either way.
 */
export function NotificationsBell({
  showButton = true,
  side = "bottom",
  className,
}: {
  showButton?: boolean;
  /** The button's own: a page with the tab bar hides it on phones by CSS. */
  className?: string;
  /** Where its tooltip and list open: under it, or beside it (the sidebar's foot). */
  side?: "bottom" | "right";
}) {
  const shown = useBellShown();
  useUnreadPolling(shown);
  const unread = useUnread() ?? 0;
  const mobile = useIsMobile();
  const button = useRef<HTMLButtonElement | null>(null);
  const bellRef = useCallback((bell: HTMLButtonElement) => {
    button.current = bell;
    const unmounted = bellMounted(bell);
    return () => {
      unmounted();
      button.current = null;
    };
  }, []);
  const open = useOpen((s) => s.open);
  // Mounted from the first open on, so it can animate away.
  const [used, setUsed] = useState(open);
  if (open && !used) setUsed(true);

  if (!shown) return null;
  return (
    <>
      {showButton ? (
        <WithTooltip label="Notifications" side={side}>
          <button
            ref={bellRef}
            type="button"
            aria-label={bellLabel(unread)}
            aria-haspopup="dialog"
            aria-expanded={open}
            data-testid="notifications-bell"
            onPointerEnter={prefetch}
            onFocus={prefetch}
            onClick={() => setOpen(!open)}
            className={cn(BAR_ICON_BUTTON, "relative", className)}
          >
            <Bell size={16} aria-hidden="true" />
            {unread > 0 ? <BellCount unread={unread} /> : null}
          </button>
        </WithTooltip>
      ) : null}
      {used ? (
        <Suspense fallback={null}>
          <InboxSurface
            open={open}
            onOpenChange={setOpen}
            anchor={button}
            side={side}
            returnFocus={returnFocus}
            mobile={mobile || !showButton}
          />
        </Suspense>
      ) : null}
    </>
  );
}

/**
 * The count on the bell: the kit's count badge, a pill in the accent (the
 * rail's Problems count is the same badge in a problem tone), inside the
 * button's top-right corner, clear of the bell's middle. "9+" past nine.
 * Review round 16: a square 16px ink box poked 1px over the button and hid
 * half the bell.
 */
function BellCount({ unread }: { unread: number }) {
  return (
    <span data-testid="notifications-count" className="contents">
      <CountBadge
        count={bellCount(unread)}
        tone="accent"
        className="top-0 right-0 min-w-3.5 leading-[14px]"
      />
    </span>
  );
}

/** The account menu's way in, where a phone's bar has no room for the bell. */
export function NotificationsMenuItem() {
  const unread = useUnread() ?? 0;
  // The inbox's code starts loading with the menu that holds its way in.
  useEffect(prefetch, []);
  return (
    <ActionMenuItem
      icon={<Bell aria-hidden="true" className="text-muted" />}
      hint={unread > 0 ? `${unread} unread` : undefined}
      onSelect={() => openNotifications()}
    >
      Notifications
    </ActionMenuItem>
  );
}

/** Words for the avatar when the bell is in its menu: "3 unread notifications". */
export function useUnreadNote(): string | null {
  const unread = useUnread() ?? 0;
  if (unread === 0) return null;
  return unread === 1
    ? "1 unread notification"
    : `${unread} unread notifications`;
}
