import { cn } from "cn";
import { Accessibility } from "lucide-react";
import { type ComponentProps, type ReactNode, useId } from "react";
import {
  type ExtraMinutes,
  FEET_PER_MINUTE_PER_MPH,
  PACE_MPH,
  type Pace,
  type TravelSettings,
} from "~/core/schema";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { RADIUS } from "~/ui/radius";
import { SegmentedControl } from "~/ui/segmented-control";
import { Switch } from "~/ui/switch";
import { setAccessible, setExtraMinutes, setPace } from "./actions";

// Pace, Accessible routes and extra time per trip (SPEC §3.7), in the
// Travel tab and on Settings › Travel times. Every change applies at once:
// the calendar's pills and the list below update as you click.

const PACES: readonly { pace: Pace; label: string }[] = [
  { pace: "slower", label: "Slower" },
  { pace: "typical", label: "Typical" },
  { pace: "faster", label: "Faster" },
];

const EXTRAS: readonly { minutes: ExtraMinutes; label: string }[] = [
  { minutes: 0, label: "None" },
  { minutes: 2, label: "+2 min" },
  { minutes: 5, label: "+5 min" },
];

export function TravelSettingsForm({
  travel,
  className,
}: {
  travel: TravelSettings;
  /** Settings' page sets it flush with its column; the Travel tab's panel insets it. */
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn("flex flex-col gap-3 px-4 pt-2", className)}>
      {/*
        The kit's segmented control, as every one is: concentric corners and
        one size of words (docs/RULES.md, C4, R3). The chosen pace's speed is
        said under it in words, never only in a tooltip (RULES K3).
      */}
      <Field label="Your pace" labelId={`${id}-pace`}>
        <SegmentedControl<Pace>
          label="Your pace"
          className="w-full"
          value={travel.pace}
          onValueChange={setPace}
          options={PACES.map(({ pace, label }) => {
            const mph = PACE_MPH[pace];
            return {
              value: pace,
              label,
              ariaLabel: `${label}, ${paceWords(mph)}`,
            };
          })}
        />
        <p className="mt-1.5 text-muted text-xs">
          {paceWords(PACE_MPH[travel.pace])},{" "}
          {PACE_MPH[travel.pace] * FEET_PER_MINUTE_PER_MPH} feet a minute
        </p>
      </Field>

      {/* No tooltip: its name and line say what it does (RULES K3). A row
          of its own, so a list of one: inset 8px with the row's corner and
          the gliding fill (RULES R2, M1; review r8: it had a fill of its
          own that faded). The pace and extra-time controls keep the kit's
          segment hover: a segmented control is Rhea's tabs (C4), as a
          menu's Theme row's segments only darken their words (M1). */}
      <div className={cn(GLIDE_GROUP, "-mx-2")}>
        <GlideFill />
        <Switch
          checked={travel.accessible}
          onCheckedChange={setAccessible}
          className={cn("w-full items-start gap-3 px-2 py-1", RADIUS.rowMulti)}
        >
          <span className="min-w-0 flex-1">
            {/* The fields' own label, so all three read as one size and
                weight (review round 13: this one was 14px beside their
                12px). */}
            <FieldLabel className="flex items-center gap-1.5">
              <Accessibility size={13} aria-hidden />
              Accessible routes
            </FieldLabel>
            <span className="mt-0.5 block text-muted text-xs">
              Ramps, elevators and accessible entrances, from UMD's campus map.
            </span>
          </span>
        </Switch>
      </div>

      <Field label="Extra time per trip" labelId={`${id}-extra`}>
        <SegmentedControl<`${ExtraMinutes}`>
          label="Extra time per trip"
          className="tnum w-full"
          value={`${travel.extraMinutes}`}
          onValueChange={(next) => {
            const pick = EXTRAS.find((e) => `${e.minutes}` === next);
            if (pick) setExtraMinutes(pick.minutes);
          }}
          options={EXTRAS.map(({ minutes, label }) => ({
            value: `${minutes}` as const,
            label,
            ...(minutes === 0 ? { ariaLabel: "No extra time" } : {}),
          }))}
        />
        {/* What it's for, in words under it as the pace's speed is, not in
            each segment's tooltip: between the field's label and "How?"
            one had nowhere to sit centred on its segment (RULES K3;
            review round 10). */}
        <p className="mt-1.5 text-muted text-xs">
          Added to every trip, for stairs, crowds or finding the room
        </p>
      </Field>
    </div>
  );
}

/** "3 mph walking", "2.5 mph walking". */
function paceWords(mph: number): string {
  return `${Number(mph.toFixed(1))} mph walking`;
}

function Field({
  label,
  labelId,
  children,
}: {
  label: string;
  labelId: string;
  children: ReactNode;
}) {
  return (
    <div>
      {/* `data-label`: a tooltip never covers it (docs/RULES.md, K3). */}
      <FieldLabel id={labelId} data-label="" className="mb-1.5 block">
        {label}
      </FieldLabel>
      {children}
    </div>
  );
}

/**
 * The one label every Travel setting has, the switch's name too
 * (docs/RULES.md, T3).
 */
function FieldLabel({
  className,
  children,
  ...props
}: ComponentProps<"span"> & { "data-label"?: string }) {
  return (
    <span
      data-travel-label=""
      className={cn("emph-label text-xs", className)}
      {...props}
    >
      {children}
    </span>
  );
}
