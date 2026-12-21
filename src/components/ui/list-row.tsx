import { cn } from "cn";
import { Check, ChevronDown } from "lucide-react";
import { type ComponentProps, createContext, type ReactNode, use } from "react";
import { GLIDE_GROUP, GlideFill } from "./glide";
import { RADIUS } from "./radius";
import { ROW_GAP } from "./row-gap";
import { WithTooltip } from "./tooltip";

export { ROW_GAP, ROW_GAP_PX } from "./row-gap";

// The one row (docs/RULES.md §8):
//
//   lead · primary and secondary · trail (meta) · menu · action
//
// `lead` is a dot, a checkbox, a code or nothing; the children are the
// primary line, with `secondary` muted at 12px under it; `trail` is
// right-aligned tabular facts; `menu` is the row's ⋯, shown on hover and
// focus, and on touch unless tapping the row opens the same actions; `action`
// is the one control that always shows.
//
// A list is a `RowList`: it gives its rows the one gliding hover, and, where
// they run to two lines or more, hairlines between them (`divided`). The
// current row wears the hover's own fill and a medium primary line; a picked
// choice adds a check at its end.

/**
 * A section label's band (`SectionHeader` in ~/components/panel), and a
 * group's: on the panel's own surface, so a sticky one covers the rows that
 * scroll under it. 32px, 44px on phones (`--band-height`).
 */
export const SECTION_BAND =
  "flex h-(--band-height) shrink-0 items-center gap-2 bg-bg px-4 text-xs";

/**
 * On a row's one control (its button or link): it covers the row, so a
 * press lands wherever the fill shows, and focus on it draws the ring on the
 * row, the fill's own box and corners (styles.css `row-cover`). What else
 * can be pressed in the row sits above it (`relative z-10`).
 */
export const ROW_COVER = "row-cover";

/**
 * What shows while its row is in use (pointed at, holding the keyboard's
 * focus, or with its menu open), and always on touch. A row whose tap opens
 * the same actions leaves its ⋯ out on touch instead. The row is a
 * `group/row`, as `ListRow` is.
 */
export const ROW_REVEAL =
  "pointer-fine:opacity-0 pointer-fine:group-hover/row:opacity-100 pointer-fine:row-focus-visible:opacity-100 pointer-fine:group-data-menu-open/row:opacity-100 pointer-fine:row-popup-open:opacity-100";

/**
 * A row's fact at its right edge (a count, a semester's credits) that makes
 * room for the row's ⋯, a `ROW_ENTER` laid over the same edge: at rest the
 * fact is at the edge with no empty slot beside it; in use it slides left by
 * the button's 24px, readable the whole way, as the button slides in. Only
 * transforms and opacity, so nothing reflows and no neighbour moves. For a
 * fact with 24px free to its left; one without takes `ROW_YIELD_FADE`.
 */
export const ROW_YIELD =
  "pointer-fine:transition-[translate] pointer-fine:group-hover/row:-translate-x-6 pointer-fine:row-focus-visible:-translate-x-6 pointer-fine:group-data-menu-open/row:-translate-x-6 pointer-fine:row-popup-open:-translate-x-6";

/**
 * `ROW_YIELD` where the fact has something right beside it (a course's
 * grade, a name that may run its whole width), which a slide would cover:
 * it fades out in place as the ⋯ comes in.
 */
export const ROW_YIELD_FADE =
  "pointer-fine:transition-opacity pointer-fine:group-hover/row:opacity-0 pointer-fine:row-focus-visible:opacity-0 pointer-fine:group-data-menu-open/row:opacity-0 pointer-fine:row-popup-open:opacity-0";

/**
 * The ⋯ a `ROW_YIELD` makes room for: `ROW_REVEAL`, fading up as it slides
 * the last 4px in from the right edge.
 */
export const ROW_ENTER = `${ROW_REVEAL} pointer-fine:transition-[opacity,translate] pointer-fine:translate-x-1 pointer-fine:group-hover/row:translate-x-0 pointer-fine:row-focus-visible:translate-x-0 pointer-fine:group-data-menu-open/row:translate-x-0 pointer-fine:row-popup-open:translate-x-0`;

/**
 * A list of `ListRow`s: the one hover that follows the pointer from row to
 * row, the arrow keys between them, and, with `divided` (rows of two lines
 * or more), a hairline between each two, inset to the text's left edge.
 */
