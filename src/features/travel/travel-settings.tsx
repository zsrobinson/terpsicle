import { cn } from "cn";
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

// Pace, Accessible routes and extra time per trip (SPEC §3.7), in Walk
// settings and on Settings › Travel times. Every change applies at once: the
// calendar's pills update as you click.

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
  /** Settings' page sets it flush with its column; Walk settings' panel insets it. */
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn("flex flex-col gap-6 px-4 pt-4", className)}>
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

      {/* A list of one, so its hover is a row's. */}
      <div className={cn(GLIDE_GROUP, "-mx-2 -my-1")}>
        <GlideFill />
        <Switch
          checked={travel.accessible}
          onCheckedChange={setAccessible}
          className={cn("w-full items-start gap-3 px-2 py-1", RADIUS.row)}
        >
          <span className="min-w-0 flex-1 text-sm">
            <FieldLabel>Accessible routes</FieldLabel>
            <span className="mt-0.5 block text-muted text-xs">
              Ramps, elevators and accessible entrances, from UMD's campus map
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
      {/* `data-label`: a tooltip never covers it (docs/RULES.md §7). */}
      <FieldLabel id={labelId} data-label="" className="mb-1.5 block">
        {label}
      </FieldLabel>
      {children}
    </div>
  );
}

/** The one label every walk setting has, the switch's name too. */
function FieldLabel({
  className,
  children,
  ...props
}: ComponentProps<"span"> & { "data-label"?: string }) {
  return (
    <span
      data-travel-label=""
      className={cn("emph-label text-sm", className)}
      {...props}
    >
      {children}
    </span>
  );
}
