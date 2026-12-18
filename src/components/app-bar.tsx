import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import type { ReactNode } from "react";
import { HOME_PATH, tabBarAt } from "~/core/routing";
import type { FeedbackProduct } from "~/core/schema/feedback";
import { useIsMobile } from "~/hooks/use-media-query";
import { useScrolled } from "~/hooks/use-scrolled";
import { PRODUCTS, type ProductId } from "~/lib/products";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { usePageTitleGone } from "~/ui/page-title";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import { AccountCluster } from "./account-cluster";
import { Mark } from "./brand/mark";
import { Wordmark } from "./brand/wordmark";
import { ProductMenu } from "./product-menu";
import { ProductTabs } from "./product-tabs";

// The one bar on every page (docs/RULES.md §2): the wordmark (Home), the
// five products, a divider, the product's context, then at the far right
// its status, its save dot and Share, and the account cluster. 4px inside a
// group, 12px between groups, every control 28px tall.
//
// It has one form per width, all in CSS, so the first paint is the last:
// words from 1280px ("Feedback", "5 problems"; the term's whole name waits
// until 1360px, so two schedules keep their tabs), icons and short names
// below it, and the umbrella without its wordmark below 1024px.
// Only the scheduler's tabs are fitted by script (~/features/schedule/
// bar-room). On a phone the tab bar moves between products, so the bar is
// the product's context and the account; a page with no tab bar (sign-in,
// `/privacy`) has the product menu instead.

export function AppBar({
  current,
  context,
  wideContext,
  bootContext,
  save,
  status,
  share,
  feedback,
  pathname,
  compact = false,
  heading = false,
  stays = false,
  phoneTitle,
}: {
  /** The product you're in; null on Settings and the site's own pages. */
  current: ProductId | null;
  /** After the divider: the term and plan, the course, the room. */
  context?: ReactNode;
  /**
   * Context from `md` only (Reviews' search box): drawn at every width and
   * hidden below `md` by CSS, with the phone's title in its place, so the
   * bar is one shape from the first frame. Deciding it in script (a media
   * query) drew the wide shape first, then changed it (review round 7).
   */
  wideContext?: ReactNode;
  /**
   * The context a browser signed in last time will get (Todo's week, Chat's
   * term), for a bar drawn before the page's code or the account answers
   * (a route's loading bar): shown by CSS where `<html>` says so
   * (~/lib/boot-hints), the page's title in its place otherwise, so the
   * bar is its final shape from the first frame (review round 7).
   */
  bootContext?: ReactNode;
  /**
   * A workbench's save dot (~/features/sync/save-dot), given where it sits:
   * after the status, just before Share, from `md`; on a phone (`phone`),
   * beside the account.
   */
  save?: (phone: boolean) => ReactNode;
  /**
   * Before Share: the page's status (the problem count; Todo's ELMS sync),
   * in a slot of its final size.
   */
  status?: ReactNode;
  /** A workbench's Share, an icon before the account cluster (`ShareButton`). */
  share?: ReactNode;
  /** Where feedback is filed; null where there's no Feedback (`/privacy`). */
  feedback: FeedbackProduct | null;
  /** Where an admin's pinned notes are looked up. */
  pathname: string;
  /** The scheduler's phone layout, which measures instead of using CSS. */
  compact?: boolean;
  /** The bar holds the page's h1 (the scheduler has no page title). */
  heading?: boolean;
  /**
   * Reviews' pages of words, whose bar stays as you scroll: on a phone the
   * page's name joins it once the page's own title is out of sight.
   */
  stays?: boolean;
  /**
   * What a phone's bar leads with where it has no context: the thing you're
   * in (a Reviews course's code), as a Label. Without it, the product's name.
   */
  phoneTitle?: ReactNode;
}) {
  // Below `md` the phone's tab bar moves between products, where the page
  // has one: the product menu gives way to the product's context.
  const tabbed = tabBarAt(pathname) !== null;
  const titled = tabbed && !context;
  const scrolled = useScrolled(titled);
  const mobile = useIsMobile();
  const crowded = compact || mobile;
  const product = PRODUCTS.find((p) => p.id === current) ?? null;
  // The page's one h1, where the bar holds it: the product's name, unseen
  // because the tab bar or the named tab already shows where you are. The
  // wordmark and the product menu stay plain, or a page would have two h1s
  // ("Terpsicle" and "Schedule") at once (docs/QUALITY-GATE.md).
  const named = heading ? (
    <h1 className="sr-only">{product?.label ?? "Terpsicle"}</h1>
  ) : null;
  return (
    <header
      data-slot="app-bar"
      // The shell's view transitions name the bar by this (transitions.css).
      data-family-bar=""
      // Which product's bar this is ("site" off the products), for tests.
      data-bar={current ?? "site"}
      className={cn(
        // 48px under whatever the status bar or the notch covers, and a
        // phone's rule at its foot. Clipped across: the touch targets around
        // its controls reach past the screen's edge.
        "flex h-[calc(--spacing(12)+var(--safe-top))] shrink-0 items-center gap-2 overflow-x-clip border-hairline border-b px-3 pt-[calc(var(--safe-top)+1px)] md:gap-3 md:border-b-0 md:pt-(--safe-top)",
        // The bar's rule appears with the small title, as iOS's bars do.
        titled && !scrolled && "max-md:border-b-transparent",
        compact && "pl-2",
      )}
    >
      <div
        data-bar-start=""
        className={cn(
          "flex min-w-0 flex-1 items-center",
          compact ? "gap-1" : "gap-2 md:gap-3",
        )}
      >
        {compact ? null : (
          <div
            // What the gate's `frame-same` holds still across pages.
            data-frame-region="start"
            className="flex shrink-0 items-center gap-3 max-md:hidden"
          >
            <WithTooltip label="Home">
              <Link
                to="/home"
                // Off the products no tab is current: on Home, this is.
                aria-current={pathname === HOME_PATH ? "page" : undefined}
                className={cn(
                  "flex h-7 w-whole items-center gap-2 px-1.5 transition-colors hover:bg-hover",
                  RADIUS.control,
                )}
              >
                <Mark id="umbrella" size={20} label="Terpsicle" />
                <span className="flex max-lg:hidden">
                  <Wordmark />
                </span>
              </Link>
            </WithTooltip>
            <ProductTabs current={current} />
          </div>
        )}
        {tabbed ? null : (
          <div data-bar-menu="" className="flex shrink-0 md:hidden">
            <ProductMenu current={current} home={pathname === HOME_PATH} />
          </div>
        )}
        {named}
        <div
          data-bar-context=""
          className={cn(
            "flex min-w-0 flex-1 items-center",
            compact ? "gap-1" : "gap-2 md:gap-3",
            CONTEXT_COVERED,
          )}
        >
          {compact ? null : (
            <>
              {context || wideContext ? <Divider /> : null}
              {bootContext && !context ? <Divider boot /> : null}
            </>
          )}
          {context ? (
            <div
              className={cn(
                "flex min-h-7 min-w-0 flex-1 items-center gap-2 md:gap-3",
                GLIDE_GROUP,
                // Leading the bar, it lines up with the page's text below.
                tabbed && "max-md:pl-1",
              )}
            >
              <GlideFill deep />
              {context}
            </div>
          ) : null}
          {bootContext && !context ? (
            <div className="hidden min-h-7 min-w-0 flex-1 items-center gap-2 [:root[data-boot-account=in]_&]:flex">
              {bootContext}
            </div>
          ) : null}
          {wideContext ? (
            <div className="hidden min-h-7 min-w-0 flex-1 items-center gap-2 md:flex">
              {wideContext}
            </div>
          ) : null}
          {titled ? (
            <div
              className={cn(
                "flex min-w-0 flex-1 items-center md:hidden",
                // Where a signed-in browser's context stands in its place.
                bootContext && "[:root[data-boot-account=in]_&]:hidden",
              )}
            >
              <PhoneTitle current={current} stays={stays} title={phoneTitle} />
            </div>
          ) : null}
        </div>
      </div>
      <div
        data-bar-end=""
        className={cn(
          "flex shrink-0 items-center md:gap-3",
          compact ? "gap-1" : "gap-2",
          GLIDE_GROUP,
          // Shown once its last part has arrived: the page streams, and a
          // frame painted mid-stream drew the end short, then grew it left.
          "[&:not(:has(>[data-bar-end-done]))]:invisible",
        )}
      >
        <GlideFill deep />
        {status}
        {(save && !crowded) || share ? (
          <div
            data-share-group=""
            className="flex shrink-0 items-center gap-1 max-md:contents"
          >
            {save && !crowded ? save(false) : null}
            {share}
          </div>
        ) : null}
        {save && crowded ? save(true) : null}
        <AccountCluster
          feedback={feedback}
          pathname={pathname}
          compact={compact}
          crowded={crowded}
          tabbed={tabbed}
        />
        {/* The end marker the bar's end waits for (above). */}
        <span data-bar-end-done="" aria-hidden="true" className="hidden" />
      </div>
    </header>
  );
}

