import { cn } from "cn";
import { ChevronDown } from "lucide-react";
import { type ReactNode, useId, useMemo, useState } from "react";
import { EasternMark } from "~/components/eastern-mark";
import { moreFiltersChanged } from "~/core/generate/draft";
import {
  preferenceMark,
  preferenceOf,
  rankByFor,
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
import {
  ActionMenu,
  ActionMenuCheckboxItem,
  ActionMenuGroup,
} from "~/ui/action-menu";
import { Collapse } from "~/ui/collapse";
import { Input } from "~/ui/input";
import { RADIUS } from "~/ui/radius";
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
  PREFERENCE_AXES,
  PREFERENCE_LABELS,
  PREFERENCE_TIPS,
  PREFERENCE_UNKNOWN,
  START_OPTIONS,
  WEEKDAYS,
} from "./filter-words";

// Generate's form, below the courses (SPEC §3.9; PRODUCT-MODEL
// /schedule/generate): Filters as a list of settings, a label at the left
// and its control at the right, the way a settings page reads. The three
// most used show; More filters opens the rest on a click. Then Prefer: one
// select for what puts the plans in order, which the results keep above
// their list so changing it re-ranks them in place. Hovering or focusing a
// control (or holding it, on a phone) opens a card with how the plans on
// screen spread out on what it looks at (./chip-card).

type Counts = ReadonlyMap<Relaxable, FilterCount> | null;

const ANY = "any";

/** Every setting's field, one width, so they share both edges. */
export const SETTING_FIELD = "tnum w-36";

/**
 * One setting: its label, a muted line under it (what it took out, or why
 * it can't be used yet), and its control at the right.
 */
export function SettingRow({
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
        "flex min-h-9 items-center gap-3 py-1 max-md:min-h-11",
        disabled && "opacity-50",
      )}
    >
      <div className="min-w-0 flex-1">
        {/* Its cursor follows its control's: not-allowed while that's
            disabled (styles.css, `[data-disabled]`). */}
        <label
          htmlFor={htmlFor}
          data-disabled={disabled ? "" : undefined}
          className="block text-sm"
        >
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

