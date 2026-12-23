import { Bot, Info } from "lucide-react";
import { HOME_PATH, STAY_PARAM } from "~/core/routing";
import { useAccount } from "~/features/auth/account-store";
import { listedProducts, type ProductId, productLink } from "~/lib/products";
import {
  ActionMenuLinkItem,
  ActionMenuSeparator,
  ActionMenuText,
} from "~/ui/action-menu";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { BETA, BETA_NOTE } from "./beta";
import { Mark } from "./brand/mark";
import { LegalMenuItems } from "./legal-menu-items";

// What the product menu holds (./product-menu), and the About rows it shares
// with the account menu. Its own chunk: nothing in it shows until a menu is
// open.

/** What Home holds, as each product's line says what it's for. */
const HOME_HINT = "Today's classes and what's due";

export function ProductRows({
  current,
  home,
}: {
  current: ProductId | null;
  home: boolean;
}) {
  const flags = useAccount((s) => s.flags);
  return (
    <>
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
    </>
  );
}

/**
 * About Terpsicle, AI agents, Privacy, Terms of use and the Beta note: the
 * foot of the product menu and of the account menu.
 */
export function AboutItems({ icons = false }: { icons?: boolean }) {
  return (
    <>
      <ActionMenuLinkItem
        href={`/?${STAY_PARAM}`}
        icon={
          icons ? <Info aria-hidden="true" className="text-muted" /> : undefined
        }
      >
        About Terpsicle
      </ActionMenuLinkItem>
      <ActionMenuLinkItem
        href="/agents"
        icon={
          icons ? <Bot aria-hidden="true" className="text-muted" /> : undefined
        }
      >
        Use with AI agents
      </ActionMenuLinkItem>
      <LegalMenuItems icons={icons} />
      <ActionMenuText className="pt-1 text-xs">
        <span className="font-medium text-fg">{BETA}:</span> {BETA_NOTE}
      </ActionMenuText>
    </>
  );
}