export function RowList({
  divided = false,
  inset = "row",
  edge = "panel",
  glide = true,
  as: List = "div",
  className,
  children,
  ...rest
}: Omit<ComponentProps<"div">, "children"> & {
  divided?: boolean;
  /**
   * Where a divider starts: at the row's words (`row`), or, for rows that
   * lead with a 32px tile (Settings' icons), past it and its gap, at the
   * words beside it (`tile`).
   */
  inset?: "row" | "tile";
  /**
   * Where the rows' words start: 16px in, on a panel's gutter (`panel`), or
   * on a page of words' column edge (`column`: the title's, as on Home,
   * Settings and Reviews), with their fill 8px past it on either side.
   */
  edge?: "panel" | "column";
  /**
   * False where the rows share an outer list's gliding fill (`GLIDE_GROUP`),
   * or aren't one thing to press (a review, with its own Report and Edit):
   * no fill of its own, so nothing lights up as though the whole row would
   * answer.
   */
  glide?: boolean;
  as?: "div" | "ul" | "ol";
  children: ReactNode;
}) {
  return (
    <List
      {...(rest as ComponentProps<"div"> &
        ComponentProps<"ul"> &
        ComponentProps<"ol">)}
      data-divided={divided ? "" : undefined}
      className={cn(
        glide && GLIDE_GROUP,
        // Each row's own 8px margin and 8px padding, taken back.
        edge === "column" && "-mx-4",
        // The row's 8px padding, the tile's 32px and the 12px gap.
        divided &&
          inset === "tile" &&
          "[--divider-start:calc(var(--spacing)*13)]",
        className,
      )}
    >
      {!glide ? null : List === "div" ? (
        <GlideFill />
      ) : (
        // The fill's parent is its group: a list may only hold items, so
        // its first one is the fill's, unseen by a screen reader.
        <li aria-hidden="true" className="contents">
          <GlideFill group="list" />
        </li>
      )}
      {children}
    </List>
  );
}

/** A row's size: `panel` (14 over 12) or `reading` (16 over 14). */
export type RowSizeName = "panel" | "reading";

/** A reading row's main line: the step a page of words' section titles sit over. */
export const READING_ROW_TEXT = "text-base";

const RowSizeContext = createContext<RowSizeName>("panel");

/**
 * The size of every `ListRow` inside, by where it is (docs/RULES.md §4): a
 * page of words (`ProductPage`'s text, wide and note columns) sets its rows
 * at the reading size, and a popup on it (a dialog, a popover, a sheet)
 * sets the panel's again, so a row takes its place's size wherever its
 * code lives (a seat watch in Settings or in Schedule's panel).
 */
export function RowSize({
  size,
  children,
}: {
  size: RowSizeName;
  children: ReactNode;
}) {
  return <RowSizeContext value={size}>{children}</RowSizeContext>;
}

/**
 * One row of any list. The rest of the props go to the row element (pointer
 * handlers, `data-*`, `aria-*`).
 */
export function ListRow({
  lead,
  children,
  secondary,
  trail,
  action,
  menu,
  density = "regular",
  size: sizeProp,
  align = "center",
  stack = false,
  state,
  choice = false,
  as: Row = "div",
  arrive = false,
  className,
  ...rest
}: Omit<ComponentProps<"div">, "children"> & {
  lead?: ReactNode;
  /** The primary line, or the whole body when it's more than two lines. */
  children: ReactNode;
  /** The muted 12px line under the primary one. */
  secondary?: ReactNode;
  /** Status or facts, right-aligned and tabular (the kit's "meta"). */
  trail?: ReactNode;
  /** One small button or a word, in a fixed-width column (`w-14`). */
  action?: ReactNode;
  /**
   * The row's other actions, a ⋯ button: shown on hover, on focus and while
   * its menu is open, and on touch, unless tapping the row opens the same
   * actions (leave it out there). Its room is always there, so
   * nothing moves as it shows.
   */
  menu?: ReactNode;
  /** `compact`: one line, 32px; for long lists. */
  density?: "regular" | "compact";
  /**
   * `reading`: a page of words' row (Home, Settings, Reviews): the main
   * line at 16/24, its facts at 14/20 right under it, so two lines and
   * their 8px over and under make 60px. `panel`: the dense size of a
   * workbench's lists, 14px over 12px. Left out, the row takes its
   * place's size (`RowSize`).
   */
  size?: RowSizeName;
  /** `start` for rows of two or more lines, so the columns share a top. */
  align?: "center" | "start";
  /**
   * On a phone, the trail goes under the words, at their edge: for a trail
   * that's a button with words, which a narrow row can't hold beside them.
   */
  stack?: boolean;
  /**
   * `current` is the selected row (the plan's own section, the open room);
   * `previewed` is what the calendar shows while you look.
   */
  state?: "current" | "previewed";
  /**
   * A choice you make (a section you placed), not a place you go (a room):
   * the current one gets a check at its end as well as its fill.
   */
  choice?: boolean;
  /** `li` inside a `ul`. */
  as?: "div" | "li";
  /**
   * Settles in from 98% as it arrives (docs/PRODUCT-MODEL.md §5): pass the
   * list's `useSettled()`, so the rows already there when the list first
   * draws stay still and only a row added after that plays.
   */
  arrive?: boolean;
}) {
  const placed = use(RowSizeContext);
  const size = sizeProp ?? placed;
  return (
    <Row
      {...(rest as ComponentProps<"div"> & ComponentProps<"li">)}
      data-state={state}
      data-row-size={size}
      // A gliding list's item (~/ui/glide): the fill goes to the row, not
      // to a button inside it.
      data-glide-item=""
      className={cn(
        // Inset 8px with 8px of its own padding, so its words line up with
        // the panel's 16px gutter.
        "group/row relative mx-2 flex gap-3 px-2",
        ROW_GAP,
        RADIUS.row,
        arrive
          ? "transition-[color,background-color,opacity,scale] duration-(--dur-base) ease-out starting:scale-98 starting:opacity-0"
          : "transition-colors",
        align === "start" ? "items-start" : "items-center",
        stack && "max-md:flex-wrap",
        density === "compact" ? "min-h-8 py-1" : "min-h-8 py-2",
        state && "bg-hover-weak",
        className,
      )}
    >
      {lead !== undefined ? <div className="shrink-0">{lead}</div> : null}
      <div
        className={cn(
          "min-w-0 flex-1",
          size === "reading" && READING_ROW_TEXT,
          state === "current" && "font-medium",
        )}
      >
        {children}
        {secondary !== undefined ? (
          <div
            className={cn(
              "emph-secondary",
              size === "reading" ? "text-sm" : "mt-0.5 text-xs",
            )}
          >
            {secondary}
          </div>
        ) : null}
      </div>
      {trail !== undefined ? (
        <div
          className={cn(
            "tnum shrink-0 text-right",
            size === "reading" ? "text-sm leading-6" : "text-xs leading-5",
            stack && "max-md:basis-full max-md:text-left md:self-center",
          )}
        >
          {trail}
        </div>
      ) : null}
      {menu !== undefined ? (
        <div className={cn("-my-1 -mr-1 flex shrink-0", ROW_REVEAL)}>
          {menu}
        </div>
      ) : null}
      {action !== undefined ? (
        <div className="-mr-1.5 flex w-14 shrink-0 justify-end">{action}</div>
      ) : null}
      {choice && state === "current" ? (
        <Check aria-hidden="true" className="size-4 shrink-0 self-center" />
      ) : null}
    </Row>
  );
}

