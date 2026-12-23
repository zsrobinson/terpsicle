import { createIsomorphicFn } from "@tanstack/react-start";
import { cn } from "cn";
import { Suspense } from "react";
import { lazyComponent } from "~/lib/lazy-component";
import { buttonVariants } from "~/ui/button";
import { BarSearch, PhoneSearchButton } from "./search";

// Reviews' search in the top bar. The bar is every page's
// (~/features/site/app-frame), so in the browser this loads only where
// Reviews' pages are. The server draws it straight into the page, and the
// browser keeps that HTML until the code is here (as the route states do,
// ~/features/site/lazy-route-states).

const parts = createIsomorphicFn()
  .server(() => ({ Box: BarSearch, Button: PhoneSearchButton }))
  .client(() => ({
    Box: lazyComponent<object>(
      () => import("./search").then((m) => m.BarSearch),
      () => null,
    ),
    Button: lazyComponent<object>(
      () => import("./search").then((m) => m.PhoneSearchButton),
      () => null,
    ),
  }));

const { Box, Button } = parts();

/** The small box, from `md`. */
export function LazyBarSearch() {
  return (
    <Suspense fallback={null}>
      <Box />
    </Suspense>
  );
}

/** A phone's magnifier, its place kept while it comes. */
export function LazyPhoneSearch() {
  return (
    <Suspense
      fallback={
        <span
          aria-hidden="true"
          data-bar-target=""
          className={cn(
            buttonVariants({ variant: "ghost", size: "icon" }),
            "invisible md:hidden",
          )}
        />
      }
    >
      <Button />
    </Suspense>
  );
}
