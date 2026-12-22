import { useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppBar } from "~/components/app-bar";
import { feedbackProduct } from "~/core/feedback/path";
import { courseFromSlug } from "~/core/reviews/slugs";
import { isAdminPath, NOT_FOUND_PATH } from "~/core/routing";
import { PRODUCTS } from "~/lib/products";
import { type PageWidth, ProductPage } from "~/ui/product-page";

// The frame for pages outside the scheduler (the coming-soon pages,
// `/privacy`, not found, sign-in, Settings, Reviews, Todo, Plan, admin): the
// family bar over the kit's page (`ProductPage`), which picks the width and,
// on the pages you read, draws the footer.

/** The page's width, from the kit (docs/COHESION.md §4). */
export type SiteLayout = PageWidth;

export function SitePage({
  children,
  layout = "note",
  footer,
  notFound = false,
}: {
  children: ReactNode;
  layout?: SiteLayout;
  /** The kit's default for the width when left out (`ProductPage`). */
  footer?: boolean;
  /** The 404 page, whose bar belongs to no product (see SiteHeader). */
  notFound?: boolean;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-fg md:bg-chrome">
      {layout === "full" ? (
        <>
          <SiteHeader notFound={notFound} />
          <ProductPage width="full">{children}</ProductPage>
        </>
      ) : (
        <>
          <StayingBar>
            <SiteHeader notFound={notFound} />
          </StayingBar>
          <ProductPage width={layout} footer={footer}>
            {children}
          </ProductPage>
        </>
      )}
    </div>
  );
}

/**
 * Keeps a page of words' bar at the top as the page scrolls under it, so the
 * bar can say the page's name once its title is out of sight (docs/RULES.md
 * §2). What's scrolled to, or focused, stops clear of it (styles.css,
 * `data-bar-stays`).
 */
export function StayingBar({ children }: { children: ReactNode }) {
  return (
    <div data-bar-stays="" className="sticky top-0 z-20 bg-bg md:bg-chrome">
      {children}
    </div>
  );
}

/**
 * The bar of every page outside the scheduler: the family bar
 * (`~/components/app-bar`), with the product this path belongs to and its feedback.
 * Chat's page uses it too, above its own full-height layout.
 */
export function SiteHeader({
  notFound = false,
  context,
  wideContext,
  save,
  status,
  heading = false,
}: {
  notFound?: boolean;
  /** A product's own context in the bar (Todo's views and week), for the path's. */
  context?: ReactNode;
  /** Context from `md` only, hidden below by CSS (AppBar's `wideContext`). */
  wideContext?: ReactNode;
  /** A workbench's save dot (Todo's), given where it sits (AppBar). */
  save?: (phone: boolean) => ReactNode;
  /** Its controls at the bar's end, before the account cluster. */
  status?: ReactNode;
  /** The bar holds the page's `h1`: a page still loading, with no title yet. */
  heading?: boolean;
}) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  // The Worker renders a refused page's 404 at its own path (NOT_FOUND_PATH),
  // and the admin gate draws one at the admin page's (`/admin` once an admin
  // isn't one), so a 404's bar reads nothing from the path: both draw the
  // same one.
  // It keeps Feedback and Support, filed as the site's: a broken link is
  // just what people report (the sheet sends the address they asked for).
  const current = notFound
    ? null
    : (PRODUCTS.find((p) => path.startsWith(p.to))?.id ?? null);
  return (
    <AppBar
      current={current}
      feedback={notFound ? "site" : feedbackProduct(path)}
      // A 404's own, which keeps the phone's tab bar (./missing).
      pathname={notFound ? NOT_FOUND_PATH : path}
      context={notFound ? null : (context ?? pageContext(path))}
      wideContext={notFound ? undefined : wideContext}
      // A page that says it has none (`null`) gets none.
      bootContext={
        notFound || context === null ? undefined : bootContextFor(path)
      }
      save={save}
      status={status}
      heading={heading}
      // Reviews' front page has the product's name as its title; a phone's
      // bar waits for it to scroll away.
      stays={current === "reviews" && /^\/reviews\/?$/.test(path)}
      phoneTitle={notFound ? undefined : phoneTitle(path)}
    />
  );
}

/**
 * What a phone's bar says on a Reviews course's page once its title has
 * scrolled away: its code (the page's own title is the code and name, too
 * long for the bar). Before, and elsewhere, the bar names the product.
 */
function phoneTitle(path: string): ReactNode | undefined {
  const slug = /^\/reviews\/([^/]+)\/?$/.exec(path)?.[1];
  const code = slug ? courseFromSlug(slug) : null;
  return code ? <span className="ident">{code}</span> : undefined;
}

/**
 * The bar's context off the products: nothing, because a page says its own
 * name (docs/RULES.md §2), but for the owner's admin pages, whose titles
 * are the queue's or the feedback's and never "Admin".
 */
function pageContext(path: string): ReactNode {
  return isAdminPath(path) ? (
    <span className="emph-label text-sm">Admin</span>
  ) : null;
}

/**
 * The bar's context a signed-in browser's page will draw, as empty room of
 * its size, for the bar drawn before that page's code arrives (a route's
 * loading bar): Todo's week and Chat's term, a control's 28px. `AppBar`'s
 * `bootContext`.
 */
function bootContextFor(path: string): ReactNode {
  return path.startsWith("/todo") || path.startsWith("/chat") ? (
    <span aria-hidden="true" />
  ) : undefined;
}
