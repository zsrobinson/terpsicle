import { cn } from "cn";
import {
  type ComponentProps,
  Fragment,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  useEffect,
  useRef,
  useState,
} from "react";
import { isFiltering, type SearchFilters } from "~/core/search/filters";
import {
  type FilterToken,
  filterTokenName,
  hasFilterToken,
  takeFilterToken,
  withFilterToken,
  withoutFilterToken,
  withoutLastChip,
} from "~/core/search/tokens";
import type { WildcardSearchInfo } from "~/core/search/wildcards";
import { PhraseLine } from "~/ui/phrase-line";
import { SearchField } from "./input";
import { Kbd } from "./kbd";
import { ListRow } from "./list-row";
import { WithTooltip } from "./tooltip";

// One course search box and one result row for every product (owner,
// 2026-09-28: "familiarity carries over"): Schedule's Search, Plan's Search
// and Generate's course field. The words people type mean the same
// everywhere (~/core/search/tokens), and so do the keys:
//
//   ↓ ↑     move through the results (they stop at the ends)
//   Enter   a filter token at the end becomes its chip; otherwise it acts on
//           the highlighted result, or the top one
//   Space   after a filter token ("DSNS "), it becomes its chip
//   ⌫       in an empty box, takes the last chip off (the newest typed one
//           first)
//   Esc     clears the box; in an empty one, it's the page's (leave, go back)

export type FilterTokenSupport = {
  /** The departments and GenEd codes the product knows. */
  readonly info: WildcardSearchInfo;
  readonly filters: SearchFilters;
  /** A typed token turned a chip on or off: which kind, when it knows. */
  readonly onFiltersChange: (
    next: SearchFilters,
    kind: FilterToken["kind"] | null,
  ) => void;
};

/** How the box explains itself, in its tooltip. */
export const COURSE_SEARCH_TIP = {
  withInstructors:
    "Search by course code, title or instructor. CMSC4XX lists a level; a GenEd like DSNS, 400s or 3cr becomes a filter",
  withoutInstructors:
    "Search by course code or title. CMSC4XX lists a level; a GenEd like DSNS, 400s or 3cr becomes a filter",
} as const;

/**
 * The row Enter takes: the highlighted one, else the first. A list that marks
 * a row marks this one, so the mark never says another than Enter does.
 */
export function enterRow(active: number, count: number): number {
  return active >= 0 && active < count ? active : 0;
}

