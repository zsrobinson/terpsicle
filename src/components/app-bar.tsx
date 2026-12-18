import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { HOME_PATH, tabBarAt } from "~/core/routing";
import type { FeedbackProduct } from "~/core/schema/feedback";
import { settingsSectionAt } from "~/features/settings/sections";
import { useIsMobile } from "~/hooks/use-media-query";
import { useScrolled } from "~/hooks/use-scrolled";
import { PRODUCTS, type ProductId } from "~/lib/products";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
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
  borderOnScroll = false,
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
  /** Reviews' public pages: no rule under the bar until the page scrolls. */
  borderOnScroll?: boolean;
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
  const scrolled = useScrolled(borderOnScroll || titled);
  const mobile = useIsMobile();
  const crowded = compact || mobile;
  const product = PRODUCTS.find((p) => p.id === current) ?? null;
  // Off the products, where you are comes from the address: Home, Settings
  // and its pages. Their context is then the phone's alone.
  const trail = product ? null : pageTrail(pathname);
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
        borderOnScroll && !scrolled && "border-b-transparent",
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
            <ProductMenu
              current={current}
              home={pathname === HOME_PATH}
              page={trail?.[0]}
            />
          </div>
        )}
        {named}
        <BarContext compact={compact}>
          {compact ? null : (
            <>
              {context || trail || wideContext ? <Divider /> : null}
              {bootContext && !context ? <Divider boot /> : null}
              <Crumb trail={trail} />
            </>
          )}
          {context ? (
            <div
              className={cn(
                "flex min-h-7 min-w-0 flex-1 items-center gap-2 md:gap-3",
                GLIDE_GROUP,
                // Leading the bar, it lines up with the page's text below.
                tabbed && "max-md:pl-1",
                // A page's trail says it from md; this is the phone's.
                trail && "md:hidden",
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
              <PhoneTitle
                current={current}
                home={pathname === HOME_PATH}
                title={phoneTitle}
              />
            </div>
          ) : null}
        </BarContext>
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
 * What's after the products, from the divider on. An open product's name
 * moves it right as one piece (./product-tabs sets `--bar-shift`, in px),
 * without laying it out again; what that pushes past its end fades out over
 * 24px rather than reach the bar's end.
 */
function BarContext({
  compact,
  children,
}: {
  compact: boolean;
  children: ReactNode;
}) {
  return (
    <div
      data-bar-context=""
      className={cn(
        "group/context relative flex min-w-0 flex-1",
        // Past its end only: a focus ring shows whole on the other sides.
        "data-shifted:[clip-path:inset(-8px_0_-8px_-8px)]",
        "after:pointer-events-none after:absolute after:inset-y-0 after:right-0 after:hidden after:w-6 after:bg-linear-to-l after:from-chrome after:to-transparent after:opacity-[min(1,calc(var(--bar-shift)/24))] data-shifted:after:block",
      )}
    >
      <div
        className={cn(
          "flex min-w-0 flex-1 items-center group-data-shifted/context:translate-x-[calc(var(--bar-shift)*1px)]",
          compact ? "gap-1" : "gap-2 md:gap-3",
        )}
      >
        {children}
      </div>
    </div>
  );
}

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
 * Where you are off the products: Home, Settings and its section, and the
 * site's own pages. The admin's pages say "Admin" (~/features/site/
 * site-page), and a page that isn't found names none: the Worker draws it
 * at an address of its own, and the page hydrates at the one asked for.
 */
function pageTrail(pathname: string): readonly string[] | null {
  if (pathname === HOME_PATH) return ["Home"];
  // Settings' sections, from the one list of them: Settings › Seat alerts.
  const section = settingsSectionAt(pathname);
  if (section) return ["Settings", section.title];
  if (pathname === "/settings" || pathname.startsWith("/settings/"))
    return ["Settings"];
  const page = SITE_PAGES[pathname.replace(/\/+$/, "")];
  return page ? [page] : null;
}

/** The site's own pages, by their titles. */
const SITE_PAGES: Readonly<Record<string, string>> = {
  "/signin": "Sign in",
  "/auth/test": "Test sign-in",
  "/privacy": "Privacy",
  "/terms": "Terms",
  "/agents": "AI agents",
  "/oauth/consent": "Connect an app",
};

/** The trail's step: a chevron, and nothing for a screen reader. */
function Step() {
  return (
    <ChevronRight
      size={14}
      aria-hidden="true"
      className="shrink-0 text-muted"
    />
  );
}

/** Where you are off the products, from md: Home, or Settings › Seat alerts. */
function Crumb({ trail }: { trail: readonly string[] | null }) {
  if (!trail) return null;
  return (
    <span
      data-crumb=""
      className="hidden min-w-0 items-center gap-1.5 text-sm md:flex"
    >
      {trail.map((step, i) => (
        <span key={step} className="flex min-w-0 items-center gap-1.5">
          {i > 0 ? <Step /> : null}
          <span
            className={cn(
              "truncate",
              i === trail.length - 1 ? "emph-label" : "text-muted",
            )}
          >
            {step}
          </span>
        </span>
      ))}
    </span>
  );
}

/**
 * A phone's bar with no context of its own leads with where you are, at rest
 * and scrolled, so its left side is never empty: the wordmark on Home; the
 * thing you're in where the page names one (a Reviews course's code), as a
 * Label; otherwise the product's mark and name, as a Heading
 * (docs/DESIGN.md §7.8). The page's own title says it to a screen reader.
 */
function PhoneTitle({
  current,
  home,
  title,
}: {
  current: ProductId | null;
  home: boolean;
  title?: ReactNode;
}) {
  const product = PRODUCTS.find((p) => p.id === current);
  if (!home && !product && title === undefined) return null;
  return (
    <span
      aria-hidden="true"
      data-phone-title=""
      className="flex min-w-0 items-center gap-1.5 pl-1 text-sm md:hidden"
    >
      {home ? (
        <Wordmark />
      ) : (
        <>
          {product ? <Mark id={product.id} size={20} /> : null}
          {title !== undefined ? (
            <span className="emph-label truncate">{title}</span>
          ) : product ? (
            <span className="emph-heading truncate">{product.label}</span>
          ) : null}
        </>
      )}
    </span>
  );
}
