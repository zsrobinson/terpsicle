import { cn } from "cn";
import {
  Armchair,
  CalendarCheck,
  ChartNoAxesColumnIncreasing,
  ChevronDown,
  GraduationCap,
  Hash,
  SlidersHorizontal,
} from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { GEN_ED_LABELS, type GenEdCode } from "~/core/schema";
import {
  CREDIT_OPTIONS,
  LEVEL_OPTIONS,
  type SearchFilters,
} from "~/core/search/filters";
import type { FilterToken } from "~/core/search/tokens";
import {
  ActionMenu,
  ActionMenuCheckboxItem,
  ActionMenuGroup,
  usePhoneMenus,
} from "./action-menu";
import { CHIP_COLUMN, CHIP_ROWS, Chip, chipClass } from "./chip";
import { WithTooltip } from "./tooltip";

// One line of chips under any course search box (SPEC §3.5): dropdowns and
// toggles, the kit's chips (./chip), selected while they're narrowing the
// results. A product shows the ones its data can answer: Plan has no
// sections, so no Fits my schedule or Open seats. Each has its own icon,
// which its check takes the place of while it's on. A pick-many chip says
// what it picked in place of its label ("400s", "300s, 400s", "3 levels";
// the owner, review round 11: "Level" alone said nothing of the pick, and
// the summary line under the chips that named them only repeated them), so
// a chip holds no room for words it isn't showing (docs/RULES.md).

export type FilterName =
  | "gen-eds"
  | "credits"
  | "fits"
  | "open-seats"
  | "level";

export const ALL_FILTERS: readonly FilterName[] = [
  "fits",
  "gen-eds",
  "credits",
  "open-seats",
  "level",
];

/** The chip a typed filter token fills. */
export const TOKEN_CHIP: Record<FilterToken["kind"], FilterName> = {
  "gen-ed": "gen-eds",
  credits: "credits",
  level: "level",
};

const GEN_EDS = Object.keys(GEN_ED_LABELS) as GenEdCode[];

function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value)
    ? list.filter((v) => v !== value)
    : [...list, value];
}

/** What's picked, in words: "Open seats", "3 credits", "400s". */
export function filterWords(
  filters: SearchFilters,
  names: readonly FilterName[],
): string[] {
  const credits = CREDIT_OPTIONS.filter((n) => filters.credits.includes(n));
  return [
    names.includes("open-seats") && filters.openSeats ? "Open seats" : null,
    names.includes("credits") && credits.length > 0
      ? creditChipWords(credits.map(creditWords))
      : null,
    names.includes("level") && filters.levels.length > 0
      ? LEVEL_OPTIONS.filter((n) => filters.levels.includes(n))
          .map(levelWords)
          .join(", ")
      : null,
  ].filter((words) => words !== null);
}

