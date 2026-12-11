import { cn } from "cn";
import {
  Armchair,
  CalendarCheck,
  ChartNoAxesColumnIncreasing,
  ChevronDown,
  GraduationCap,
  Hash,
} from "lucide-react";
import type { ReactNode } from "react";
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
} from "./action-menu";
import { CHIP_ROWS, Chip } from "./chip";
import { WithTooltip } from "./tooltip";

// One line of chips under any course search box (SPEC §3.5): dropdowns and
// toggles, the kit's chips (./chip), selected while they're narrowing the
// results. A product shows the ones its data can answer: Plan has no
// sections, so no Fits my schedule or Open seats. Each has its own icon,
// which its check takes the place of while it's on, and says only its
// label: what it picked is in the search's summary line
// (`filterPickWords`), so a chip holds no room for words it isn't showing
// (docs/RULES.md, R-C).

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

export function FilterChips({
  filters,
  onChange,
  show = ALL_FILTERS,
}: {
  filters: SearchFilters;
  /** A chip changed: the new filters, and which chip. */
  onChange: (next: SearchFilters, name: FilterName) => void;
  show?: readonly FilterName[];
}) {
  const change = (name: FilterName, next: SearchFilters) =>
    onChange(next, name);
  return (
    // Under the search bar, wrapping onto a second line where they don't
    // fit (the 360px sidebar): every chip keeps its "on" width (RULES R-C),
    // so a toggle never rewraps the row or moves what's under it. Never a
    // sideways scroll, which hid the last chip behind a fade (QA S9).
    <div
      data-testid="search-filters"
      className={cn("flex flex-wrap items-center gap-x-1", CHIP_ROWS)}
    >
      {show.includes("fits") ? (
        <ToggleChip
          // Its whole name on the chip (the owner, round 7: "Fits my schedule").
          label="Fits my schedule"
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
        />
      ) : null}
      {show.includes("credits") ? (
        <MultiChip
          label="Credits"
          icon={<Hash />}
          tooltip="Only courses worth these credits. Typing 3cr picks one too"
          picked={filters.credits}
          format={creditWords}
          options={CREDIT_OPTIONS.map((n) => ({
            value: n,
            label:
              n === CREDIT_OPTIONS.at(-1)
                ? `${n} or more credits`
                : `${n} credit${n === 1 ? "" : "s"}`,
          }))}
          onToggle={(n) =>
            change("credits", {
              ...filters,
              credits: toggle(filters.credits, n),
            })
          }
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
          options={LEVEL_OPTIONS.map((n) => ({
            value: n,
            label: `${n}-level`,
          }))}
          onToggle={(n) =>
            change("level", { ...filters, levels: toggle(filters.levels, n) })
          }
        />
      ) : null}
    </div>
  );
}

function ToggleChip({
  label,
  shown = label,
  icon,
  tooltip,
  on,
  onToggle,
}: {
  label: string;
  /** A shorter word on the chip; its name stays `label`, which starts with it (WCAG 2.5.3). */
  shown?: string;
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
        aria-label={shown === label ? undefined : label}
        onClick={onToggle}
      >
        {shown}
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
  heading,
}: {
  label: string;
  icon: ReactNode;
  tooltip: string;
  picked: readonly T[];
  options: readonly { value: T; label: ReactNode }[];
  onToggle: (value: T) => void;
  /** A pick as its accessible name says it ("400s", "5+"). */
  format?: (value: T) => string;
  heading?: string;
}) {
  const active = picked.length > 0;
  const ordered = options
    .map((o) => o.value)
    .filter((v) => picked.includes(v))
    .map(format);
  // Its label alone, on or off (docs/RULES.md, R-C): its check says it's
  // narrowing, and its name, its menu and the search's summary line say to
  // what.
  return (
    <ActionMenu
      title={label}
      tooltip={tooltip}
      className="min-w-[200px]"
      trigger={
        <Chip
          on={active}
          icon={icon}
          aria-label={active ? `${label}: ${ordered.join(", ")}` : label}
        >
          {label}
          {/* Rhea's inline-end icon: the chip's end tightens around it. */}
          <ChevronDown data-icon="inline-end" aria-hidden="true" />
        </Chip>
      }
    >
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
    </ActionMenu>
  );
}

/** A credits pick as its chip's name and the summary say it: "3", "5+". */
const creditWords = (n: number) =>
  n === CREDIT_OPTIONS.at(-1) ? `${n}+` : String(n);
/** A level pick: "400s". */
const levelWords = (n: number) => `${n}s`;

/** `picked`, in its menu's order, as its chip's name says them. */
function pickWords<T>(
  options: readonly T[],
  picked: readonly T[],
  format: (v: T) => string,
): string {
  return options
    .filter((o) => picked.includes(o))
    .map(format)
    .join(", ");
}

/**
 * Every filter that's on, for the search's summary line, in the chips' own
 * words and order: "Fits my schedule", "Gen-eds: DSNS, DSHU", "Level:
 * 100s", "Open seats". The chips say only their labels; the line names
 * them ("Level 1" beside a chip that says "Level" named neither; review
 * round 9).
 */
export function filterPickWords(
  filters: SearchFilters,
  show: readonly FilterName[] = ALL_FILTERS,
): string[] {
  const words: Record<FilterName, string | null> = {
    fits: filters.fitsMyPlan ? "Fits my schedule" : null,
    "gen-eds":
      filters.genEds.length > 0
        ? `Gen-eds: ${pickWords(GEN_EDS, filters.genEds, String)}`
        : null,
    credits:
      filters.credits.length > 0
        ? `Credits: ${pickWords(CREDIT_OPTIONS, filters.credits, creditWords)}`
        : null,
    "open-seats": filters.openSeats ? "Open seats" : null,
    level:
      filters.levels.length > 0
        ? `Level: ${pickWords(LEVEL_OPTIONS, filters.levels, levelWords)}`
        : null,
  };
  return ALL_FILTERS.flatMap((name) => {
    const w = words[name];
    return w && show.includes(name) ? [w] : [];
  });
}
