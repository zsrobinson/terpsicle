import { cn } from "cn";
import { ChevronDown } from "lucide-react";
import { type ComponentProps, useEffect } from "react";
import { HOME_PATH } from "~/core/routing";
import { lazyComponent } from "~/lib/lazy-component";
import { PRODUCTS, type ProductId } from "~/lib/products";
import { ActionMenu, ActionMenuLinkItem } from "~/ui/action-menu";
import { RADIUS } from "~/ui/radius";
import { Mark } from "./brand/mark";
import { Wordmark } from "./brand/wordmark";
import type { ProductRows } from "./product-menu-rows";

// The product menu: a phone's way between products on the pages with no tab bar
// (sign-in, admin, `/privacy`), as a sheet. Plain links: the shell also renders
// outside a router (tests), and `/`'s head script needs a full load to see
// ?stay.

const Rows = lazyComponent<ComponentProps<typeof ProductRows>>(
  () => import("./product-menu-rows").then((m) => m.ProductRows),
  // Their code didn't arrive: Home, a plain link, still moves you on.
  () => <ActionMenuLinkItem href={HOME_PATH}>Home</ActionMenuLinkItem>,
  { Loading: null },
);

export function ProductMenu({
  current,
  home = false,
}: {
  /** The product you're in; null on Settings and the site's own pages. */
  current: ProductId | null;
  /** You're on Home. */
  home?: boolean;
}) {
  // After the page is up, not with it.
  useEffect(() => {
    void Rows.preload();
  }, []);
  const here = PRODUCTS.find((p) => p.id === current) ?? null;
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
          {here ? (
            <span data-menu-name="here" className="font-medium text-sm">
              {here.label}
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
      <Rows current={current} home={home} />
    </ActionMenu>
  );
}
