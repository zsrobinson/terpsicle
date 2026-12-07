import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { HOME_PATH, tabBarAt } from "~/core/routing";
import type { FeedbackProduct } from "~/core/schema/feedback";
import { useIsMobile } from "~/hooks/use-media-query";
import { useScrolled } from "~/hooks/use-scrolled";
import { PRODUCTS, type ProductId } from "~/lib/products";
import { WithTooltip } from "~/ui/tooltip";
import { AccountCluster } from "./account-cluster";
import { Mark } from "./brand/mark";
import { Wordmark } from "./brand/wordmark";
import { EarlyAccessChip } from "./early-access";
import { ProductMenu } from "./product-menu";
import { ProductTabs } from "./product-tabs";

// The one bar on every page (docs/COHESION.md §4, the "family bar"; the
// owner, 2026-12-07: docs/decisions.md "One top bar on every page"): the
// umbrella and wordmark (a link to Home), the "Early access" chip and the
// five products as marks that open their names one at a time
// (./product-tabs), in color order. Then where you are, said the same way
// on every page: the product's name in its color, then its context (the
// term and plan, a course, the room), or Home, or Settings › Notifications.
// Then the page's own controls in one order (its status, its tools, then
// Share), and at the end the bell and the account (./account-cluster),
// whose menu holds Feedback, Support, the theme, Settings and About. Below
// 1100px the marks fold into the product menu, whose trigger names the
// product you're in, so the crumb starts at the context there. The chip
// shows from 1536px, on every bar alike, so the marks never move between
// products; narrower, the product menu says it.
//
// Below `md`, on a page with the phone's tab bar (~/components/tab-bar), the
// tab bar is how you move between products, so the bar keeps only the
// product's context (docs/decisions.md, "One bar at the top"): the term and
// plan, the room, "Settings"; on Home the wordmark; a Reviews course's code;
// elsewhere the product's name. The left side is never empty, at rest or
// scrolled (`PhoneTitle`). The account menu takes the product menu's About
// Terpsicle and Early access note, and the bell, so every phone bar is its
// title, its status and Share, and the avatar (docs/decisions.md, "Crowded
// bars give their context the room"). The same bar, everywhere.

/** Where the tabs fit beside the scheduler's term and plans. */
const WIDE = "min-[1100px]:flex";
const NARROW = "min-[1100px]:hidden";