/**
 * A group's name over its rows (an instructor, a course, a day), a row's
 * primary line in size. With `onToggle`, its left part collapses the group;
 * `right` holds its own controls (never inside the toggle). `sticky` pins it
 * under a sticky SectionHeader.
 */
export function GroupHeader({
  open,
  onToggle,
  toggleLabel,
  title,
  meta,
  right,
  sticky = false,
  headingLevel,
  nested = false,
  className,
}: {
  /**
   * The group's words. A function places a collapsible group's chevron
   * itself: right after a name whose facts sit beside or under it
   * (course details' instructors), never after the facts.
   */
  title: ReactNode | ((chevron: ReactNode) => ReactNode);
  /** Muted facts after the title: "★ 4.2 (61) · GPA 3.10". */
  meta?: ReactNode;
  right?: ReactNode;
  sticky?: boolean;
  /** A plain group's heading level, when it heads a part of the page. */
  headingLevel?: 2 | 3 | 4;
  /** A group inside a section (the instructors under a course's Sections). */
  nested?: boolean;
  className?: string;
} & (
  | {
      open: boolean;
      onToggle: () => void;
      /** The toggle's tooltip: "Hide Grace Kowalczyk's sections". */
      toggleLabel: string;
    }
  | { open?: never; onToggle?: never; toggleLabel?: never }
)) {
  const chevron = onToggle ? (
    <ChevronDown
      size={13}
      aria-hidden="true"
      data-group-chevron=""
      className={cn(
        "shrink-0 text-muted transition-transform duration-(--dur-slow) ease-out",
        !open && "-rotate-90",
      )}
    />
  ) : null;
  const placed = typeof title === "function";
  const label = (
    <>
      <span
        className={cn(
          nested ? "emph-label" : "emph-heading",
          "truncate text-sm",
        )}
      >
        {placed ? title(chevron) : title}
      </span>
      {/* The title keeps its room; the meta gives its up first. */}
      {meta ? <span className="emph-meta min-w-0 truncate">{meta}</span> : null}
    </>
  );
  const Heading = headingLevel ? (`h${headingLevel}` as const) : "div";
  return (
    <div
      // A label, not an item: a gliding fill never stops on it.
      data-glide-skip=""
      className={cn(
        SECTION_BAND,
        "text-muted",
        // Under a sticky section band.
        sticky && "sticky top-(--band-height) z-10",
        className,
      )}
    >
      {onToggle ? (
        <WithTooltip label={toggleLabel}>
          {/* The chevron after the words, so the name starts where its
              rows do. */}
          <button
            type="button"
            aria-expanded={open}
            data-group-toggle=""
            onClick={onToggle}
            className="flex h-full min-w-0 flex-1 items-center gap-1.5 text-left"
          >
            {label}
            {placed ? null : chevron}
          </button>
        </WithTooltip>
      ) : (
        <Heading className="flex min-w-0 flex-1 items-center gap-1.5">
          {label}
        </Heading>
      )}
      {right ? (
        <div className="flex shrink-0 items-center gap-2 text-muted text-xs">
          {right}
        </div>
      ) : null}
    </div>
  );
}
