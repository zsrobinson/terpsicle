import { cn } from "cn";
import { ChevronDown } from "lucide-react";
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
// sections, so no Fits my plan or Open seats.

export type FilterName =
  | "gen-eds"
  | "credits"
  | "fits"
  | "open-seats"
  | "level";

export const ALL_FILTERS: readonly FilterName[] = [
  "gen-eds",
  "credits",
  "fits",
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
      {show.includes("gen-eds") ? (
        <MultiChip
          label="Gen-eds"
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
          tooltip="Only courses worth these credits. Typing 3cr picks one too"
          picked={filters.credits}
          names
          format={(n) => (n === CREDIT_OPTIONS.at(-1) ? `${n}+` : String(n))}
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
      {show.includes("fits") ? (
        <ToggleChip
          label="Fits my plan"
          tooltip="Only courses with a section that fits your classes, blocks and travel time"
          on={filters.fitsMyPlan}
          onToggle={() =>
            change("fits", { ...filters, fitsMyPlan: !filters.fitsMyPlan })
          }
        />
      ) : null}
      {show.includes("open-seats") ? (
        <ToggleChip
          label="Open seats"
          shown="Open"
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
          tooltip="Only courses at these levels. Typing 400s picks one too"
          picked={filters.levels}
          names
          format={(n) => `${n}s`}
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
  tooltip,
  on,
  onToggle,
}: {
  label: string;
  /** A shorter word on the chip; its name stays `label`, which starts with it (WCAG 2.5.3). */
  shown?: string;
  tooltip: string;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <WithTooltip label={tooltip}>
      <Chip
        on={on}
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
  tooltip,
  picked,
  options,
  onToggle,
  format = String,
  names = false,
  heading,
}: {
  label: string;
  tooltip: string;
  picked: readonly T[];
  options: readonly { value: T; label: ReactNode }[];
  onToggle: (value: T) => void;
  format?: (value: T) => string;
  /**
   * Every pick is short ("400s", "5+"), so one pick is said on the chip
   * ("Level 400s"). Otherwise the chip only counts them ("Gen-eds 1").
   */
  names?: boolean;
  heading?: string;
}) {
  const active = picked.length > 0;
  const ordered = options
    .map((o) => o.value)
    .filter((v) => picked.includes(v))
    .map(format);
  // What it filters on, said on the chip (docs/RULES.md, R-C): the pick when
  // there's one and every pick is short ("Level 400s"), how many otherwise
  // ("Level 2", "Gen-eds 1").
  const words = (shown: readonly string[]) =>
    shown.length === 0
      ? label
      : names && shown.length === 1
        ? `${label} ${shown[0]}`
        : `${label} ${shown.length}`;
  const face = (text: string) => (
    <>
      <span className="tabular-nums">{text}</span>
      {/* Rhea's inline-end icon: the chip's end tightens around it. */}
      <ChevronDown data-icon="inline-end" aria-hidden="true" />
    </>
  );
  // The faces it can come to show are laid out unseen too, so a pick never
  // changes the chip's size (RULES R-C): each single pick if it names them,
  // and the largest count, whose digits are as wide as any smaller's.
  const all = options.map((o) => format(o.value));
  const faces = [
    ...(names ? all.map((one) => face(words([one]))) : []),
    face(words(all)),
  ];
  return (
    <ActionMenu
      title={label}
      tooltip={tooltip}
      className="max-h-80 min-w-[200px]"
      trigger={
        <Chip
          on={active}
          faces={faces}
          aria-label={active ? `${label}: ${ordered.join(", ")}` : label}
        >
          {face(words(ordered))}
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
