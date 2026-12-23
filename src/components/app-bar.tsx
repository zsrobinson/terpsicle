import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ChevronRight } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { HOME_PATH, tabBarAt } from "~/core/routing";
import type { FeedbackProduct } from "~/core/schema/feedback";
import { SETTINGS_PATH, settingsSectionAt } from "~/features/settings/sections";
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
import { BarContext, type PageBarState } from "./page-bar";
import { ProductMenu } from "./product-menu";
import { ProductTabs } from "./product-tabs";

// The one bar on every page (docs/RULES.md §2): the wordmark (Home), the
// five products, a divider, the product's context, then at the far right
// its status, its save dot and Share, and the account cluster. 4px inside a
// group, 12px between groups, every control 28px tall.
//
// It's mounted once, above every page (src/routes/_app.tsx), and stays as
// pages change. What it says of the address is given here; what's the page's
// own (its context, its status and actions) the page puts in itself, through
// the bar's two slots (./page-bar).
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
  going = current,
  page = null,
  contextSlot,
  endSlot,
  context,
  heldContext,
  wideContext,
  bootContext,
  actions,
  heldActions,
  heldInset,
  feedback,
  pathname,
  stays = false,
  phoneTitle,
}: {
  /** The product on screen; null on Settings and the site's own pages. */
  current: ProductId | null;
  /** The product on its way: its tab answers the click before its page does. */
  going?: ProductId | null;
  /** What the page on screen puts in the slots; null while none does. */
  page?: PageBarState | null;
  /** Where the page's context goes, and its status, save dot and Share. */
  contextSlot?: Ref<HTMLDivElement>;
  endSlot?: Ref<HTMLDivElement>;
  /** After the divider, where the address alone says it: the admin pages' name. */
  context?: ReactNode;
  /**
   * What stands in the slots while the page is still loading, at the size
   * its own part will be: gone the moment that's in, in CSS (`HELD`).
   */
  heldContext?: ReactNode;
  heldActions?: ReactNode;
  /** The bar's own padding then, where the page's shape has another. */
  heldInset?: string;
  /**
   * Context from `md` only (Reviews' search box): drawn at every width and
   * hidden below `md` by CSS, with the phone's title in its place, so the
   * bar is one shape from the first frame. Deciding it in script (a media
   * query) drew the wide shape first, then changed it (review round 7).
   */
  wideContext?: ReactNode;
  /**
   * The context a browser signed in last time will get (Todo's week, Chat's
   * term), for a bar drawn before the page's code or the account answers:
   * shown by CSS where `<html>` says so (~/lib/boot-hints), the page's
   * title in its place otherwise, so the bar is its final shape from the
   * first frame (review round 7).
   */
  bootContext?: ReactNode;
  /** Before the account cluster, where the address alone says it. */
  actions?: ReactNode;
  /** Where feedback is filed; null where there's no Feedback (`/privacy`). */
  feedback: FeedbackProduct | null;
  /** Where an admin's pinned notes are looked up. */
  pathname: string;
  /**
   * The page's title is the product's name (Reviews' front page): on a
   * phone that name joins the mark once the page's own title is out of
   * sight.
   */
  stays?: boolean;
  /**
   * What a phone's bar says once the page's title is out of sight, where it
   * has no context: the thing you're in (a Reviews course's code), as a
   * Label. Until then, and without it, the product's name.
   */
  phoneTitle?: ReactNode;
}) {
  // Below `md` the phone's tab bar moves between products, where the page
  // has one: the product menu gives way to the product's context.
  const tabbed = tabBarAt(pathname) !== null;
  const compact = page?.compact ?? false;
  const hasContext = page?.context || Boolean(context ?? heldContext);
  const titled = tabbed && !hasContext;
  const scrolled = useScrolled(titled);
  const mobile = useIsMobile();
  const product = PRODUCTS.find((p) => p.id === current) ?? null;
  // Off the products, what the page is comes from the address.
  const place = product ? null : pagePlace(pathname);
  return (
    <header
      data-slot="app-bar"
      // The shell's view transitions name the bar by this (transitions.css).
      data-family-bar=""
      // Which product's bar this is ("site" off the products), for tests.
      data-bar={current ?? "site"}
      data-tabbed={tabbed ? "" : undefined}
      className={cn(
        // 48px under whatever the status bar or the notch covers, and a
        // phone's rule at its foot. Clipped across: the touch targets around
        // its controls reach past the screen's edge.
        "flex h-[calc(--spacing(12)+var(--safe-top))] shrink-0 items-center gap-2 overflow-x-clip border-hairline border-b px-3 pt-[calc(var(--safe-top)+1px)] md:gap-3 md:border-b-0 md:pt-(--safe-top)",
        // The bar's rule appears with the small title, as iOS's bars do.
        titled && !scrolled && "max-md:border-b-transparent",
        compact ? "pl-2" : heldInset,
      )}
    >
      <div
        data-bar-start=""
        className={cn(
          // The bar's height, not its contents': what comes later, taller,
          // doesn't move it.
          "flex min-w-0 flex-1 items-center self-stretch",
          compact ? "gap-1" : "gap-2 md:gap-3",
        )}
      >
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
          <ProductTabs current={current} going={going} />
        </div>
        {tabbed ? null : (
          <div data-bar-menu="" className="flex shrink-0 md:hidden">
            <ProductMenu current={current} home={pathname === HOME_PATH} />
          </div>
        )}
        <div
          data-bar-context=""
          className={cn(
            "flex min-w-0 flex-1 items-center self-stretch",
            compact ? "gap-1" : "gap-2 md:gap-3",
            CONTEXT_COVERED,
          )}
        >
          {hasContext || wideContext ? <Divider /> : null}
          {bootContext && !hasContext ? <Divider boot /> : null}
          {/* The page's own context (./page-bar), or the address's. */}
          <div ref={contextSlot} data-bar-slot="" className="contents" />
          {context ? <BarContext>{context}</BarContext> : null}
          {heldContext ? (
            <div className={HELD}>
              <BarContext>{heldContext}</BarContext>
            </div>
          ) : null}
          {bootContext && !hasContext ? (
            <div className={HELD}>
              <div className="hidden min-h-7 min-w-0 flex-1 items-center gap-2 [:root[data-boot-account=in]_&]:flex">
                {bootContext}
              </div>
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
                "flex min-w-0 items-center md:hidden",
                // A page's name comes right after the wordmark.
                !place && "flex-1",
                // The way back leads in its place.
                place?.up && "hidden",
                // Where a signed-in browser's context stands in its place.
                bootContext && "[:root[data-boot-account=in]_&]:hidden",
              )}
            >
              <PhoneTitle current={current} stays={stays} title={phoneTitle} />
            </div>
          ) : null}
          {place ? <PageCrumb place={place} leads={tabbed} /> : null}
        </div>
      </div>
      <div
        data-bar-end=""
        className={cn(
          "flex shrink-0 items-center md:gap-3",
          // A phone's: 44px targets, 8px apart (styles.css, "Touch targets
          // in the family bar").
          compact ? "gap-1" : "gap-2",
          "max-md:gap-2",
          GLIDE_GROUP,
          // Shown once its last part has arrived: the page streams, and a
          // frame painted mid-stream drew the end short, then grew it left.
          "[&:not(:has(>[data-bar-end-done]))]:invisible",
        )}
      >
        <GlideFill deep />
        <div ref={endSlot} data-bar-slot="" className="contents" />
        {heldActions ? <div className={HELD}>{heldActions}</div> : null}
        {actions}
        <AccountCluster
          feedback={feedback}
          pathname={pathname}
          compact={compact}
          crowded={compact || mobile}
          tabbed={tabbed}
        />
        {/* The end marker the bar's end waits for (above), as does the page's
            first paint, where the browser can (src/routes/_app.tsx). */}
        <span
          id="app-bar-end"
          data-bar-end-done=""
          aria-hidden="true"
          className="hidden"
        />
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