/**
 * What's after the products, from the divider on. It never moves: an open
 * product's name lies over its start, and what's under the tabs is masked
 * out (the divider with it), fading in over the 24px past them, so words
 * are never drawn over words. `--names-open` is the width the open names
 * add, in px (./product-tabs), and the bar's gap is what they cross first.
 */
const CONTEXT_COVERED =
  "data-covered:[mask-image:linear-gradient(to_right,transparent_calc(var(--names-open)*1px-var(--spacing)*3),#000_calc(var(--names-open)*1px-var(--spacing)*3+min(24px,var(--names-open)*2px)))]";

/** The bar's one rule: between the products and the context. */
function Divider({ boot = false }: { boot?: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-bar-divider=""
      className={cn(
        "hidden h-5 w-px shrink-0 bg-hairline",
        boot ? "md:[:root[data-boot-account=in]_&]:block" : "md:block",
      )}
    />
  );
}

/**
 * A phone's bar with no context of its own leads with where you are, at rest
 * and scrolled, so its left side is never empty: the product's mark and name
 * (the thing you're in where the page names one: a Reviews course's code, as
 * a Label), and the wordmark off the products. The page's own title says it
 * to a screen reader.
 *
 * Where the page has its title on it (`stays`), the mark leads alone and the
 * name joins it once the title has scrolled under the bar, so the two are
 * never said at once (docs/RULES.md §2).
 */
function PhoneTitle({
  current,
  stays,
  title,
}: {
  current: ProductId | null;
  stays: boolean;
  title?: ReactNode;
}) {
  const titleGone = usePageTitleGone();
  const product = PRODUCTS.find((p) => p.id === current);
  return (
    <span
      aria-hidden="true"
      data-phone-title=""
      className="flex min-w-0 items-center gap-1.5 pl-1 text-sm md:hidden"
    >
      {product ? <Mark id={product.id} size={20} /> : null}
      {!product && title === undefined ? (
        <Wordmark />
      ) : stays && !titleGone ? null : (
        <span
          className={cn(
            "truncate",
            title === undefined ? "emph-heading" : "emph-label",
            stays && "fade-in animate-in duration-(--dur-quick)",
          )}
        >
          {title ?? product?.label}
        </span>
      )}
    </span>
  );
}
