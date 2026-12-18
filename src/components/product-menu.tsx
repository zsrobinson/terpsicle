import { cn } from "cn";
import { Bot, ChevronDown, Info } from "lucide-react";
import { HOME_PATH, STAY_PARAM } from "~/core/routing";
import { useAccount } from "~/features/auth/account-store";
import {
  listedProducts,
  PRODUCTS,
  type ProductId,
  productLink,
} from "~/lib/products";
import {
  ActionMenu,
  ActionMenuLinkItem,
  ActionMenuSeparator,
  ActionMenuText,
} from "~/ui/action-menu";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { RADIUS } from "~/ui/radius";
import { Mark } from "./brand/mark";
import { Wordmark } from "./brand/wordmark";
import { EARLY_ACCESS, EARLY_ACCESS_NOTE } from "./early-access";
import { LegalMenuItems } from "./legal-menu-items";

// The product menu: a phone's way between products on the pages with no tab
// bar (sign-in, admin, `/privacy`), as a sheet. Home leads the list, as it
// leads the tab bar, then the five products, then About. Plain links: the
// shell also renders outside a router (tests), and `/`'s head script needs a
// full load to see ?stay.

/** What Home holds, as each product's line says what it's for. */
const HOME_HINT = "Today's classes and what's due";

export function ProductMenu({
  current,
  home = false,
  page,
}: {
  /** The product you're in; null on Settings and the site's own pages. */
  current: ProductId | null;
  /** You're on Home. */
  home?: boolean;
  /** Where you are off the products ("Home", "Settings"). */
  page?: string;
}) {
  const flags = useAccount((s) => s.flags);
  const here = PRODUCTS.find((p) => p.id === current) ?? null;
  const hereName = here?.label ?? page;
  return (
    <ActionMenu
      title="Products"
      tooltip="Switch product"
      className="w-[288px]"
      trigger={
        <button
          type="button"
          className={cn(
            "-mx-1 flex h-7 w-whole shrink-0 items-center gap-2 px-1 transition-colors hover:bg-hover data-popup-open:bg-hover",
            RADIUS.control,
          )}
        >
          <Mark id="umbrella" size={20} label="Terpsicle" />
          {hereName ? (
            <span data-menu-name="here" className="font-medium text-sm">
              {hereName}
            </span>
          ) : (
            <span data-menu-name="wordmark" className="flex">
              <Wordmark />
            </span>
          )}
          <ChevronDown size={14} aria-hidden="true" className="text-muted" />
        </button>
      }
    >
      <ActionMenuLinkItem
        href={HOME_PATH}
        current={home}
        hint={HOME_HINT}
        icon={<Mark id="umbrella" size={30} className="size-7.5" />}
      >
        <span className="font-semibold">Home</span>
      </ActionMenuLinkItem>
      {listedProducts(flags, current).map((product) => {
        const link = productLink(product, flags, current);
        return (
          <ActionMenuLinkItem
            key={product.id}
            href={link.outside ? undefined : link.href}
            // Reviews while our pages are off: PlanetTerp, in a new tab.
            render={
              link.outside ? <a href={link.href} {...OUTSIDE_TAB} /> : undefined
            }
            tooltip={link.outside ? link.tooltip : undefined}
            current={product.id === current}
            hint={link.outside ? link.hint : product.hint}
            // Sized: menu items shrink unsized icons to 14px. 30px is 3px units.
            icon={<Mark id={product.id} size={30} className="size-7.5" />}
          >
            <span className="inline-flex items-center gap-0.5 font-semibold">
              {product.label}
              {link.outside ? <OutsideArrow /> : null}
            </span>
          </ActionMenuLinkItem>
        );
      })}
      <ActionMenuSeparator />
      <AboutItems />
    </ActionMenu>
  );
}

/**
 * About Terpsicle, AI agents, Privacy, Terms and the Early access note: the
 * foot of the product menu and of the account menu.
 */
export function AboutItems({ icons = false }: { icons?: boolean }) {
  return (
    <>
      <ActionMenuLinkItem
        href={`/?${STAY_PARAM}`}
        tooltip="What Terpsicle is, for first visits"
        icon={
          icons ? <Info aria-hidden="true" className="text-muted" /> : undefined
        }
      >
        About Terpsicle
      </ActionMenuLinkItem>
      <ActionMenuLinkItem
        href="/agents"
        tooltip="Connect Claude or another AI agent to Terpsicle's course data"
        icon={
          icons ? <Bot aria-hidden="true" className="text-muted" /> : undefined
        }
      >
        Use with AI agents
      </ActionMenuLinkItem>
      <LegalMenuItems icons={icons} />
      <ActionMenuText className="pt-1 text-xs">
        <span className="font-medium text-fg">{EARLY_ACCESS}:</span>{" "}
        {EARLY_ACCESS_NOTE}
      </ActionMenuText>
    </>
  );
}
