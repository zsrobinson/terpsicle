import { Link, useRouterState } from "@tanstack/react-router";
import { cn } from "cn";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { feedbackProduct } from "~/core/feedback/path";
import { HOME_PATH, tabBarAt } from "~/core/routing";
import { useAccount } from "~/features/auth/account-store";
import { setAppSidebar } from "~/lib/boot-hints";
import { PRODUCTS, type ProductId, productLink } from "~/lib/products";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { WithTooltip } from "~/ui/tooltip";
import { AccountCluster } from "./account-cluster";
import { Mark } from "./brand/mark";
import { Wordmark } from "./brand/wordmark";
import { EarlyAccessChip } from "./early-access";
import { APP_SIDEBAR_FRAME } from "./lazy-frame";

// The desktop's sidebar (docs/design/hybrid.md §2, "From md up, a Rhea
// sidebar takes the tab bar's place"): from `md`, on the pages that have
// the phone's tab bar, the umbrella and the wordmark (Home), Home and the
// five products with their marks and names (Reviews included, out to
// PlanetTerp while our pages are off), and at its foot what the family
// bar's end held: Feedback, the bell, Support and the account. It folds to
// a rail of marks; open or folded is the person's, kept for the next first
// paint (~/lib/boot-hints). Unset, it's folded below 1452px, where the
// workbenches need the room, and open from it: the first width where
// Todo's week keeps its seven 124px days beside its own 360px panel and
// this one's 224px (styles.css).
//
// It sits beside each product's own frame, a sidebar outside the
// workbench's rail and panel (the "nested" sidebars of a chat app's
// servers and channels), so a product's tools stay where they are.
//
// Width is CSS's (`--app-sidebar-width`, styles.css), read by the page's
// frame too, so nothing moves when React arrives. The names hide by a
// container query on the sidebar's own width, never by a script.

/** Whether the rendered sidebar is open: its width, as CSS drew it. */
function useOpen(ref: React.RefObject<HTMLElement | null>): boolean {
  const [open, setOpen] = useState(true);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rem =
      Number.parseFloat(getComputedStyle(document.documentElement).fontSize) ||
      16;
    const read = () => setOpen(el.getBoundingClientRect().width > 8 * rem);
    read();
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return open;
}

/** One place in the sidebar: its mark, its name, and how it says it's current. */
function Item({
  to,
  outside,
  label,
  tooltip,
  icon,
  current,
  hue,
}: {
  to: string;
  outside?: string;
  label: string;
  tooltip: string;
  icon: ReactNode;
  current: boolean;
  /** The product's hue for the current one's fill; Home is ink. */
  hue: ProductId | null;
}) {
  const className = cn(
    "hit flex h-9 min-w-0 items-center gap-3 rounded-lg px-2.5 text-base transition-colors",
    "@max-[8rem]:justify-center @max-[8rem]:px-0",
    current
      ? cn("font-semibold text-fg", hue ? PRODUCT_SOFT[hue] : "bg-accent-soft")
      : "text-muted hover:bg-hover hover:text-fg",
  );
  const body = (
    <>
      <span className="flex size-5 shrink-0 items-center justify-center">
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate @max-[8rem]:sr-only">
        {label}
      </span>
      {/* A way out wears its arrow at rest and folded: after the name,
          or on the mark's corner. */}
      {outside ? (
        <OutsideArrow className="shrink-0 text-muted @max-[8rem]:absolute @max-[8rem]:top-1 @max-[8rem]:right-1.5 @max-[8rem]:size-2.5" />
      ) : null}
    </>
  );
  return (
    <WithTooltip label={tooltip} side="right">
      {outside ? (
        <a href={to} {...OUTSIDE_TAB} className={className}>
          {body}
          {/* As the bar's tab says it; its tooltip says it opens a tab. */}
          <span className="sr-only"> on {outside}</span>
        </a>
      ) : (
        <Link
          to={to}
          aria-current={current ? "page" : undefined}
          className={className}
        >
          {body}
        </Link>
      )}
    </WithTooltip>
  );
}