export function FilterChips({
  filters,
  onChange,
  show = ALL_FILTERS,
  more = NONE,
  onMenuOpenChange,
  found = null,
}: {
  filters: SearchFilters;
  /** A chip changed: the new filters, and which chip. */
  onChange: (next: SearchFilters, name: FilterName) => void;
  show?: readonly FilterName[];
  /**
   * Filters kept in one menu at the row's end, so the row is one line in a
   * narrow panel: any of open seats, credits and level.
   */
  more?: readonly FilterName[];
  /**
   * A chip's menu opened or closed: what's under the chips holds its
   * layout while one is open (docs/RULES.md).
   */
  onMenuOpenChange?: (open: boolean) => void;
  /**
   * How many courses these filters leave, for a phone's sheet to say on the
   * way back to them; null while there's no list to count.
   */
  found?: number | null;
}) {
  const done =
    found === null
      ? "Done"
      : `Show ${found} ${found === 1 ? "course" : "courses"}`;
  const change = (name: FilterName, next: SearchFilters) =>
    onChange(next, name);
  return (
    // Under the search bar, wrapping onto a second line where they don't
    // fit (the 360px sidebar): every chip keeps its "on" width (RULES §1),
    // so a toggle never rewraps the row or moves what's under it. Never a
    // sideways scroll, which hid the last chip behind a fade.
    <div
      data-testid="search-filters"
      className={cn("flex flex-wrap items-center gap-x-1", CHIP_ROWS)}
    >
      {show.includes("fits") ? (
        <ToggleChip
          // Its whole name on the chip (the owner, round 7: "Fits my schedule").
          label="Fits my schedule"
          narrow="Fits"
          icon={<CalendarCheck />}
          tooltip="Only courses with a section that fits your classes, blocks and travel time"
          on={filters.fitsMyPlan}
          onToggle={() =>
            change("fits", { ...filters, fitsMyPlan: !filters.fitsMyPlan })
          }
        />
      ) : null}
      {show.includes("gen-eds") ? (
        <MultiChip
          label="Gen-eds"
          icon={<GraduationCap />}
          tooltip="Only courses that count for these GenEds. Typing one, like DSNS, picks it too"
          picked={filters.genEds}
          many="gen-eds"
          options={GEN_EDS.map((code) => ({
            value: code,
            label: (
              <span className="flex min-w-0 items-baseline gap-2">
                <span className="ident text-xs">{code}</span>
                <span className="truncate text-muted">
                  {GEN_ED_LABELS[code]}
                </span>
              </span>
            ),
          }))}
          onToggle={(code) =>
            change("gen-eds", {
              ...filters,
              genEds: toggle(filters.genEds, code),
            })
          }
          heading="Counts for all of"
          done={done}
          onOpenChange={onMenuOpenChange}
        />
      ) : null}
      {show.includes("credits") ? (
        <MultiChip
          label="Credits"
          icon={<Hash />}
          tooltip="Only courses worth these credits. Typing 3cr picks one too"
          picked={filters.credits}
          format={creditWords}
          shown={creditChipWords}
          many="credit counts"
          options={CREDIT_OPTIONS.map((n) => ({
            value: n,
            label: creditOptionWords(n),
            chip: creditWords(n),
          }))}
          done={done}
          onToggle={(n) =>
            change("credits", {
              ...filters,
              credits: toggle(filters.credits, n),
            })
          }
          onOpenChange={onMenuOpenChange}
        />
      ) : null}
      {show.includes("open-seats") ? (
        <ToggleChip
          label="Open seats"
          shown="Open"
          icon={<Armchair />}
          tooltip="Only courses with a section that has a seat open"
          on={filters.openSeats}
          onToggle={() =>
            change("open-seats", {
              ...filters,
              openSeats: !filters.openSeats,
            })
          }
        />
      ) : null}
      {show.includes("level") ? (
        <MultiChip
          label="Level"
          icon={<ChartNoAxesColumnIncreasing />}
          tooltip="Only courses at these levels. Typing 400s picks one too"
          picked={filters.levels}
          format={levelWords}
          many="levels"
          options={LEVEL_OPTIONS.map((n) => ({
            value: n,
            label: `${n}-level`,
            chip: levelWords(n),
          }))}
          done={done}
          onToggle={(n) =>
            change("level", { ...filters, levels: toggle(filters.levels, n) })
          }
          onOpenChange={onMenuOpenChange}
        />
      ) : null}
      {more.length > 0 ? (
        <MoreFilters
          filters={filters}
          names={more}
          done={done}
          onChange={change}
          onOpenChange={onMenuOpenChange}
        />
      ) : null}
    </div>
  );
}

const NONE: readonly FilterName[] = [];

