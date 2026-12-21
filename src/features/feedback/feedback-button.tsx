import { cn } from "cn";
import { MessageSquareText } from "lucide-react";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { create } from "zustand";
import type { FeedbackProduct } from "~/core/schema/feedback";
import { useAccount } from "~/features/auth/account-store";
import { useIsMobile } from "~/hooks/use-media-query";
import { BAR_BUTTON, BAR_ICON_BUTTON } from "~/ui/button";
import { WithTooltip } from "~/ui/tooltip";

// "Send feedback" (docs/FEEDBACK.md): the one eager piece of feedback, a
// plain button. The sheet (its popover or drawer), the screenshot code and
// the admin's pins load on first hover or focus (scripts/check-bundle.ts
// keeps them out of every first load).

const loadSheet = () => import("./sheet");
const loadAdmin = () => import("./admin-layer");

const FeedbackSurface = lazy(() =>
  loadSheet().then((m) => ({ default: m.FeedbackSurface })),
);
const AdminLayer = lazy(() =>
  loadAdmin().then((m) => ({ default: m.AdminLayer })),
);

/**
 * Opens from elsewhere (the account menu's "Send feedback" on a phone), and
 * `warm` once the sheet's code is here.
 */
const requests = create<{ count: number; warm: boolean }>(() => ({
  count: 0,
  warm: false,
}));

/**
 * Loads the sheet's code on a hover, a focus or a menu opening, and mounts
 * it closed once it's in. A lazy component suspends on its first render
 * even when its code is loaded, and React holds back what a Suspense
 * boundary reveals for up to 300ms: mounted at the click, the sheet painted
 * a third of a second late. Mounted before it, opening is a state change.
 */
export function warmFeedbackSheet(): void {
  loadSheet().then(
    () => requests.setState({ warm: true }),
    // Offline: the click tries again, and the boundary shows nothing.
    () => {},
  );
}

/** Opens the sheet of the page's "Send feedback", button or not. */
export function openFeedbackSheet(): void {
  warmFeedbackSheet();
  requests.setState((s) => ({ count: s.count + 1 }));
}

/**
 * The button, in the scheduler's top bar and every product's header (not
 * on `/` or `/privacy`: `feedbackProduct` says where). An icon and
 * "Feedback" from 1100px, where the bar has room for it (the account
 * cluster, ~/components/account-cluster), the icon alone narrower. No router here, so the
 * lazy parts share nothing with it (keeps the router in one chunk).
 */
export function FeedbackButton({
  product,
  pathname,
  compact = false,
  showButton = true,
  side = "bottom",
  className,
}: {
  product: FeedbackProduct;
  /** The button's own (the account cluster hides it on phones by CSS). */
  className?: string;
  /** Where its tooltip opens: under it, or beside it (the sidebar's foot). */
  side?: "bottom" | "right";
  /** Where the admin's pins are looked up. */
  pathname: string;
  compact?: boolean;
  /** False where a menu opens it instead (`openFeedbackSheet`). */
  showButton?: boolean;
}) {
  const admin = useAccount((s) => s.user?.isAdmin === true);
  const mobile = useIsMobile();
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // Mounted from the first open on, so it can animate away (and before it,
  // closed, once its code is here: `warmFeedbackSheet`).
  const [used, setUsed] = useState(false);
  const onOpenChange = useCallback((next: boolean) => {
    setOpen(next);
    if (next) setUsed(true);
  }, []);
  const requested = requests((s) => s.count);
  const warm = requests((s) => s.warm);
  // Only requests made while this button is on the page.
  const handled = useRef(requested);
  useEffect(() => {
    if (requested > handled.current) onOpenChange(true);
    handled.current = requested;
  }, [requested, onOpenChange]);
  const iconOnly = compact || mobile;

  return (
    <>
      {showButton ? (
        <WithTooltip label="Send feedback" side={side} wordless>
          <button
            ref={button}
            type="button"
            aria-label={iconOnly ? "Send feedback" : undefined}
            aria-haspopup="dialog"
            aria-expanded={open}
            data-testid="feedback-button"
            onPointerEnter={warmFeedbackSheet}
            onFocus={warmFeedbackSheet}
            onClick={() => onOpenChange(!open)}
            className={cn(
              iconOnly ? BAR_ICON_BUTTON : BAR_BUTTON,
              // Its word from 1280px, as every word in the bar.
              !iconOnly && "max-xl:size-7 max-xl:px-0",
              className,
            )}
          >
            <MessageSquareText size={16} aria-hidden="true" />
            {iconOnly ? null : (
              // Its name stays "Feedback" at every width.
              <span data-feedback-word="" className="max-xl:sr-only">
                Feedback
              </span>
            )}
          </button>
        </WithTooltip>
      ) : null}
      {used || warm ? (
        <Suspense fallback={null}>
          <FeedbackSurface
            open={open}
            onOpenChange={onOpenChange}
            anchor={button}
            mobile={mobile}
            product={product}
          />
        </Suspense>
      ) : null}
      {admin ? (
        <Suspense fallback={null}>
          <AdminLayer pathname={pathname} product={product} />
        </Suspense>
      ) : null}
    </>
  );
}
