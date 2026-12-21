import {
  type AnyRouteMatch,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { useLayoutEffect } from "react";
import { SITE_NAME } from "~/core/seo/origin";

/** The title the matched routes' heads give, as the router picks it: the deepest one's. */
function routesTitle(matches: readonly AnyRouteMatch[]): string {
  const titles = matches.flatMap((match) =>
    (match.meta ?? []).flatMap((meta) => (meta?.title ? [meta.title] : [])),
  );
  return titles.at(-1) ?? SITE_NAME;
}

/**
 * The tab's title where a page knows more than its route: a schedule's or a
 * plan's name (this browser's own data), a course's title (the catalog),
 * unread messages, or that the page isn't there. A route's `head()` can't
 * read those: it runs once as the route loads, in code every page carries,
 * and they change without a navigation. So the route's title stands until
 * this has a better one, and again once this goes.
 *
 * The router draws a new `<title>` whenever its own changes, so this writes
 * again after each of those, in the same commit: nobody sees the route's.
 */
export function LiveTitle({ title }: { title: string }) {
  const router = useRouter();
  const routes = useRouterState({ select: (s) => routesTitle(s.matches) });
  // biome-ignore lint/correctness/useExhaustiveDependencies: `routes` is when the router wrote its own title over this one
  useLayoutEffect(() => {
    document.title = title;
  }, [title, routes]);
  useLayoutEffect(
    () => () => {
      document.title = routesTitle(router.state.matches);
    },
    [router],
  );
  return null;
}