export function CourseSearchField({
  query,
  onQueryChange,
  tokens,
  count,
  pending = false,
  active,
  onActiveChange,
  onPick,
  label = "Search courses",
  placeholder,
  tooltip,
  shortcut,
  combobox,
  inputRef,
  size,
  className,
  onBlur,
  ...rest
}: Omit<
  ComponentProps<"input">,
  "value" | "onChange" | "onKeyDown" | "ref" | "role" | "size"
> & {
  /** As `SearchField`'s: `band` in a panel's header. */
  size?: ComponentProps<typeof SearchField>["size"];
  query: string;
  onQueryChange: (next: string) => void;
  /** Filter tokens become chips (a product with filter chips). */
  tokens?: FilterTokenSupport;
  /** How many results there are to move through. */
  count: number;
  /**
   * The results are still the last query's (a list that follows the box in a
   * deferred render), or on their way: the arrows and Enter wait for this
   * one's, so they never take a row the words in the box didn't find.
   */
  pending?: boolean;
  /** The highlighted result; -1 for none. */
  active: number;
  onActiveChange: (index: number) => void;
  /** Enter on a result: the highlighted one, or the top one. */
  onPick: (index: number) => void;
  label?: string;
  placeholder: string;
  tooltip?: string;
  /**
   * The page's key for the box (`/`), drawn inside it with its own tooltip.
   * `field` is the key the box's tooltip shows instead, where the product
   * has one for its search from anywhere (⌘K); else it shows `key`.
   */
  shortcut?: { key: string; label: string; field?: string };
  /**
   * The results are a listbox of options: the box is its combobox. Rows
   * with their own buttons (Plan's Add) can't be options, so their box says
   * which row is highlighted aloud instead.
   */
  combobox?: { listId: string; optionId: (index: number) => string };
  inputRef?: Ref<HTMLInputElement>;
}) {
  const own = useRef<HTMLInputElement | null>(null);
  const typed = useRef<FilterToken[]>([]);
  const [said, setSaid] = useState("");

  // Arrows and Enter on results that hadn't caught up: they count from the
  // top of the ones on their way, once those are in, so neither ever means a
  // row of the last list. Another letter, or leaving the box, drops them.
  // When nothing matches, they end there: the list says so, and Enter on it
  // does nothing either way.
  const held = useRef<{ query: string; at: number; enter: boolean } | null>(
    null,
  );
  useEffect(() => {
    const keys = held.current;
    if (!keys) return;
    if (keys.query !== query) held.current = null;
    else if (!pending) {
      held.current = null;
      if (count === 0) return;
      const at = Math.min(count - 1, keys.at);
      if (keys.enter) onPick(enterRow(at, count));
      else if (at !== active) onActiveChange(at);
    }
  });

  const applyToken = (token: FilterToken) => {
    if (!tokens) return;
    typed.current = [...typed.current, token];
    tokens.onFiltersChange(withFilterToken(tokens.filters, token), token.kind);
    setSaid(`${filterTokenName(token)} filter on`);
  };

  /** Takes a token off the end of `text`; true when it did. */
  const take = (text: string): boolean => {
    if (!tokens) return false;
    const found = takeFilterToken(text, tokens.info);
    if (!found) return false;
    onQueryChange(found.text);
    applyToken(found.token);
    return true;
  };

  /** Backspace in an empty box: the newest typed chip, else the line's last. */
  const dropChip = () => {
    if (!tokens || !isFiltering(tokens.filters)) return false;
    let stack = typed.current;
    while (stack.length > 0) {
      const last = stack[stack.length - 1];
      stack = stack.slice(0, -1);
      if (last && hasFilterToken(tokens.filters, last)) {
        typed.current = stack;
        tokens.onFiltersChange(
          withoutFilterToken(tokens.filters, last),
          last.kind,
        );
        setSaid(`${filterTokenName(last)} filter off`);
        return true;
      }
    }
    typed.current = [];
    tokens.onFiltersChange(withoutLastChip(tokens.filters), null);
    setSaid("Filter off");
    return true;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp": {
        const step = (at: number) =>
          event.key === "ArrowDown" ? at + 1 : Math.max(0, at - 1);
        if (pending) {
          event.preventDefault();
          const keys = held.current ?? { query, at: active, enter: false };
          if (!keys.enter) held.current = { ...keys, at: step(keys.at) };
          return;
        }
        if (count === 0) return;
        event.preventDefault();
        onActiveChange(Math.min(count - 1, step(active)));
        return;
      }
      case "Enter": {
        if (take(query)) {
          event.preventDefault();
          return;
        }
        if (pending) {
          event.preventDefault();
          held.current = {
            ...(held.current ?? { query, at: active }),
            enter: true,
          };
          return;
        }
        if (count === 0) return;
        event.preventDefault();
        onPick(enterRow(active, count));
        return;
      }
      case "Escape": {
        if (query === "") return;
        // Clear the box first; the next Esc is the page's.
        event.preventDefault();
        event.stopPropagation();
        onQueryChange("");
        return;
      }
      case "Backspace": {
        if (query !== "" || event.currentTarget.selectionStart !== 0) return;
        if (dropChip()) event.preventDefault();
        return;
      }
    }
  };

  const field = (
    <SearchField
      {...rest}
      size={size}
      ref={(el: HTMLInputElement | null) => {
        own.current = el;
        if (typeof inputRef === "function") inputRef(el);
        else if (inputRef) inputRef.current = el;
      }}
      role={combobox ? "combobox" : undefined}
      aria-expanded={combobox ? count > 0 : undefined}
      aria-controls={combobox?.listId}
      aria-autocomplete={combobox ? "list" : undefined}
      aria-activedescendant={
        combobox && active >= 0 && active < count
          ? combobox.optionId(active)
          : undefined
      }
      aria-label={label}
      placeholder={placeholder}
      // Course codes aren't words: no red squiggles or autocorrect.
      spellCheck={false}
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="off"
      value={query}
      onChange={(e) => {
        const next = e.target.value;
        // Space after a token: it becomes its chip.
        if (/\s$/.test(next) && take(next)) return;
        onQueryChange(next);
      }}
      onKeyDown={onKeyDown}
      onBlur={(event) => {
        held.current = null;
        onBlur?.(event);
      }}
      onClear={() => {
        onQueryChange("");
        own.current?.focus();
      }}
      className={className}
      hint={
        shortcut ? (
          <WithTooltip label={shortcut.label} shortcut={shortcut.key}>
            <span>
              <Kbd>{shortcut.key}</Kbd>
            </span>
          </WithTooltip>
        ) : undefined
      }
    />
  );
  return (
    <>
      {/* Above the field, so it never covers the filters or results. */}
      <WithTooltip
        label={tooltip ?? ""}
        disabled={!tooltip}
        shortcut={shortcut?.field ?? shortcut?.key}
        side="top"
      >
        {field}
      </WithTooltip>
      <SaidAloud>{said}</SaidAloud>
    </>
  );
}

