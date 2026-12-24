import { useNavigate, useSearch } from "@tanstack/react-router";
import { type RefObject, useEffect, useRef } from "react";
import { type ReviewsPageSearch, ReviewsPageSearchSchema } from "~/core/schema";

// What a Reviews page is showing lives in its address, so Back lands on the
// page as it was left: its filters, its orders and a list opened all the way.

/** What each filter changes in the address: the same page, read another way. */
export function useSearchParam(
  key: Exclude<keyof ReviewsPageSearch, "course" | "write">,
) {
  const navigate = useNavigate();
  return (value: string | undefined) =>
    void navigate({
      to: ".",
      search: (s: Record<string, unknown>) => ({ ...s, [key]: value }),
      replace: true,
      resetScroll: false,
    });
}

/** The page's own params, for a part several levels under its route. */
export function useReviewsPageSearch(): ReviewsPageSearch {
  return ReviewsPageSearchSchema.parse(useSearch({ strict: false }));
}

/**
 * A long list's "Show 56 more" (`?all=1`). Pressing it takes the button away,
 * so focus goes to the first row it brought, `ref`'s link after the `shown`
 * already there, and Tab carries on from it.
 */
export function useShowAll<T extends HTMLElement>(): {
  all: boolean;
  showAll: (shown: number) => void;
  ref: RefObject<T | null>;
} {
  const all = useReviewsPageSearch().all === "1";
  const change = useSearchParam("all");
  const ref = useRef<T>(null);
  const from = useRef<number | null>(null);
  useEffect(() => {
    if (!all || from.current === null) return;
    ref.current
      ?.querySelectorAll<HTMLElement>("li a")
      [from.current]?.focus({ preventScroll: true });
    from.current = null;
  }, [all]);
  return {
    all,
    ref,
    showAll: (shown) => {
      from.current = shown;
      change("1");
    },
  };
}