/** "Hides 38 schedules" under a filter that's on, from the last run. */
function hiddenNote(count: FilterCount | undefined): string | null {
  const n = countText(count);
  return n ? `${n.charAt(0).toUpperCase()}${n.slice(1)} schedules` : null;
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
  const id = useId();
  return (
    <SettingRow label={label} htmlFor={id} note={on ? hiddenNote(count) : null}>
      <Select
        value={value === null ? ANY : String(value)}
        onValueChange={(v) => onChange(v === ANY ? null : Number(v))}
      >
        <WithTooltip label={on ? `${countTip(count)}${tip}` : tip} card={card}>
          <SelectTrigger
            id={id}
            size="sm"
            aria-label={`No classes ${word}: ${on ? formatTime(value) : "any time"}`}
            className={SETTING_FIELD}
          >
            <span className={cn(!on && "text-muted")}>
              {on ? formatTime(value) : "Any time"}
              {on ? <EasternMark /> : null}
            </span>
          </SelectTrigger>
        </WithTooltip>
        <SelectContent align="end">
          <SelectItem value={ANY}>Any time</SelectItem>
          {options.map((m) => (
            <SelectItem key={m} value={String(m)}>
              <span className="tnum">
                {formatTime(m)}
                <EasternMark />
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </SettingRow>
  );
}

/** The select's look (~/ui/select, `sm`) on a menu's trigger, for a choice of several. */
const SELECT_LOOK = cn(
  "flex h-7 items-center justify-between gap-1.5 whitespace-nowrap border border-hairline bg-bg px-2.5 text-sm outline-hidden transition-colors hover:border-hairline-strong hover:bg-hover-weak focus-ring aria-expanded:bg-hover-weak max-md:hit max-md:h-9",
  RADIUS.control,
  "w-36",
);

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
    ? `Only schedules with no class on ${sortDays(days)
        .map((d) => `${DAY_LONG_NAMES[d]}s`)
        .join(" or ")}`
    : "Only schedules that keep the days you pick free";
  const id = useId();
  return (
    <SettingRow
      label="Days off"
      htmlFor={id}
      note={on ? hiddenNote(count) : null}
    >
      <ActionMenu
        title="No classes on"
        tooltip={on ? `${countTip(count)}${tip}` : tip}
        tooltipCard={card}
        align="end"
        className="min-w-[160px]"
        trigger={
          <button
            id={id}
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
      <div className="flex w-36 items-center gap-1.5 text-sm">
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
            className="tnum h-7 flex-1 px-1 text-center md:h-7"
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
            className="tnum h-7 flex-1 px-1 text-center md:h-7"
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
    // The whole row is its tooltip's trigger: its label presses the switch,
    // so hovering the words says what it does too, not just the switch. A disabled switch gets no pointer events; the row
    // still keeps the tooltip. It sits beside the switch, centred on it:
    // above or below the row it lay over "Days off" or "More filters"
    // (docs/RULES.md §7).
    <WithTooltip
      label={checked ? `${countTip(count)}${tip}` : tip}
      card={card}
      anchor="[role=switch]"
    >
      <div>
        <SettingRow
          label={label}
          htmlFor={id}
          disabled={disabled}
          note={note ?? (checked ? hiddenNote(count) : null)}
        >
          <Switch
            id={id}
            checked={checked}
            unavailable={disabled}
            disabled={disabled}
            onCheckedChange={onChange}
          />
        </SettingRow>
      </div>
    </WithTooltip>
  );
}

/** What takes plans out, as settings: one row each, the rarer ones folded. */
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
  const [more, setMore] = useState(false);
  const moreId = useId();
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
  const changed = moreFiltersChanged(mustHaves, blocks).length;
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
            ? "Only schedules with no class before a time you pick"
            : `Only schedules with no class before ${formatTime(mustHaves.earliestStart)}`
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
      <DaysOffSetting
        days={mustHaves.daysOff}
        count={count("days-off")}
        card={cardFor("days-off", mustHaves.daysOff.length > 0, {
          measure: "fewer-days",
          axis: "Days on campus",
        })}
        onChange={(daysOff) => set({ daysOff }, "days-off", daysOff.length > 0)}
      />
      <SwitchSetting
        label="Only open seats"
        checked={mustHaves.openSeatsOnly}
        // One line, short enough to sit left of its switch clear of the
        // row's own label (docs/RULES.md §7).
        tip="Every section has a seat open"
        count={count("open-seats-only")}
        card={cardFor("open-seats-only", mustHaves.openSeatsOnly, {
          measure: "safest-seats",
          axis: "Open seats in the tightest section",
          unknown: "with no seat counts",
        })}
        onChange={(on) => set({ openSeatsOnly: on }, "open-seats-only", on)}
      />
      {/* No tooltip: "More filters" says what it does (docs/RULES.md §7),
          and between two rows of controls one had nowhere to go. */}
      <button
        type="button"
        aria-expanded={more}
        aria-controls={moreId}
        onClick={() => setMore((open) => !open)}
        className={cn(
          "focus-ring -mx-2 flex min-h-9 items-center gap-1.5 px-2 text-left text-muted text-sm transition-colors hover:bg-hover hover:text-fg max-md:min-h-11",
          RADIUS.row,
        )}
      >
        <span>More filters</span>
        {changed > 0 ? (
          <span className="tnum text-xs">· {changed} changed</span>
        ) : null}
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "ml-auto size-4 shrink-0 transition-transform duration-(--dur-slow) ease-out",
            more && "rotate-180",
          )}
        />
      </button>
      <div id={moreId}>
        {/* The settings' fields keep their focus rings: the fold clips 8px out. */}
        <Collapse open={more} speed="slow" className="-mx-2 flex flex-col px-2">
          <TimeSetting
            label="No classes after"
            word="after"
            value={mustHaves.latestEnd}
            options={END_OPTIONS}
            tip={
              mustHaves.latestEnd === null
                ? "Only schedules with no class after a time you pick"
                : `Only schedules with no class after ${formatTime(mustHaves.latestEnd)}`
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
            label="Time to walk between classes"
            checked={mustHaves.enoughTravelTime}
            tip="Only schedules with time to get between classes, at the pace in your walk settings"
            count={count("enough-travel-time")}
            card={cardFor("enough-travel-time", mustHaves.enoughTravelTime)}
            onChange={(on) =>
              set({ enoughTravelTime: on }, "enough-travel-time", on)
            }
          />
          <SwitchSetting
            label={
              blocks
                ? `Keep my ${blockCount} blocks free`
                : "Keep my blocks free"
            }
            checked={mustHaves.respectBlocks && blocks}
            disabled={!blocks}
            note={blocks ? undefined : "Add a block in Courses first"}
            tip={
              blocks
                ? "Only schedules that keep classes out of the time you blocked off"
                : "You have no blocks this term. Add them in Courses."
            }
            count={count("respect-blocks")}
            card={cardFor("respect-blocks", mustHaves.respectBlocks && blocks)}
            onChange={(on) => set({ respectBlocks: on }, "respect-blocks", on)}
          />
        </Collapse>
      </div>
    </fieldset>
  );
}

/**
 * What puts plans in order: one choice of six (PRODUCT-MODEL
 * /schedule/generate). It replaced six chips that cycled off, on and
 * "counts double" (docs/decisions.md, "Generate ranks by one preference").
 * Its card charts how the plans on screen spread out on it.
 */
export function PreferSetting({
  rankBy,
  onChange,
  plans = null,
}: {
  rankBy: RankBy;
  onChange: (next: RankBy, factor: RankFactor) => void;
  plans?: readonly GeneratedPlan[] | null;
}) {
  const factor = preferenceOf(rankBy);
  const preferId = useId();
  const spread = useMemo(
    () => (plans ? planSpread(factor, plans) : null),
    [factor, plans],
  );
  const best = plans?.[0];
  const card = spread ? (
    <SpreadChart
      spread={spread}
      axis={PREFERENCE_AXES[factor]}
      topWords={
        best ? preferenceMark(factor, best.breakdown, best.stats).words : null
      }
      unknownWords={PREFERENCE_UNKNOWN[factor]}
      ranks
    />
  ) : undefined;
  return (
    <SettingRow label="Prefer" htmlFor={preferId}>
      <Select
        value={factor}
        onValueChange={(v) => {
          const next = RANK_FACTORS.find((f) => f === v);
          if (next && next !== factor) onChange(rankByFor(next), next);
        }}
      >
        <WithTooltip label={`${PREFERENCE_TIPS[factor]} first`} card={card}>
          <SelectTrigger
            id={preferId}
            size="sm"
            aria-label={`Prefer: ${PREFERENCE_LABELS[factor]}`}
            data-testid="gen-prefer"
            className={SETTING_FIELD}
          >
            <span>{PREFERENCE_LABELS[factor]}</span>
          </SelectTrigger>
        </WithTooltip>
        <SelectContent align="end">
          {RANK_FACTORS.map((f) => (
            <SelectItem key={f} value={f}>
              {PREFERENCE_LABELS[f]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </SettingRow>
  );
}
