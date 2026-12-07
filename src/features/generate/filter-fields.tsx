import { cn } from "cn";
import { ChevronDown } from "lucide-react";
import { type ReactNode, useId, useMemo } from "react";
import {
  nextLevel,
  preferenceLevels,
  preferenceMark,
  rankByFromLevels,
} from "~/core/generate/preferences";
import { RANK_FACTORS } from "~/core/generate/score";
import {
  filterRemoval,
  planSpread,
  type SpreadMeasure,
} from "~/core/generate/spread";
import type {
  Day,
  FilterCount,
  GeneratedPlan,
  MustHaves,
  RankBy,
  RankFactor,
  Relaxable,
} from "~/core/schema";
import { DAY_LONG_NAMES, formatTime, sortDays } from "~/core/time";
import { track } from "~/lib/analytics";
import {
  ActionMenu,
  ActionMenuCheckboxItem,
  ActionMenuGroup,
} from "~/ui/action-menu";
import { Input } from "~/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "~/ui/select";
import { Switch } from "~/ui/switch";
import { WithTooltip } from "~/ui/tooltip";
import { RemovalBar, SpreadChart } from "./chip-card";
import {
  countText,
  countTip,
  creditValue,
  daysOffLabel,
  END_OPTIONS,
  LEVEL_TIPS,
  LEVEL_WORDS,
  PREFERENCE_AXES,
  PREFERENCE_LABELS,
  PREFERENCE_TIPS,
  PREFERENCE_UNKNOWN,
  START_OPTIONS,
  WEEKDAYS,
} from "./chips";

// Generate's form, below the courses (SPEC §3.9): Filters as a list of
// settings, a label at the left and its control at the right, the way a
// settings page reads; then Rank by as a grid of toggles. Over the results
// the same choices are compact chips (./chips), where they re-rank in place.
// Two shapes for two jobs, each one style throughout.

type Counts = ReadonlyMap<Relaxable, FilterCount> | null;

const ANY = "any";

/**
 * One setting: its label, a muted line under it (what it took out, or why
 * it can't be used yet), and its control at the right.
 */
function SettingRow({
  label,
  note,
  htmlFor,
  disabled = false,
  children,
}: {
  label: string;
  note?: ReactNode;
  /** The control's id, so the label focuses it. */
  htmlFor?: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex min-h-11 items-center gap-3 py-1.5",
        disabled && "opacity-50",
      )}
    >
      <div className="min-w-0 flex-1">
        <label htmlFor={htmlFor} className="block text-sm">
          {label}
        </label>
        {note ? (
          <p className="tnum text-pretty text-muted text-xs">{note}</p>
        ) : null}
      </div>
      {children}
    </div>
  );
}

/** "Hides 38 plans" under a filter that's on, from the last run. */
function hiddenNote(count: FilterCount | undefined): string | null {
  const n = countText(count);
  return n ? `${n.charAt(0).toUpperCase()}${n.slice(1)} plans` : null;
}