/** A product's soft fill, for the one you're in (styles.css's tokens). */
const PRODUCT_SOFT: Record<ProductId, string> = {
  schedule: "bg-product-schedule-soft",
  reviews: "bg-product-reviews-soft",
  chat: "bg-product-chat-soft",
  plan: "bg-product-plan-soft",
  todo: "bg-product-todo-soft",
};

export function AppSidebar() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const flags = useAccount((s) => s.flags);
  const frame = useRef<HTMLElement>(null);
  const open = useOpen(frame);
  const place = tabBarAt(pathname);
  if (!place) return null;
  const here = place.current === "home" ? null : place.current;
  const toggle = open ? "Fold the sidebar to its marks" : "Open the sidebar";
  return (
    <aside
      ref={frame}
      aria-label="Terpsicle"
      data-app-sidebar-frame=""
      className={APP_SIDEBAR_FRAME}
    >
      <div className="flex shrink-0 items-center gap-1 px-2 pt-2 pb-1 @max-[8rem]:flex-col @max-[8rem]:px-1">
        <WithTooltip label="Home" side="right">
          <Link
            to={HOME_PATH}
            className="hit flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 @max-[8rem]:flex-none @max-[8rem]:justify-center"
          >
            <Mark id="umbrella" size={20} label="Terpsicle" />
            <span className="@max-[8rem]:hidden">
              <Wordmark />
            </span>
          </Link>
        </WithTooltip>
        <WithTooltip label={toggle} side="right">
          <button
            type="button"
            aria-label={toggle}
            aria-controls="app-sidebar-nav"
            aria-expanded={open}
            onClick={() => setAppSidebar(open ? "collapsed" : "expanded")}
            className="hit flex size-8 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-hover hover:text-fg"
          >
            {open ? (
              <PanelLeftClose size={16} aria-hidden="true" />
            ) : (
              <PanelLeftOpen size={16} aria-hidden="true" />
            )}
          </button>
        </WithTooltip>
      </div>
      {/* The bar's "Early access" chip, under the wordmark while it's open. */}
      <div className="flex shrink-0 px-4 @max-[8rem]:hidden">
        <EarlyAccessChip Tooltip={WithTooltip} />
      </div>
      <nav
        id="app-sidebar-nav"
        aria-label="Products"
        className="min-h-0 flex-1 overflow-y-auto px-2 py-2 @max-[8rem]:px-1"
      >
        <ul className="flex flex-col gap-0.5">
          <li>
            <Item
              to={HOME_PATH}
              label="Home"
              tooltip="Home"
              icon={<Mark id="umbrella" size={20} />}
              current={place.current === "home"}
              hue={null}
            />
          </li>
          {PRODUCTS.map((p) => {
            const link = productLink(p, flags, here);
            return (
              <li
                key={p.id}
                // Plan's place is kept as the tab bar's is: drawn where the
                // head script found Plan on, so nothing shifts as the
                // account answers (~/lib/boot-hints).
                className={
                  p.id !== "plan" || here === "plan"
                    ? undefined
                    : "hidden [:root[data-boot-plan]_&]:block"
                }
              >
                <Item
                  // A new element when it turns into a way out (as the
                  // account answers), so its tooltip follows the new one.
                  key={link.outside ? "outside" : "ours"}
                  to={link.href}
                  outside={link.outside ? "PlanetTerp" : undefined}
                  label={p.label}
                  tooltip={link.outside ? link.tooltip : p.view}
                  icon={<Mark id={p.id} size={20} />}
                  current={here === p.id}
                  hue={p.id}
                />
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="shrink-0 border-hairline border-t px-1.5 pt-2 pb-[max(--spacing(2),var(--safe-bottom))] @max-[8rem]:px-1">
        <AccountCluster
          feedback={feedbackProduct(pathname)}
          pathname={pathname}
          compact={false}
          crowded={false}
          tabbed
          side="right"
          // One row while open: Feedback, the bell, Support, the account
          // at the end. Folded, a column of icons.
          className="justify-between gap-0.5 @max-[8rem]:flex-col @max-[8rem]:justify-center @max-[8rem]:gap-1"
        />
      </div>
    </aside>
  );
}