export function AppBar({
  current,
  context,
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
   * Before Share: the page's status (saved or syncing, then counts: credits,
   * problems, "Offline"; Todo's sync), then its tools (Reviews' search).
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
  const Brand = heading ? "h1" : "div";
  const product = PRODUCTS.find((p) => p.id === current) ?? null;
  // Off the products, where you are comes from the address: Home, Settings
  // and its pages. Their context is then the phone's alone.
  const trail = product ? null : pageTrail(pathname);
  // A bar with the tab bar has no product menu on phones to be the page's
  // heading: the tab bar shows where you are, and this says it.
  const named =
    heading && tabbed ? (
      <Brand className="sr-only">{product?.label ?? "Terpsicle"}</Brand>
    ) : null;
  return (
    <header
      data-slot="app-bar"
      // The shell's view transitions name the bar by this (transitions.css).
      data-family-bar=""
      // Which product's bar this is ("site" off the products), for tests.
      data-bar={current ?? "site"}
      className={cn(
        // 48px under whatever the status bar or the notch covers.
        "flex h-[calc(--spacing(12)+var(--safe-top))] shrink-0 items-center border-hairline border-b pt-(--safe-top)",
        borderOnScroll && !scrolled && "border-b-transparent",
        // The bar's rule appears with the small title, as iOS's bars do.
        titled && !scrolled && "max-md:border-b-transparent",
        compact ? "gap-1 px-2" : "gap-2 px-3",
      )}
    >
      {compact ? null : (
        <div className={cn("hidden items-center gap-1", WIDE)}>
          <Brand className="flex">
            {/* The wordmark goes Home (docs/decisions.md, "Home is the first
              tab on phones and the wordmark on desktop"). */}
            <WithTooltip label="Home">
              <Link to="/home" className="flex h-8 items-center gap-2 px-1">
                <Mark id="umbrella" size={20} label="Terpsicle" />
                <Wordmark />
              </Link>
            </WithTooltip>
          </Brand>
          {/* From 1536px only, on every bar: below that the scheduler's and
            Plan's bars need its room, and a chip on the other bars alone
            would move the marks as you switch products. */}
          <EarlyAccessChip className="max-2xl:hidden" Tooltip={WithTooltip} />
          <ProductTabs current={current} nameCurrent={false} />
        </div>
      )}
      <Brand
        className={cn(
          "flex shrink-0",
          compact ? null : NARROW,
          tabbed && "max-md:hidden",
        )}
      >
        <ProductMenu
          current={current}
          compact={compact}
          home={pathname === HOME_PATH}
        />
      </Brand>
      {named}
      {/* Where you are, from md: after a divider, the product's name in its
        color (from 1100px, where the product menu stops naming it) or the
        page's trail, then the context. */}
      {compact ? null : (
        <>
          <span
            aria-hidden="true"
            className={cn(
              "mx-1 hidden h-5 w-px shrink-0 bg-hairline",
              tabbed ? "md:block" : context || trail ? "block" : null,
              // Below 1100px the product menu names a product, and the
              // context follows it straight away.
              product && !context && "max-[1099px]:hidden",
            )}
          />
          <Crumb product={product} trail={trail} more={Boolean(context)} />
        </>
      )}
      {context ? (
        <div
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2",
            // Leading the bar, it lines up with the page's text below.
            tabbed && "max-md:pl-1",
            // A page's trail says it from md; this is the phone's.
            trail && "md:hidden",
          )}
        >
          {context}
        </div>
      ) : null}
      {context && !trail ? null : (
        <div
          className={cn(
            "flex min-w-0 flex-1 items-center",
            // Beside a phone's context, the trail's room from md only.
            context && "max-md:hidden",
          )}
        >
          {titled ? (
            <PhoneTitle
              current={current}
              home={pathname === HOME_PATH}
              title={phoneTitle}
            />
          ) : null}
        </div>
      )}
      <div
        // Where the bar's status starts, which the context beside it never
        // runs under (e2e/shell.spec.ts).
        data-bar-status=""
        className={cn(
          "flex shrink-0 items-center",
          compact ? "gap-1" : "gap-3",
        )}
      >
        {status}
        {share}
        <AccountCluster
          feedback={feedback}
          pathname={pathname}
          compact={compact}
          crowded={compact || mobile}
          tabbed={tabbed}
        />
      </div>
    </header>
  );
}

/** Where you are off the products: Home, and Settings with its page. */
function pageTrail(pathname: string): readonly string[] | null {
  if (pathname === HOME_PATH) return ["Home"];
  if (pathname === "/settings/notifications")
    return ["Settings", "Notifications"];
  if (pathname === "/settings" || pathname.startsWith("/settings/"))
    return ["Settings"];
  return null;
}

/** A product's name in its own color (styles.css's `-text` tokens). */
const PRODUCT_TEXT: Record<ProductId, string> = {
  schedule: "text-product-schedule-text",
  reviews: "text-product-reviews-text",
  chat: "text-product-chat-text",
  plan: "text-product-plan-text",
  todo: "text-product-todo-text",
};

/** The crumb's step: a chevron, and nothing for a screen reader. */
function Step() {
  return (
    <ChevronRight
      size={14}
      aria-hidden="true"
      className="shrink-0 text-muted"
    />
  );
}

/**
 * Where you are, from md (6B, docs/decisions.md "One top bar on every
 * page"): the product's name in its color, then a step before the context;
 * or the page's own trail, Home or Settings › Notifications.
 */
function Crumb({
  product,
  trail,
  more,
}: {
  product: (typeof PRODUCTS)[number] | null;
  trail: readonly string[] | null;
  /** The context follows. */
  more: boolean;
}) {
  if (product)
    return (
      <span
        data-crumb=""
        className="hidden shrink-0 items-center gap-1.5 min-[1100px]:flex"
      >
        <span
          className={cn("emph-heading text-base", PRODUCT_TEXT[product.id])}
        >
          {product.label}
        </span>
        {more ? <Step /> : null}
      </span>
    );
  if (!trail) return null;
  return (
    <span
      data-crumb=""
      className="hidden min-w-0 items-center gap-1.5 text-base md:flex"
    >
      {trail.map((step, i) => (
        <span key={step} className="flex min-w-0 items-center gap-1.5">
          {i > 0 ? <Step /> : null}
          <span
            className={cn(
              "truncate",
              i === trail.length - 1 ? "emph-heading" : "text-muted",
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
      className="flex min-w-0 items-center gap-1.5 pl-1 text-base md:hidden"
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
