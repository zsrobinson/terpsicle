import { useRouter } from "@tanstack/react-router";
import { cn } from "cn";
import { HOME_PATH, tabBarAt, topLevelOf } from "~/core/routing";
import { useAccount } from "~/features/auth/account-store";
import { useTabBarPath } from "~/features/site/missing";
import { useKeyboardHidesTabBar } from "~/hooks/use-keyboard";
import { useLastPlaces } from "~/lib/last-places";
import { AFRESH, PRODUCTS, productLink } from "~/lib/products";
import { TabBarItem } from "~/ui/tab-bar-item";
import { Mark } from "./brand/mark";

// The phone's tab bar (CONTEXT.md, "Tab bar"; docs/decisions.md, "Phones get
// a tab bar"): below `md`, Home and the five products in color order along
// the bottom edge, six labeled tabs edge to edge from 320 points. The one
// you're on shows its mark in color and its name in ink, medium, on the
// hover's own fill (docs/RULES.md); the others' marks rest in gray. It
// replaces the family bar's product menu there; desktops keep the family
// bar's tabs. `tabBarAt` says which pages have it.
//
// It's mounted once, beside the sheet indent rather than inside it (the
// root layout), so a page scaling back under a sheet leaves it where it is
// (the sheet's backdrop dims it), and a fixed bar in a scrolling page never
// moves. styles.css steps it aside while the workbench drawer is pulled all
// the way up (`<html data-drawer-snap="full">`), while the keyboard is up or
// on its way (`data-keyboard`, from ~/lib/keyboard), and where a page says so (`data-hides-tab-bar`, a Chat
// room); and it sets `--tab-bar-height` and `--tab-bar-space` for
// everything anchored to the bottom (the drawer's peek, toasts, pages).

export function TabBar() {
  const pathname = useTabBarPath();
  const flags = useAccount((s) => s.flags);
  const keyboard = useKeyboardHidesTabBar();
  const places = useLastPlaces((s) => s.places);
  const router = useRouter();
  const place = tabBarAt(pathname);
  if (!place) return null;
  const here = place.current === "home" ? null : place.current;
  return (
    <nav
      aria-label="Tab bar"
      data-tab-bar=""
      data-keyboard={keyboard ? "" : undefined}
      // Its hairline is drawn over the bar's top, not as a border on it:
      // a border made the bar 1px taller than `--tab-bar-height`, which
      // everything resting on it (the drawer's panel, pages) ends above, so
      // the last line of a drawer's panel showed through it.
      // Its tabs show once the last has arrived: the page streams, and a
      // first frame painted mid-stream drew Home, Schedule and Chat spread
      // across the bar, then moved them for Plan and Todo (CI's Screens,
      // phone, now and then). Until its end marker is in, the bar keeps its
      // place, its tabs unseen; nothing moves.
      className="fixed inset-x-0 bottom-0 z-40 bg-bg pr-(--safe-right) pb-(--safe-bottom) pl-(--safe-left) before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-hairline md:hidden [&:not(:has([data-tab-bar-end]))_ul]:invisible"
    >
      <ul className="flex h-12.5 items-center justify-around px-1 max-[22.5rem]:px-0">
        <li className="flex min-w-0">
          <TabBarItem
            to={HOME_PATH}
            label="Home"
            tooltip="Home"
            icon={<Mark id="umbrella" size={20} />}
            current={place.current === "home"}
            onReselect={toTop}
          />
        </li>
        {PRODUCTS.map((p) => {
          const link = productLink(p, flags, here, places[p.id]);
          return (
            <li
              key={p.id}
              className={cn(
                "min-w-0",
                // Plan's slot is always drawn, and shown where the head
                // script found Plan on (or once the account says so), so
                // the bar never redraws as four tabs and then five
                // (~/lib/boot-hints). The page you're on always shows.
                p.id !== "plan" || here === "plan"
                  ? "flex"
                  : "hidden [:root[data-boot-plan]_&]:flex",
              )}
            >
              <TabBarItem
                to={link.href}
                search={link.outside ? undefined : link.search}
                state={link.outside ? undefined : link.state}
                outside={link.outside ? "PlanetTerp" : undefined}
                label={p.label}
                tooltip={link.outside ? link.tooltip : p.view}
                icon={<Mark id={p.id} size={20} />}
                current={place.current === p.id}
                // Its own page, then the top of it (docs/decisions.md, "A
                // product's tab returns to where you were").
                onReselect={() => {
                  const { pathname, search } = router.state.location;
                  const top = topLevelOf(p.id, pathname, search);
                  if (!top) return toTop();
                  void router.navigate({
                    to: top.pathname,
                    search: { ...AFRESH, ...top.search } as never,
                  });
                }}
              />
            </li>
          );
        })}
        {/* The end marker the bar waits for (above): last in the stream. */}
        <li data-tab-bar-end="" aria-hidden="true" className="hidden" />
      </ul>
    </nav>
  );
}

/**
 * The tab you're on, tapped again: back to the top of the page, and of
 * whatever has scrolled inside it (Chat's list, Plan's semesters), as a
 * phone's own tab bars do. The workbench drawer keeps its place.
 */
function toTop() {
  const behavior: ScrollBehavior = matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches
    ? "auto"
    : "smooth";
  window.scrollTo({ top: 0, behavior });
  const main = document.querySelector("main");
  if (!main) return;
  for (const el of [main, ...main.querySelectorAll<HTMLElement>("*")])
    if (el.scrollTop > 0 && !el.closest("[data-workbench-drawer]"))
      el.scrollTo({ top: 0, behavior });
}