function TimeSetting({
  label,
  value,
  options,
  word,
  tip,
  count,
  card,
  onChange,
}: {
  label: string;
  value: number | null;
  options: readonly number[];
  /** "before" or "after", for the control's name. */
  word: string;
  tip: string;
  count: FilterCount | undefined;
  card: ReactNode;
  onChange: (value: number | null) => void;
}) {
  const on = value !== null;
  return (
    <SettingRow label={label} note={on ? hiddenNote(count) : null}>
      <Select
        value={value === null ? ANY : String(value)}
        onValueChange={(v) => onChange(v === ANY ? null : Number(v))}
      >
        <WithTooltip label={on ? `${countTip(count)}${tip}` : tip} card={card}>
          <SelectTrigger
            size="sm"
            aria-label={`No classes ${word}: ${on ? formatTime(value) : "any time"}`}
            className="tnum w-28"
          >
            <span className={cn(!on && "text-muted")}>
              {on ? formatTime(value) : "Any time"}
            </span>
          </SelectTrigger>
        </WithTooltip>
        <SelectContent align="end">
          <SelectItem value={ANY}>Any time</SelectItem>
          {options.map((m) => (
            <SelectItem key={m} value={String(m)}>
              <span className="tnum">{formatTime(m)}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </SettingRow>
  );
}

/** The select's look on a menu's trigger, for a choice of several. */
const SELECT_LOOK =
  "flex h-7 w-28 items-center justify-between gap-1.5 whitespace-nowrap rounded-2xl bg-input/50 px-2.5 text-sm outline-hidden transition-colors hover:bg-input/80 focus-visible:ring-3 focus-visible:ring-ring/30 aria-expanded:bg-input/80 max-md:hit max-md:h-9";

function DaysOffSetting({
  days,
  count,
  card,
  onChange,
}: {
  days: readonly Day[];
  count: FilterCount | undefined;
  card: ReactNode;
  onChange: (days: Day[]) => void;
}) {
  const on = days.length > 0;
  const value = on ? daysOffLabel(days).replace(/^No /, "") : "None";
  const tip = on
    ? `Only plans with no class on ${sortDays(days)
        .map((d) => `${DAY_LONG_NAMES[d]}s`)
        .join(" or ")}`
    : "Only plans that keep the days you pick free";
  return (
    <SettingRow label="Days off" note={on ? hiddenNote(count) : null}>
      <ActionMenu
        title="No classes on"
        tooltip={on ? `${countTip(count)}${tip}` : tip}
        tooltipCard={card}
        align="end"
        className="min-w-[160px]"
        trigger={
          <button
            type="button"
            aria-label={on ? `Days off: ${value}` : "Days off"}
            className={SELECT_LOOK}
          >
            <span className={cn("truncate", !on && "text-muted")}>{value}</span>
            <ChevronDown className="size-4 shrink-0 text-muted" />
          </button>
        }
      >
        <ActionMenuGroup label="No classes on">
          {WEEKDAYS.map((day) => (
            <ActionMenuCheckboxItem
              key={day}
              checked={days.includes(day)}
              onCheckedChange={() =>
                onChange(
                  days.includes(day)
                    ? days.filter((d) => d !== day)
                    : sortDays([...days, day]),
                )
              }
            >
              {DAY_LONG_NAMES[day]}
            </ActionMenuCheckboxItem>
          ))}
        </ActionMenuGroup>
      </ActionMenu>
    </SettingRow>
  );
}

function CreditsSetting({
  credits,
  count,
  onChange,
}: {
  credits: MustHaves["credits"];
  count: FilterCount | undefined;
  onChange: (credits: MustHaves["credits"]) => void;
}) {
  const on = credits.min !== null || credits.max !== null;
  const minId = useId();
  return (
    <SettingRow
      label="Credits"
      htmlFor={minId}
      note={on ? hiddenNote(count) : null}
    >
      <div className="flex items-center gap-1.5 text-sm">
        <WithTooltip label="At least this many credits">
          <Input
            id={minId}
            type="number"
            inputMode="decimal"
            min={0}
            max={30}
            aria-label="Fewest credits"
            placeholder="Any"
            value={credits.min ?? ""}
            onChange={(e) =>
              onChange({ ...credits, min: creditValue(e.target.value) })
            }
            className="tnum h-7 w-[3.25rem] px-2 text-center md:h-7"
          />
        </WithTooltip>
        <span className="text-muted">to</span>
        <WithTooltip label="At most this many credits">
          <Input
            type="number"
            inputMode="decimal"
            min={0}
            max={30}
            aria-label="Most credits"
            placeholder="Any"
            value={credits.max ?? ""}
            onChange={(e) =>
              onChange({ ...credits, max: creditValue(e.target.value) })
            }
            className="tnum h-7 w-[3.25rem] px-2 text-center md:h-7"
          />
        </WithTooltip>
      </div>
    </SettingRow>
  );
}

function SwitchSetting({
  label,
  checked,
  tip,
  note,
  count,
  card,
  disabled = false,
  onChange,
}: {
  label: string;
  checked: boolean;
  tip: string;
  /** Says why it can't be used yet; wins over the count. */
  note?: string;
  count: FilterCount | undefined;
  card: ReactNode;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <SettingRow
      label={label}
      htmlFor={id}
      disabled={disabled}
      note={note ?? (checked ? hiddenNote(count) : null)}
    >
      <WithTooltip
        label={checked ? `${countTip(count)}${tip}` : tip}
        card={card}
      >
        {/* A disabled switch gets no pointer events; the span keeps the tooltip. */}
        <span className="flex">
          <Switch
            id={id}
            checked={checked}
            unavailable={disabled}
            disabled={disabled}
            onCheckedChange={onChange}
          />
        </span>
      </WithTooltip>
    </SettingRow>
  );
}

/** What takes plans out, as settings: one row each. */
export function FilterFields({
  mustHaves,
  onChange,
  blockCount,
  counts,
  found = null,
  plans = null,
}: {
  mustHaves: MustHaves;
  onChange: (next: MustHaves, filter: Relaxable, on: boolean) => void;
  /** The term's blocks, for "Keep my blocks free". */
  blockCount: number;
  /** What each filter took out of the last run, while it's for these. */
  counts: Counts;
  found?: number | null;
  plans?: readonly GeneratedPlan[] | null;
}) {
  const set = (patch: Partial<MustHaves>, filter: Relaxable, on: boolean) =>
    onChange({ ...mustHaves, ...patch }, filter, on);
  const count = (c: Relaxable) => counts?.get(c);
  const cardFor = (
    filter: Relaxable,
    on: boolean,
    off?: { measure: SpreadMeasure; axis: string; unknown?: string },
  ): ReactNode => {
    if (on) {
      const n = count(filter);
      return n && found !== null ? (
        <RemovalBar removal={filterRemoval(n, found)} />
      ) : undefined;
    }
    const spread = off && plans ? planSpread(off.measure, plans) : null;
    return off && spread ? (
      <SpreadChart spread={spread} axis={off.axis} unknownWords={off.unknown} />
    ) : undefined;
  };
  const blocks = blockCount > 0;
  return (
    <fieldset
      aria-label="Filters"
      data-testid="gen-filters"
      className="m-0 flex min-w-0 flex-col border-0 p-0"
    >
      <TimeSetting
        label="No classes before"
        word="before"
        value={mustHaves.earliestStart}
        options={START_OPTIONS}
        tip={
          mustHaves.earliestStart === null
            ? "Only plans with no class before a time you pick"
            : `Only plans with no class before ${formatTime(mustHaves.earliestStart)}`
        }
        count={count("earliest-start")}
        card={cardFor("earliest-start", mustHaves.earliestStart !== null, {
          measure: "first-class",
          axis: "First class of the week",
          unknown: "with nothing at a set time",
        })}
        onChange={(earliestStart) =>
          set({ earliestStart }, "earliest-start", earliestStart !== null)
        }
      />
      <TimeSetting
        label="No classes after"
        word="after"
        value={mustHaves.latestEnd}
        options={END_OPTIONS}
        tip={
          mustHaves.latestEnd === null
            ? "Only plans with no class after a time you pick"
            : `Only plans with no class after ${formatTime(mustHaves.latestEnd)}`
        }
        count={count("latest-end")}
        card={cardFor("latest-end", mustHaves.latestEnd !== null, {
          measure: "last-class",
          axis: "Last class of the week ends",
          unknown: "with nothing at a set time",
        })}
        onChange={(latestEnd) =>
          set({ latestEnd }, "latest-end", latestEnd !== null)
        }
      />
      <DaysOffSetting
        days={mustHaves.daysOff}
        count={count("days-off")}
        card={cardFor("days-off", mustHaves.daysOff.length > 0, {
          measure: "fewer-days",
          axis: "Days on campus",
        })}
        onChange={(daysOff) => set({ daysOff }, "days-off", daysOff.length > 0)}
      />
      <CreditsSetting
        credits={mustHaves.credits}
        count={count("credits")}
        onChange={(credits) =>
          set(
            { credits },
            "credits",
            credits.min !== null || credits.max !== null,
          )
        }
      />
      <SwitchSetting
        label="Only open seats"
        checked={mustHaves.openSeatsOnly}
        tip="Only plans where every section has a seat open"
        count={count("open-seats-only")}
        card={cardFor("open-seats-only", mustHaves.openSeatsOnly, {
          measure: "safest-seats",
          axis: "Open seats in the tightest section",
          unknown: "with no seat counts",
        })}
        onChange={(on) => set({ openSeatsOnly: on }, "open-seats-only", on)}
      />
      <SwitchSetting
        label="Time to walk between classes"
        checked={mustHaves.enoughTravelTime}
        tip="Only plans with time to get between classes, at your pace in Travel"
        count={count("enough-travel-time")}
        card={cardFor("enough-travel-time", mustHaves.enoughTravelTime)}
        onChange={(on) =>
          set({ enoughTravelTime: on }, "enough-travel-time", on)
        }
      />
      <SwitchSetting
        label={
          blocks ? `Keep my ${blockCount} blocks free` : "Keep my blocks free"
        }
        checked={mustHaves.respectBlocks && blocks}
        disabled={!blocks}
        note={blocks ? undefined : "Add a block in Blocks first"}
        tip={
          blocks
            ? "Only plans that keep classes out of the time you blocked off"
            : "You have no blocks this term. Add them in Blocks."
        }
        count={count("respect-blocks")}
        card={cardFor("respect-blocks", mustHaves.respectBlocks && blocks)}
        onChange={(on) => set({ respectBlocks: on }, "respect-blocks", on)}
      />
    </fieldset>
  );
}

/**
 * What puts plans in order: a toggle per factor in an even grid, off, on, or
 * counted double (a "2×" on it). Selected is the kit's soft gray, never the
 * inverted fill (docs/decisions.md, "Base UI for every primitive").
 */
export function PreferenceToggles({
  rankBy,
  onChange,
  plans = null,
}: {
  rankBy: RankBy;
  onChange: (next: RankBy) => void;
  plans?: readonly GeneratedPlan[] | null;
}) {
  const levels = preferenceLevels(rankBy);
  const spreads = useMemo(
    () => new Map(RANK_FACTORS.map((f) => [f, plans && planSpread(f, plans)])),
    [plans],
  );
  const best = plans?.[0];
  const cardFor = (f: RankFactor) => {
    const spread = spreads.get(f);
    return spread ? (
      <SpreadChart
        spread={spread}
        axis={PREFERENCE_AXES[f]}
        topWords={
          best ? preferenceMark(f, best.breakdown, best.stats).words : null
        }
        unknownWords={PREFERENCE_UNKNOWN[f]}
        ranks
      />
    ) : undefined;
  };
  return (
    <fieldset
      aria-label="Preferences"
      data-testid="gen-preferences"
      className="m-0 grid min-w-0 grid-cols-2 gap-1.5 border-0 p-0"
    >
      {RANK_FACTORS.map((f) => {
        const level = levels[f];
        return (
          <WithTooltip
            key={f}
            label={`${PREFERENCE_TIPS[f]}. ${LEVEL_TIPS[level]}`}
            card={cardFor(f)}
          >
            <button
              type="button"
              aria-pressed={level > 0}
              aria-label={`${PREFERENCE_LABELS[f]}: ${LEVEL_WORDS[level]}`}
              data-level={level}
              onClick={() => {
                const next = nextLevel(level);
                onChange(rankByFromLevels({ ...levels, [f]: next }));
                track("generate_preference_changed", {
                  factor: f,
                  level: next,
                });
              }}
              className={cn(
                "flex h-8 min-w-0 items-center justify-between gap-1 rounded-2xl border px-3 text-left text-sm outline-hidden transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 max-md:h-11",
                level > 0
                  ? "border-transparent bg-accent-soft font-medium text-fg hover:bg-hover"
                  : "border-hairline text-muted hover:bg-hover hover:text-fg",
              )}
            >
              <span className="truncate">{PREFERENCE_LABELS[f]}</span>
              {level === 2 ? (
                <span
                  aria-hidden="true"
                  className="tnum rounded-full bg-bg px-1.5 font-medium text-xs"
                >
                  2×
                </span>
              ) : null}
            </button>
          </WithTooltip>
        );
      })}
    </fieldset>
  );
}