/**
 * A loading page's places, beside the slot they stand in for. They give way
 * to what fills it in CSS, not a render later: a page fits its part to the
 * room as it mounts, and with both there it measured half (Todo's week lost
 * its arrows for a frame).
 */
const HELD = "contents [[data-bar-slot]:not(:empty)~&]:hidden";

/** The bar's one rule: between the products and the context. */
function Divider({
  boot = false,
  phone = false,
}: {
  boot?: boolean;
  /** On a phone too, before a page's name. */
  phone?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      data-bar-divider=""
      className={cn(
        "h-5 w-px shrink-0 bg-hairline",
        !phone && "hidden",
        boot ? "md:[:root[data-boot-account=in]_&]:block" : "md:block",
      )}
    />
  );
}

/** A page off the products: its name, and the page it's one part of. */
interface PagePlace {
  name: string;
  up?: { label: string; to: string };
}

/**
 * What a page off the products is called: Home, Settings and its sections,
 * and the site's own pages. The admin's say "Admin" (~/features/site/
 * app-frame), and a page that isn't found has no name here: the Worker draws
 * it at an address of its own, and it hydrates at the one asked for.
 */
function pagePlace(pathname: string): PagePlace | null {
  // Settings' sections, from the one list of them: Settings › Seat alerts.
  const section = settingsSectionAt(pathname);
  if (section)
    return {
      name: section.title,
      up: { label: "Settings", to: SETTINGS_PATH },
    };
  const name = SITE_PAGES[pathname.replace(/\/+$/, "")];
  return name ? { name } : null;
}

