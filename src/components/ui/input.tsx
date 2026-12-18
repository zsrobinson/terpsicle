import { cn } from "cn";
import { Search, X } from "lucide-react";
import type * as React from "react";
import { WithTooltip } from "./tooltip";

// One field for every product (docs/COHESION.md §3, Phase 2), replacing five
// text inputs and four search boxes: one height scale (32px on a desktop,
// 44px on phones, where the text is 16px so iOS doesn't zoom; styles.css),
// a field (docs/RULES.md §7): a hairline border on paper, never a gray fill,
// which reads as disabled; hover deepens the border, and focus is the ring
// with a soft halo around it.

const FIELD_LOOK =
  "rounded-lg border border-hairline bg-bg text-sm text-fg placeholder:text-muted disabled:opacity-50 outline-hidden transition-[color,box-shadow,border-color] hover:border-hairline-strong focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 aria-invalid:border-error aria-invalid:ring-3 aria-invalid:ring-error/20";

const FIELD = `h-11 w-full min-w-0 ${FIELD_LOOK} md:h-8`;

/** A text field. Label it: a `<label>`, or `aria-label` when there's no room. */
function Input({
  className,
  type = "text",
  ...props
}: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(FIELD, "px-2.5", className)}
      {...props}
    />
  );
}

/**
 * A text area: the field's border, fill, type and focus, at the height its
 * `rows` give (a review, a note to a moderator). Label it like `Input`.
 */
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        `w-full min-w-0 px-2.5 py-2 leading-5 ${FIELD_LOOK}`,
        className,
      )}
      {...props}
    />
  );
}

/**
 * A search box: the magnifier, the field and, once there's text, Clear. The
 * box draws the focus ring, so the icon and Clear sit inside it.
 */
function SearchField({
  className,
  large = false,
  value,
  onClear,
  clearLabel = "Clear the search",
  hint,
  size = "regular",
  ...props
}: Omit<React.ComponentProps<"input">, "type" | "size"> & {
  /**
   * A page's one main thing (Reviews' search): the kit's largest control,
   * 36px with a page of words' 16px from a tablet up (docs/RULES.md §7), as
   * a `Button` at `lg`. A phone's field is 44px at 16px either way.
   */
  large?: boolean;
  /**
   * `band`: in a panel header's 48px band (`PanelSearchHeader`). On a phone
   * the box is 36px, for its ring to fit, and what you tap is still 44px.
   */
  size?: "regular" | "band";
  /** Shows Clear while there's text. Esc in the field is the caller's. */
  onClear?: () => void;
  clearLabel?: string;
  /** In Clear's place while the field is empty: its shortcut (`<Kbd>/</Kbd>`). */
  hint?: React.ReactNode;
}) {
  const hasText = typeof value === "string" && value !== "";
  return (
    <div
      data-slot="search-field"
      className={cn(
        FIELD,
        "flex items-center gap-2 pl-2.5 has-[input:focus-visible]:border-ring has-[input:focus-visible]:ring-3 has-[input:focus-visible]:ring-ring/30 has-disabled:opacity-50",
        large && "md:h-9 md:text-base",
        size === "band" && "max-md:h-9",
        className,
      )}
    >
      <Search size={16} aria-hidden="true" className="shrink-0 text-muted" />
      <input
        type="search"
        value={value}
        // A placeholder longer than a phone's field ends in "…", not mid-word.
        className={cn(
          "h-full min-w-0 flex-1 text-ellipsis bg-transparent outline-hidden placeholder:text-muted [&::-webkit-search-cancel-button]:hidden",
          size === "band" && "max-md:h-11",
        )}
        {...props}
      />
      {onClear && hasText ? (
        <WithTooltip label={clearLabel}>
          <button
            type="button"
            aria-label={clearLabel}
            onClick={onClear}
            className="flex size-11 shrink-0 items-center justify-center text-muted hover:text-fg md:size-7"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </WithTooltip>
      ) : hint ? (
        // A shortcut means nothing without a keyboard (QA S11: Plan's "/" on
        // a phone), so a touch screen, and a phone's layout whatever its
        // pointer (review round 10, as Problems' "Press 3" in round 7),
        // keep just the edge's spacer.
        <>
          <span className="flex shrink-0 items-center pr-2 max-md:hidden pointer-coarse:hidden">
            {hint}
          </span>
          <span className="hidden w-0.5 shrink-0 max-md:block pointer-coarse:block" />
        </>
      ) : (
        // Keeps the text clear of the right edge when there's no button.
        <span className="w-0.5 shrink-0" />
      )}
    </div>
  );
}

/**
 * The field's classes alone, for an input the kit's `Input` can't be (an
 * inline rename that takes `autoFocus` and its own key handling still can;
 * this is for one that must stay a bare element).
 */
const FIELD_CLASS = FIELD;

/**
 * A field that holds more than its text (Chat's composer: the reply it
 * answers over it, Send inside it): a container's 12px corner around 8px
 * controls in 4px of padding, the ring on the box. Its text area is
 * `FIELD_BOX_TEXT`.
 */
const FIELD_BOX =
  "rounded-xl border border-hairline bg-bg p-1 text-sm transition-[box-shadow,border-color] hover:border-hairline-strong has-[textarea:focus-visible]:border-ring has-[textarea:focus-visible]:ring-3 has-[textarea:focus-visible]:ring-ring/30";

const FIELD_BOX_TEXT =
  "field-sizing-content min-w-0 flex-1 resize-none bg-transparent text-fg outline-hidden placeholder:text-muted";

export { FIELD_BOX, FIELD_BOX_TEXT, FIELD_CLASS, Input, SearchField, Textarea };