/** The filters that don't get a chip of their own, in one menu; its chip counts what's on. */
function MoreFilters({
  filters,
  names,
  done,
  onChange,
  onOpenChange,
}: {
  filters: SearchFilters;
  names: readonly FilterName[];
  done: string;
  onChange: (name: FilterName, next: SearchFilters) => void;
  onOpenChange?: (open: boolean) => void;
}) {
  const on = filterWords(filters, names);
  return (
    <ActionMenu
      title="Filters"
      tooltip="More filters"
      align="end"
      className="min-w-[200px]"
      done={done}
      onOpenChange={onOpenChange}
      trigger={
        <button
          type="button"
          data-chip=""
          aria-label={on.length > 0 ? `Filters: ${on.join(", ")}` : "Filters"}
          className={cn(
            chipClass(on.length > 0, true),
            "ml-auto px-1.5",
            on.length > 0 && "pr-2",
          )}
        >
          <SlidersHorizontal aria-hidden="true" />
          {on.length > 0 ? <span className="tnum">{on.length}</span> : null}
        </button>
      }
    >
      {names.includes("open-seats") ? (
        <ActionMenuCheckboxItem
          checked={filters.openSeats}
          onCheckedChange={() =>
            onChange("open-seats", {
              ...filters,
              openSeats: !filters.openSeats,
            })
          }
        >
          Open seats
        </ActionMenuCheckboxItem>
      ) : null}
      {names.includes("credits") ? (
        <Picks
          heading="Credits"
          options={CREDIT_OPTIONS.map((n) => ({
            value: n,
            label: creditOptionWords(n),
            chip: creditWords(n),
          }))}
          picked={filters.credits}
          onToggle={(n) =>
            onChange("credits", {
              ...filters,
              credits: toggle(filters.credits, n),
            })
          }
        />
      ) : null}
      {names.includes("level") ? (
        <Picks
          heading="Level"
          options={LEVEL_OPTIONS.map((n) => ({
            value: n,
            label: `${n}-level`,
            chip: levelWords(n),
          }))}
          picked={filters.levels}
          onToggle={(n) =>
            onChange("level", { ...filters, levels: toggle(filters.levels, n) })
          }
        />
      ) : null}
    </ActionMenu>
  );
}

interface PickOption<T> {
  value: T;
  label: ReactNode;
  /** Its words on a chip, where they're short enough for one ("3", "400s"). */
  chip?: string;
}

/**
 * What a pick-many filter offers: rows with a check in a desktop's menu, and
 * in a phone's sheet chips in columns where the words are short, so credits
 * and levels are in one thumb's reach rather than a list to scroll.
 */
function Picks<T extends string | number>({
  heading,
  options,
  picked,
  onToggle,
}: {
  heading?: string;
  options: readonly PickOption<T>[];
  picked: readonly T[];
  onToggle: (value: T) => void;
}) {
  const phone = usePhoneMenus();
  if (!phone || options.some((o) => o.chip === undefined))
    return (
      <ActionMenuGroup label={heading}>
        {options.map((o) => (
          <ActionMenuCheckboxItem
            key={String(o.value)}
            checked={picked.includes(o.value)}
            onCheckedChange={() => onToggle(o.value)}
          >
            {o.label}
          </ActionMenuCheckboxItem>
        ))}
      </ActionMenuGroup>
    );
  return (
    <ActionMenuGroup label={heading}>
      <div
        className={cn(
          "grid gap-x-2 px-4 py-1.5",
          CHIP_ROWS,
          options.length > 5 ? "grid-cols-4" : "grid-cols-5",
        )}
      >
        {options.map((o) => {
          const on = picked.includes(o.value);
          return (
            <Chip
              key={String(o.value)}
              role="menuitemcheckbox"
              on={on}
              aria-checked={on}
              className={CHIP_COLUMN}
              onClick={() => onToggle(o.value)}
            >
              {/* Its words in full to a screen reader: "3 credits". */}
              <span aria-hidden="true">{o.chip}</span>
              <span className="sr-only">{o.label}</span>
            </Chip>
          );
        })}
      </div>
    </ActionMenuGroup>
  );
}