/** The site's own pages, by their titles. */
const SITE_PAGES: Readonly<Record<string, string>> = {
  [HOME_PATH]: "Home",
  [SETTINGS_PATH]: "Settings",
  "/signin": "Sign in",
  "/auth/test": "Test sign-in",
  "/privacy": "Privacy",
  "/terms": "Terms of use",
  "/agents": "AI agents",
  "/oauth/consent": "Connect an app",
};

/**
 * A page's name in the bar, once its own title has scrolled out of sight, so
 * the two are never said at once (docs/RULES.md §2). A Settings section's
 * starts with "Settings ›", always there, the way back up. The title says the
 * name to a screen reader.
 */
function PageCrumb({ place, leads }: { place: PagePlace; leads: boolean }) {
  const titleGone = usePageTitleGone();
  const { name, up } = place;
  if (!up && !titleGone) return null;
  return (
    <>
      {/* On a phone with the tab bar, "Settings ›" leads the bar itself. */}
      <Divider phone={!(leads && up)} />
      <span
        data-crumb=""
        className={cn(
          "flex min-w-0 items-center gap-1.5 text-sm",
          leads && up && "max-md:pl-1",
        )}
      >
        {up ? (
          <>
            <Link
              to={up.to}
              className={cn(
                "-mx-1.5 flex h-7 shrink-0 items-center px-1.5 text-muted transition-colors hover:bg-hover hover:text-fg",
                RADIUS.control,
              )}
            >
              {up.label}
            </Link>
            <ChevronRight
              size={14}
              aria-hidden="true"
              className="shrink-0 text-muted"
            />
          </>
        ) : null}
        {titleGone ? (
          <span
            aria-hidden="true"
            data-page-name=""
            className="emph-label fade-in animate-in truncate duration-(--dur-quick)"
          >
            {name}
          </span>
        ) : null}
      </span>
    </>
  );
}

/**
 * A phone's bar with no context of its own leads with where you are, at rest
 * and scrolled, so its left side is never empty: the product's mark and name,
 * and the wordmark off the products. The page's own title says it to a
 * screen reader.
 *
 * Where the page names the thing you're in (`title`: a Reviews course's
 * code, as a Label), the product's name gives way to it once the page's
 * title has scrolled under the bar. Where the page's title is the product's
 * own name (`stays`: Reviews' front page), the mark leads alone until then,
 * so the two are never said at once (docs/RULES.md §12).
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
  const named = title !== undefined && (titleGone || !product);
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
          // Anew as the words change, so they fade in.
          key={named ? "title" : "product"}
          className={cn(
            "truncate",
            named ? "emph-label" : "emph-heading",
            (stays || title !== undefined) &&
              "fade-in animate-in duration-(--dur-quick)",
          )}
        >
          {named ? title : product?.label}
        </span>
      )}
    </span>
  );
}
