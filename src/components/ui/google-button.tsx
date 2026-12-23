import { cn } from "cn";
import { buttonVariants } from "./button";
import { WithTooltip } from "./tooltip";

// "Sign in with Google", drawn the one way Google's branding guidelines allow
// (developers.google.com/identity/branding-guidelines): Google's own fill,
// stroke, words and padding in each theme (the `--google-*` tokens in
// styles.css), with the four-color "G" straight on that fill.
//
// It's the only place the "G" is drawn (`GoogleG`;
// src/components/design-tokens.test.ts). No variant or className: every sign-in
// looks the same.

/** Google's standard "G", 16px, in its four colors. Decorative. */
export function GoogleG() {
  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
      data-google-g=""
      // 8px gap plus 2px: Google's 10px between the G and the words.
      className="mr-0.5 size-4 shrink-0"
    >
      <path
        fill="var(--google-g-red)"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="var(--google-g-blue)"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="var(--google-g-yellow)"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="var(--google-g-green)"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

export type GoogleButtonProps = {
  /** Where sign-in starts: the Worker's Google redirect, or `/auth/test`. */
  href: string;
  /** Runs as the page leaves (analytics, a pending action to resume). */
  onClick?: () => void;
  /** What signing in uses ("Use your TERPmail or UMD account"). */
  tooltip: string;
  /**
   * Test mode (previews, `pnpm dev:mock`, e2e): the same button, saying so,
   * without Google's mark, since it doesn't lead to Google.
   */
  testMode?: boolean;
};

const CLASSES =
  // The kit's main action height and corner, with Google's padding, fill,
  // stroke and words. The fill is Google's in every state: hover adds a soft
  // shadow, focus draws the ring outside it and a press moves it down a pixel
  // (docs/PRODUCT-MODEL.md §6.4; the gate's `brand-fill` check).
  "inline-flex min-h-9 w-fit max-w-full shrink-0 items-center justify-center gap-2 rounded-lg border border-google-stroke bg-google-fill px-3 font-medium text-google-text text-sm outline-hidden transition-[box-shadow,translate] select-none hover:shadow-sm focus-ring [--ring-line:0px] active:translate-y-px max-md:min-h-11";

/** "Sign in with Google": a link, since starting sign-in leaves the page. */
export function GoogleButton({
  href,
  onClick,
  tooltip,
  testMode = false,
}: GoogleButtonProps) {
  return (
    <WithTooltip label={tooltip}>
      <a
        href={href}
        onClick={onClick}
        data-slot="google-button"
        // Test mode leads to no Google: the kit's own outline button, not
        // Google's. Merged as `Button` merges it, so the variant's hairline
        // replaces the base's transparent border, and only as wide as its
        // words.
        className={
          testMode
            ? cn(buttonVariants({ variant: "outline" }), "w-fit")
            : CLASSES
        }
      >
        {/* Straight on the button's fill: no chip, circle or tint behind it. */}
        {testMode ? null : <GoogleG />}
        {testMode ? "Sign in (test mode)" : "Sign in with Google"}
      </a>
    </WithTooltip>
  );
}
