// The product a page belongs to, for its hue (docs/design/hybrid.md §1):
// `data-product` on <html> points `--primary` at that product's color
// (src/styles.css). Home, Settings, sign-in and the site's own pages belong
// to none and stay ink. The marketing page at `/` has its own colors.

export const HUED_PRODUCTS = [
  "schedule",
  "reviews",
  "chat",
  "plan",
  "todo",
] as const;

export type HuedProduct = (typeof HUED_PRODUCTS)[number];

/** The product whose pages `pathname` is one of, or null. */
export function productAt(pathname: string): HuedProduct | null {
  return (
    HUED_PRODUCTS.find(
      (id) => pathname === `/${id}` || pathname.startsWith(`/${id}/`),
    ) ?? null
  );
}