/**
 * What a search says to a screen reader as it changes. It's on the page once
 * the search has been shown, not before: a tool is drawn ahead, hidden, with
 * none of its effects run, and a sheet that hides the page behind it leaves
 * whatever holds a live region (a phone's whole drawer).
 */
export function SaidAloud({ children }: { children: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => setShown(true), []);
  if (!shown) return null;
  return (
    <p className="sr-only" aria-live="polite" aria-atomic="true">
      {children}
    </p>
  );
}

/** "3 cr", "1–4 cr". */
export function creditsLabel(min: number, max: number): string {
  return min === max ? `${min} cr` : `${min}–${max} cr`;
}

/**
 * One course in any product's results: its code in a column of its own, its
 * title beside it, and under the title what that product knows about it
 * (`meta`: sections and fit in Schedule) after its credits and GenEds.
 * `compact` is one line, for a suggestion list. The rest of the props go to
 * the kit's `ListRow`.
 */
export function CourseResultRow({
  code,
  title,
  credits,
  genEds = [],
  note,
  meta,
  warning,
  density = "regular",
  children,
  className,
  ...rest
}: Omit<ComponentProps<typeof ListRow>, "children" | "density"> & {
  code: string;
  title: string;
  credits?: { readonly min: number; readonly max: number };
  genEds?: readonly string[];
  /** First on the meta line: "In Fall 2026", "★ 4.6". */
  note?: ReactNode;
  /** The meta line's last phrases, muted; a list in it wraps as one. */
  meta?: ReactNode | readonly (ReactNode | readonly ReactNode[])[];
  /**
   * What's in the way of taking it ("Overlaps STAT400"), on a line of its
   * own under the meta line, so it starts with a capital at every width.
   * In its own color and with its icon (`FitProblem`).
   */
  warning?: ReactNode;
  density?: "regular" | "compact";
  /** Replaces the lines: a row that wraps them in its own button. */
  children?: (lines: ReactNode) => ReactNode;
}) {
  const phrases = [
    note,
    credits ? creditsLabel(credits.min, credits.max) : null,
    genEds.length > 0 ? (
      <span key="gen-eds">
        {genEds.slice(0, 3).map((code, i) => (
          <Fragment key={code}>
            {i > 0 ? ", " : null}
            <span className="ident">{code}</span>
          </Fragment>
        ))}
      </span>
    ) : null,
    ...(Array.isArray(meta) ? meta : [meta]),
  ].filter((phrase) => phrase !== null && phrase !== undefined);
  const lines =
    density === "compact" ? (
      // As the regular row below: the code over the title where there's
      // no room for both on a line.
      <span className="block @container/result">
        <span className="flex min-w-0 items-baseline gap-2 text-sm @max-[10rem]/result:flex-col @max-[10rem]/result:gap-0">
          <span className="ident shrink-0 font-medium">{code}</span>
          <span className="min-w-0 text-muted">{title}</span>
          {meta ? (
            <span className="ml-auto shrink-0 text-muted text-xs @max-[10rem]/result:ml-0">
              {meta}
            </span>
          ) : null}
        </span>
      </span>
    ) : (
      // A container, so a row with too little room for its code beside its
      // title (a phone with large text) puts the code over it instead, and
      // lets a phrase wrap: the title isn't a letter wide, and no words are
      // cut. In rem, so normal text never gets there.
      <span className="block @container/result">
        <span className="flex min-w-0 gap-3 text-sm @max-[10rem]/result:flex-col @max-[10rem]/result:gap-0">
          {/* Room for the longest code ("CMSC250H"), so titles share an edge. */}
          <span className="ident w-17 shrink-0 font-medium">{code}</span>
          <span className="min-w-0 flex-1">
            {/* Whole, on as many lines as it takes. */}
            <span data-result-title="" className="block text-pretty">
              {title}
            </span>
            {phrases.length > 0 ? (
              <span className="tnum mt-0.5 block overflow-hidden text-muted text-xs @max-[10rem]/result:[&_[data-phrase]]:whitespace-normal">
                <PhraseLine phrases={phrases} />
              </span>
            ) : null}
            {warning ? <span className="block text-xs">{warning}</span> : null}
          </span>
        </span>
      </span>
    );
  return (
    <ListRow
      {...rest}
      density={density}
      className={cn(density === "compact" && "px-2", className)}
    >
      {children ? children(lines) : lines}
    </ListRow>
  );
}

/**
 * Centered in the panel; on a phone near the top, clear of the keyboard the
 * field brings up, so the drawer's growing under it moves nothing.
 */
export const SEARCH_EMPTY_PLACE = "px-4 pb-8 max-md:mt-6 max-md:mb-auto";
