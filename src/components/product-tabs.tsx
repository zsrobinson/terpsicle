import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import {
  type FocusEvent,
  type PointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { openNames } from "~/core/products";
import { useAccount } from "~/features/auth/account-store";
import { useLastPlaces } from "~/lib/last-places";
import {
  listedProducts,
  PRODUCTS,
  type ProductId,
  productLink,
} from "~/lib/products";
import { GlideFill } from "~/ui/glide";
import { OUTSIDE_TAB } from "~/ui/outside-link";
import { pointerMoved } from "~/ui/pointer";
import { RADIUS } from "~/ui/radius";
import { Mark } from "./brand/mark";

// The five products, the same on every page from 768px: each its mark, the
// one you're in with its name beside it. Pointing at another (or reaching
// it by Tab) slides its name open to its right (the owner: "i really liked
// the old thing we had with all the icons and it depending on which you
// hovered what was shown next to it").
//
// The tab you're about to click never moves: only tabs to the right of a
// name shift, so a name already open to the left stays until the pointer
// leaves the tabs. Once the page you picked is on screen every name but its
// own closes, wherever the pointer is, and the tabs slide to their places.
// Nothing outside them moves (docs/RULES.md §1): the
// row keeps its resting width (`Rest`) and an open name lies over the page's
// context, which is masked out under it (`useContextCovered`). No tooltip:
// the name that opens is what one would say (docs/RULES.md §7).

const ORDER: readonly ProductId[] = PRODUCTS.map((p) => p.id);

const TAB = "flex h-7 w-whole shrink-0 items-center px-1 font-medium text-sm";
const NAME = "block w-max whitespace-nowrap pr-1 pl-1.5";
/** Plan, until the account says it's on, shows where the head script saw it. */
const UNLISTED = "hidden [:root[data-boot-plan]_&]:flex";

interface Opened {
  over: ProductId | null;
  names: readonly ProductId[];
}

export function ProductTabs({
  current,
  going,
}: {
  /** The product on screen, whose name the row keeps room for. */
  current: ProductId | null;
  /** The one you're in, or on your way to: the click's answer. */
  going: ProductId | null;
}) {
  const places = useLastPlaces((s) => s.places);
  const flags = useAccount((s) => s.flags);
  // The server's bar has no flags, so every product is drawn and Plan hides
  // by CSS: Todo's tab mustn't jump when the account answers.
  const listed = new Set(listedProducts(flags, going).map((p) => p.id));
  // The names opened over the page on screen: the next one starts with none.
  const [opened, setOpened] = useState<Opened>({ over: current, names: [] });
  const open = opened.over === current ? opened.names : [];
  const close = () => setOpened({ over: current, names: [] });
  const show = (id: ProductId) =>
    setOpened((was) => {
      const names = was.over === current ? was.names : [];
      // The last one open is the one pointed at: nothing to do as it moves.
      return names.at(-1) === id
        ? was
        : { over: current, names: openNames(ORDER, names, id) };
    });
  const nav = useRef<HTMLElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  useContextCovered(nav, tabs);
  useSpentClick();

  return (
    <nav
      ref={nav}
      aria-label="Products"
      onPointerLeave={close}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) close();
      }}
      className="relative h-7 shrink-0"
    >
      <Rest current={current} listed={listed} />
      <div
        ref={tabs}
        data-product-tabs=""
        className="absolute top-0 left-0 isolate z-10 flex w-max items-center gap-1"
      >
        <GlideFill />
        {PRODUCTS.map((p) => {
          const link = productLink(p, flags, going, places[p.id]);
          const here = p.id === going;
          // Both names till the page changes: nothing moves before it does.
          const named = here || p.id === current || open.includes(p.id);
          const props = {
            "aria-current": here ? ("page" as const) : undefined,
            "data-product-tab": p.id,
            // Not on enter: a tab that slides under a pointer at rest
            // isn't being pointed at.
            onPointerMove: (event: PointerEvent) => {
              if (pointerMoved(event.nativeEvent)) show(p.id);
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
          return link.outside ? (
            <a key={p.id} {...props} {...OUTSIDE_TAB} href={link.href}>
              {body}
            </a>
          ) : (
            // A tab opens its product's last place, or its own page: never
            // with this page's search (Todo keeps the `course` of the page
            // you're on otherwise, src/routes/_app/todo.index.tsx).
            <Link
              key={p.id}
              {...props}
              to={link.href}
              search={link.search as never}
              state={
                link.state
                  ? (prev) => ({ ...prev, ...(link.state ?? {}) })
                  : undefined
              }
            >
              {body}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/**
 * The second click of a double click on a tab goes nowhere: the tabs have
 * slid by then, and it would land on whatever the page has there (Todo's back
 * arrow). On the window, since what a page puts in the bar isn't this
 * component's child in React (./page-bar).
 */
function useSpentClick() {
  useEffect(() => {
    let onTab = false;
    const press = (event: MouseEvent) => {
      // The browser's own count: quick, and in the same spot.
      if (event.detail < 2)
        onTab =
          event.target instanceof Element &&
          event.target.closest("[data-product-tab]") !== null;
      else if (onTab) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    // Both: a menu opens on the press, a link goes on the click.
    window.addEventListener("mousedown", press, true);
    window.addEventListener("click", press, true);
    return () => {
      window.removeEventListener("mousedown", press, true);
      window.removeEventListener("click", press, true);
    };
  }, []);
}

/**
 * Tells the bar's context (./app-bar's `CONTEXT_COVERED`) how far the open
 * names reach over it. Read each frame of the names' reveal, after layout
 * and before paint, so the mask's edge is the tabs' own, whatever the
 * pointer does halfway.
 */
function useContextCovered(
  nav: RefObject<HTMLElement | null>,
  tabs: RefObject<HTMLElement | null>,
) {
  useLayoutEffect(() => {
    const row = tabs.current;
    const rest = nav.current;
    const context = rest
      ?.closest("[data-bar-start]")
      ?.querySelector<HTMLElement>("[data-bar-context]");
    if (!row || !rest || !context || typeof ResizeObserver === "undefined")
      return;
    const observer = new ResizeObserver(() => {
      const open =
        row.getBoundingClientRect().width - rest.getBoundingClientRect().width;
      context.toggleAttribute("data-covered", open > 0.1);
      context.style.setProperty("--names-open", `${Math.max(0, open)}`);
    });
    observer.observe(row);
    observer.observe(rest);
    return () => {
      observer.disconnect();
      // The tabs can go alone (a narrow scheduler's bar), with a name open.
      context.removeAttribute("data-covered");
      context.style.removeProperty("--names-open");
    };
  }, [nav, tabs]);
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
