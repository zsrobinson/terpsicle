import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { type FocusEvent, type PointerEvent, useState } from "react";
import { useAccount } from "~/features/auth/account-store";
import {
  listedProducts,
  PRODUCTS,
  type ProductId,
  productLink,
} from "~/lib/products";
import { GlideFill } from "~/ui/glide";
import { OUTSIDE_TAB } from "~/ui/outside-link";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import { Mark } from "./brand/mark";

// The five products, the same on every page from 768px: each its mark, the
// one you're in with its name beside it. Pointing at another (or reaching
// it by Tab) slides its name open to its right (the owner: "i really liked
// the old thing we had with all the icons and it depending on which you
// hovered what was shown next to it").
//
// The tab under the pointer never moves: only tabs to the right of a name
// shift, so a name already open to the left stays until the pointer leaves
// the tabs. And nothing outside them moves either: the row keeps its resting
// width (`Rest`) and an open name slides over what's beside it.

/** The products' order, for "to the left of". */
const ORDER: readonly ProductId[] = PRODUCTS.map((p) => p.id);

/** The names open once the pointer or focus reaches `id`. */
export function openNames(
  open: readonly ProductId[],
  id: ProductId,
): readonly ProductId[] {
  const at = ORDER.indexOf(id);
  return [...open.filter((o) => ORDER.indexOf(o) < at), id];
}

const TAB = "flex h-7 w-whole shrink-0 items-center px-1 font-medium text-sm";
const NAME = "block w-max whitespace-nowrap pr-1 pl-1.5";
/** Plan, until the account says it's on, shows where the head script saw it. */
const UNLISTED = "hidden [:root[data-boot-plan]_&]:flex";

export function ProductTabs({ current }: { current: ProductId | null }) {
  const flags = useAccount((s) => s.flags);
  // The server's bar has no flags, so every product is drawn and Plan hides
  // by CSS: Todo's tab mustn't jump when the account answers.
  const listed = new Set(listedProducts(flags, current).map((p) => p.id));
  const [open, setOpen] = useState<readonly ProductId[]>([]);
  const show = (id: ProductId) => setOpen((was) => openNames(was, id));

  return (
    <nav
      aria-label="Products"
      onPointerLeave={() => setOpen([])}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen([]);
      }}
      className="relative h-7 shrink-0"
    >
      <Rest current={current} listed={listed} />
      <div
        data-product-tabs=""
        data-open={open.length > 0 ? "" : undefined}
        className={cn(
          "absolute top-0 left-0 z-10 flex w-max items-center gap-1 bg-chrome",
          // An open name's far edge fades into what it slides over.
          "after:pointer-events-none after:absolute after:inset-y-0 after:left-full after:w-6 after:bg-linear-to-r after:from-chrome after:to-transparent after:opacity-0 after:transition-opacity after:duration-(--dur-base) data-open:after:opacity-100",
          "isolate",
        )}
      >
        <GlideFill />
        {PRODUCTS.map((p) => {
          const link = productLink(p, flags, current);
          const here = p.id === current;
          const named = here || open.includes(p.id);
          const props = {
            "aria-current": here ? ("page" as const) : undefined,
            "data-product-tab": p.id,
            onPointerEnter: (event: PointerEvent) => {
              if (event.pointerType !== "touch") show(p.id);
            },
            onFocus: (event: FocusEvent) => {
              if (event.currentTarget.matches(":focus-visible")) show(p.id);
            },
            className: cn(
              TAB,
              RADIUS.control,
              here ? "bg-hover-weak text-fg" : "text-muted hover:text-fg",
              listed.has(p.id) ? null : UNLISTED,
            ),
          };
          const body = (
            <>
              <Mark id={p.id} size={20} />
              <span
                data-tab-name=""
                className={cn(
                  "grid transition-[grid-template-columns] duration-(--dur-base) ease-out",
                  named ? "grid-cols-[1fr]" : "grid-cols-[0fr]",
                )}
              >
                <span className="min-w-0 overflow-hidden">
                  <span className={NAME}>
                    {p.label}
                    {link.outside ? (
                      <span className="sr-only"> on PlanetTerp</span>
                    ) : null}
                  </span>
                </span>
              </span>
            </>
          );
          return (
            <WithTooltip
              key={p.id}
              label={link.outside ? link.tooltip : p.hint}
              side="bottom"
            >
              {link.outside ? (
                <a {...props} {...OUTSIDE_TAB} href={link.href}>
                  {body}
                </a>
              ) : (
                <Link {...props} to={link.href}>
                  {body}
                </Link>
              )}
            </WithTooltip>
          );
        })}
      </div>
    </nav>
  );
}

/** The tabs at rest, unseen: the room the bar keeps for them. */
function Rest({
  current,
  listed,
}: {
  current: ProductId | null;
  listed: ReadonlySet<ProductId>;
}) {
  return (
    <span aria-hidden="true" className="invisible flex items-center gap-1">
      {PRODUCTS.map((p) => (
        <span
          key={p.id}
          className={cn(TAB, listed.has(p.id) ? null : UNLISTED)}
        >
          <span className="size-5 shrink-0" />
          {p.id === current ? (
            <span
              data-words={p.label}
              className={cn(NAME, "before:content-[attr(data-words)]")}
            />
          ) : null}
        </span>
      ))}
    </span>
  );
}
