import { cn } from "cn";
import { Check, ChevronDown } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { RADIUS } from "./radius";
import { WithTooltip } from "./tooltip";

// One list row for every product (docs/COHESION.md §3, Phase 2; UX-REVIEW
// §2.4): hairline-separated rows on one grid, never boxes around them.
//
//   lead · primary and secondary · trail (meta) · action
//
// `lead` is a dot, a checkbox, a code or nothing; the row's children are the
// primary line (the identity: a code in `ident`, a name), with `secondary`
// muted at 14px under it; `trail` is right-aligned tabular facts; `action` is
// one small button. Hover is `bg-hover` (the caller's, when the row does
// something), and it stays while the row's own menu or popover is open:
// `hover:bg-hover menu-open:bg-hover-weak` (the variant is in styles.css;
// styles.css draws a row's hover at the weak strength, RULES C3). In a
// list with a `GlideFill`, the list's one gliding fill is the hover instead.
// The current row has the hover's own surface and a medium-weight primary
// line, never a darker fill or a product tint (docs/RULES.md, C3); a picked
// choice adds a check at its end.
// Groups get a `GroupHeader` band, never a card.

/**
 * A section's label in the workbench products' sidebars (Schedule, Chat,
 * Plan, Todo; docs/DESIGN.md §7.8): Rhea's sidebar group label, small
 * medium-weight words at 70% ink on the panel's own surface, no tint and
 * no rules. Space and the label carry the hierarchy, not bands. It keeps
 * the panel's background so a sticky label covers the rows that scroll
 * under it. 30px, 44px on phones (`--band-height`).
 */
export const SECTION_BAND =
  "flex h-(--band-height) shrink-0 items-center gap-2 bg-bg px-4 text-xs";

/**
 * The space under every row: 4px, so two filled rows (the selected one and
 * a hovered neighbour under the gliding fill) read as two, each with its
 * own corners, never one block (review round 4). A bottom margin only, so
 * the pitch is the same inside a list, across lists and in a flex column.
 */
export const ROW_GAP = "mb-1";

/** `ROW_GAP` in pixels, for a list that places its rows itself (a windowed one). */
export const ROW_GAP_PX = 4;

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
  density = "regular",
  align = "center",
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
  /** `compact`: one line, 28px; for long lists. */
  density?: "regular" | "compact";
  /** `start` for rows of two or more lines, so the columns share a top. */
  align?: "center" | "start";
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
  return (
    <Row
      {...(rest as ComponentProps<"div"> & ComponentProps<"li">)}
      data-state={state}
      // A gliding list's item (~/ui/glide): the fill goes to the row, not
      // to a button inside it.
      data-glide-item=""
      className={cn(
        // Rhea's item: no rules between rows. A row is inset 8px with 8px
        // of its own padding, so its words line up with the panel's 16px
        // gutter, and its hover and selected fills are rounded inside it at
        // the one item corner, 10px (docs/RULES.md, R2).
        "mx-2 flex gap-3 px-2",
        ROW_GAP,
        RADIUS.row,
        arrive
          ? "transition-[color,background-color,opacity,scale] duration-(--dur-base) ease-out starting:scale-98 starting:opacity-0"
          : "transition-colors",
        align === "start" ? "items-start" : "items-center",
        density === "compact" ? "min-h-7 py-1" : "py-2",
        state === "current"
          ? "bg-hover-weak"
          : state === "previewed"
            ? "bg-hover-weak"
            : undefined,
        className,
      )}
    >
      {lead !== undefined ? <div className="shrink-0">{lead}</div> : null}
      <div
        className={cn("min-w-0 flex-1", state === "current" && "font-medium")}
      >
        {children}
        {secondary !== undefined ? (
          <div className="emph-secondary mt-0.5 text-xs">{secondary}</div>
        ) : null}
      </div>
      {trail !== undefined ? (
        <div className="tnum shrink-0 text-right text-xs">{trail}</div>
      ) : null}
      {action !== undefined ? (
        <div className="flex w-14 shrink-0 justify-center">{action}</div>
      ) : null}
      {choice && state === "current" ? (
        <Check aria-hidden="true" className="size-4 shrink-0 self-center" />
      ) : null}
    </Row>
  );
}

/**
 * The tinted 30px bar over a group of rows (an instructor, a course, a day).
 * With `onToggle`, its left part collapses the group; `right` holds its own
 * controls (never inside the toggle). `sticky` pins it under a sticky
 * SectionHeader bar.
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
  /**
   * A group inside a section (the instructors under a course's Sections):
   * a step under the section's label, set off by its words and space, never
   * a rule: the one rule is between sections (docs/RULES.md, R-D). Without
   * it, the group is the section (Chat's courses, Plan's GenEd groups).
   */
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
      {/* A group inside a section is a step under the section's label
          (RULES T3): never heavier than what it sits in. */}
      <span
        className={cn(nested ? "emph-secondary" : "emph-heading", "truncate")}
      >
        {placed ? title(chevron) : title}
      </span>
      {/* The title keeps its room; the meta takes what's left and gives it
          up first (QA S8: "Farid Kinc…" beside a whole rating and GPA). */}
      {meta ? (
        <span className="emph-secondary tnum min-w-0 flex-1 truncate">
          {meta}
        </span>
      ) : null}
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
              rows' codes and a single instructor's line do: before them, it
              set a collapsible group's name 15px in from both (review
              round 11). */}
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
        <Heading className="flex min-w-0 flex-1 items-center gap-1.5 text-xs">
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