function ToggleChip({
  label,
  shown = label,
  narrow,
  icon,
  tooltip,
  on,
  onToggle,
}: {
  label: string;
  /** A shorter word on the chip; its name stays `label`, which starts with it (WCAG 2.5.3). */
  shown?: string;
  /** The words where the chips' container is under 19rem (the 320px sidebar). */
  narrow?: string;
  icon: ReactNode;
  tooltip: string;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <WithTooltip label={tooltip}>
      <Chip
        on={on}
        icon={icon}
        aria-pressed={on}
        aria-label={shown === label && !narrow ? undefined : label}
        onClick={onToggle}
      >
        {narrow ? (
          <>
            <span className="@max-[19rem]:hidden">{shown}</span>
            <span className="hidden @max-[19rem]:inline">{narrow}</span>
          </>
        ) : (
          shown
        )}
      </Chip>
    </WithTooltip>
  );
}

function MultiChip<T extends string | number>({
  label,
  icon,
  tooltip,
  picked,
  options,
  onToggle,
  format = String,
  shown,
  many,
  heading,
  done,
  onOpenChange,
}: {
  label: string;
  icon: ReactNode;
  tooltip: string;
  picked: readonly T[];
  options: readonly PickOption<T>[];
  onToggle: (value: T) => void;
  /** A pick as its accessible name says it ("400s", "5+"). */
  format?: (value: T) => string;
  /** One or two picks as the chip says them, if not joined by ", ". */
  shown?: (picks: readonly string[]) => string;
  /** Three picks or more, counted: "3 levels". */
  many: string;
  heading?: string;
  done: string;
  onOpenChange?: (open: boolean) => void;
}) {
  const active = picked.length > 0;
  const ordered = options
    .map((o) => o.value)
    .filter((v) => picked.includes(v))
    .map(format);
  // Its label while off; on, what it picked (docs/RULES.md): one or
  // two by name, more counted, so a chip never grows past a few words.
  const words = !active
    ? label
    : ordered.length > 2
      ? `${ordered.length} ${many}`
      : (shown ?? ((p) => p.join(", ")))(ordered);
  // While its menu is open the chip keeps the words and the width it opened
  // with, and turns on (its check) at once: the menu's row says what was
  // picked. Its words become the picks as the menu closes, the row
  // rewrapping with them in one step while nothing is under the pointer
  // (new words that widened it moved the row
  // under the open menu, round 12; words cut to "2 cred…" to keep its
  // width, round 13, read as broken). docs/RULES.md.
  const chip = useRef<HTMLButtonElement>(null);
  const [held, setHeld] = useState<{ words: string; width: number } | null>(
    null,
  );
  return (
    <ActionMenu
      title={label}
      tooltip={tooltip}
      className="min-w-[200px]"
      done={done}
      onOpenChange={(open) => {
        const width = chip.current?.getBoundingClientRect().width;
        setHeld(open && width !== undefined ? { words, width } : null);
        onOpenChange?.(open);
      }}
      trigger={
        <Chip
          ref={chip}
          on={active}
          icon={icon}
          aria-label={active ? `${label}: ${ordered.join(", ")}` : label}
          data-held={held === null ? undefined : ""}
          style={held === null ? undefined : { width: held.width }}
        >
          {held?.words ?? words}
          {/* The chip's end tightens around its end icon. */}
          <ChevronDown data-icon="inline-end" aria-hidden="true" />
        </Chip>
      }
    >
      <Picks
        heading={heading}
        options={options}
        picked={picked}
        onToggle={onToggle}
      />
    </ActionMenu>
  );
}

/** A credits option in its menu. */
const creditOptionWords = (n: number) =>
  n === CREDIT_OPTIONS.at(-1)
    ? `${n} or more credits`
    : `${n} credit${n === 1 ? "" : "s"}`;
/** A credits pick as its chip and its name say it: "3", "5+". */
const creditWords = (n: number) =>
  n === CREDIT_OPTIONS.at(-1) ? `${n}+` : String(n);
/** A level pick: "400s". */
const levelWords = (n: number) => `${n}s`;
/** Credits on their chip: "3 credits", "1 credit", "3, 5+ credits". */
const creditChipWords = (picks: readonly string[]) =>
  `${picks.join(", ")} ${picks.length === 1 && picks[0] === "1" ? "credit" : "credits"}`;
