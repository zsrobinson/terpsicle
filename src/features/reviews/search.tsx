import { Search as SearchIcon } from "lucide-react";
import { type Ref, useCallback, useEffect, useRef, useState } from "react";
import { lazySurface } from "~/components/lazy-surface";
import { useShownPath } from "~/features/site/missing";
import { useIsMobile } from "~/hooks/use-media-query";
import { lazyComponent } from "~/lib/lazy-component";
import { searchKeyWords, useSearchKey } from "~/lib/shortcuts";
import { Button } from "~/ui/button";
import { SearchField } from "~/ui/input";
import { WithTooltip } from "~/ui/tooltip";
import {
  SEARCH_LABEL,
  SEARCH_TIP,
  type SearchBoxProps,
  searchPlaceholder,
} from "./search-words";
import { isReviewsDemo } from "./site";

// Reviews' search, as the page draws it (owner, 2026-09-29: results "above
// the page, like how you'd expect an autocomplete box"). The autocomplete
// itself (./search-box.tsx, Base UI's) and a phone's sheet load after the
// page, not with it: Reviews' pages are read from a search engine first, and
// most visits never search. Until then a stand-in box, the same to the eye,
// takes what's typed and hands it, and the focus, to the real one.

/** The same field, drawn at once: what the server's HTML has. */
function StandIn(
  props: SearchBoxProps & {
    onType: (text: string) => void;
    onFocused: (focused: boolean) => void;
  },
) {
  const { variant, initialQuery = "", placeholder, inputRef } = props;
  const phone = useIsMobile();
  const field = (
    <SearchField
      ref={inputRef}
      aria-label={SEARCH_LABEL}
      placeholder={placeholder ?? searchPlaceholder(variant, phone)}
      value={initialQuery}
      onChange={(e) => props.onType(e.target.value)}
      onFocus={() => props.onFocused(true)}
      onBlur={() => props.onFocused(false)}
      autoComplete="off"
      spellCheck={false}
      // A page's search is its one main thing, ours or the thin page's.
      large={variant === "page"}
    />
  );
  const tip = SEARCH_TIP[variant];
  return (
    <div className={variant === "bar" ? "w-72 max-w-full" : ""}>
      {tip ? (
        <WithTooltip
          label={tip}
          shortcut={searchKeyWords()}
          side={variant === "bar" ? "bottom" : undefined}
        >
          {field}
        </WithTooltip>
      ) : (
        field
      )}
    </div>
  );
}

const Box = lazyComponent(
  () => import("./search-box").then((m) => m.SearchBox),
  StandIn,
  { Loading: StandIn },
);

/** The demo's: its data loads with it, so only the demo's pages do. */
const DemoBox = lazyComponent(
  () => import("./demo/search-box").then((m) => m.DemoSearchBox),
  StandIn,
  { Loading: StandIn },
);

/** Points `ref` at `el`, as React would. */
function assign<T>(ref: Ref<T> | undefined, el: T | null) {
  if (typeof ref === "function") ref(el);
  else if (ref) ref.current = el;
}

/**
 * Reviews' search box: the big one on /reviews, the bar's elsewhere. ⌘K
 * focuses it (docs/PRODUCT-MODEL.md §2.4).
 */
export function ReviewsSearch(props: SearchBoxProps) {
  const [typed, setTyped] = useState(props.initialQuery ?? "");
  const [focused, setFocused] = useState(false);
  // By the address: the bar is above every page, so no context reaches it.
  const Field = isReviewsDemo(useShownPath()) ? DemoBox : Box;
  // After the page is up, not with it.
  useEffect(() => {
    void Field.preload();
  }, [Field]);
  const box = useRef<HTMLInputElement | null>(null);
  const given = props.inputRef;
  const inputRef = useCallback(
    (el: HTMLInputElement | null) => {
      box.current = el;
      assign(given, el);
    },
    [given],
  );
  // A sheet's box is the sheet's point: it has the focus already.
  useSearchKey(() => {
    const field = box.current;
    // Hidden (the bar's box below md, where the phone's sheet has the key).
    if (!field || field.offsetParent === null) return false;
    field.focus();
    field.select();
    return true;
  }, props.variant !== "sheet");
  return (
    <Field
      {...props}
      inputRef={inputRef}
      initialQuery={typed}
      autoFocus={focused}
      onType={setTyped}
      onFocused={setFocused}
    />
  );
}

/**
 * The family bar's search on Reviews' pages past the front door: the small
 * box from `md`. (A phone has `PhoneSearchButton` instead; CSS picks, so the
 * server's HTML is right on either.)
 */
export function BarSearch() {
  return (
    <div className="max-md:hidden">
      <ReviewsSearch variant="bar" />
    </div>
  );
}

const SearchSheet = lazySurface(
  () => import("./search-sheet").then((m) => m.SearchSheet),
  "Search",
);

/** A phone's way in: the magnifier, then the search in a sheet. */
export function PhoneSearchButton() {
  const [open, setOpen] = useState(false);
  // The sheet's code comes with the first press (or a finger on the way).
  const [wanted, setWanted] = useState(false);
  // ⌘K from a phone's keyboard opens the sheet, whose box takes the focus.
  // From `md` the bar's box has the key instead.
  const phone = useIsMobile();
  useSearchKey(() => {
    if (open) return false;
    setWanted(true);
    setOpen(true);
    return true;
  }, phone);
  return (
    <div className="md:hidden">
      <WithTooltip
        label={SEARCH_TIP.bar ?? SEARCH_LABEL}
        shortcut={searchKeyWords()}
      >
        <Button
          variant="ghost"
          size="icon"
          aria-label="Search reviews"
          onPointerDown={() => void SearchSheet.preload()}
          onClick={() => {
            setWanted(true);
            setOpen(true);
          }}
        >
          <SearchIcon aria-hidden="true" />
        </Button>
      </WithTooltip>
      {wanted ? <SearchSheet open={open} onOpenChange={setOpen} /> : null}
    </div>
  );
}
