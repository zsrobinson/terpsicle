import { cn } from "cn";
import { Accessibility } from "lucide-react";
import { type ReactNode, useId } from "react";
import {
  type ExtraMinutes,
  FEET_PER_MINUTE_PER_MPH,
  PACE_MPH,
  type Pace,
  type TravelSettings,
} from "~/core/schema";
import { RADIUS } from "~/ui/radius";
import { Switch } from "~/ui/switch";
import { WithTooltip } from "~/ui/tooltip";
import { setAccessible, setExtraMinutes, setPace } from "./actions";

// Pace, Accessible routes and extra time per trip (SPEC §3.7), in the
// Travel tab and on Settings › Travel times. Every change applies at once:
// the calendar's pills and the list below update as you click.

const PACES: readonly { pace: Pace; label: string }[] = [
  { pace: "slower", label: "Slower" },
  { pace: "typical", label: "Typical" },
  { pace: "faster", label: "Faster" },
];

const EXTRAS: readonly { minutes: ExtraMinutes; label: string; tip: string }[] =
  [
    { minutes: 0, label: "None", tip: "No extra time" },
    {
      minutes: 2,
      label: "+2 min",
      tip: "Add 2 min to every trip, for stairs, crowds or finding the room",
    },
    {
      minutes: 5,
      label: "+5 min",
      tip: "Add 5 min to every trip, for stairs, crowds or finding the room",
    },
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
      <Field label="Your pace" labelId={`${id}-pace`}>
        <fieldset
          aria-labelledby={`${id}-pace`}
          className={cn(
            "grid grid-cols-3 gap-0.5 border border-hairline bg-panel p-0.5",
            RADIUS.control,
          )}
        >
          {PACES.map(({ pace, label }) => {
            const mph = PACE_MPH[pace];
            const on = travel.pace === pace;
            return (
              <WithTooltip
                key={pace}
                label={`Walk at ${mph.toFixed(1)} mph (${mph * FEET_PER_MINUTE_PER_MPH} ft a minute)`}
              >
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={`${label}, ${mph.toFixed(1)} mph`}
                  onClick={() => setPace(pace)}
                  className={cn(
                    "flex flex-col items-center py-1 transition-colors",
                    RADIUS.control,
                    on
                      ? "bg-raised text-fg shadow-xs ring-1 ring-hairline"
                      : "text-muted hover:text-fg",
                  )}
                >
                  <span className="text-sm">{label}</span>
                  <span className="tnum text-muted text-xs">
                    {mph.toFixed(1)} mph
                  </span>
                </button>
              </WithTooltip>
            );
          })}
        </fieldset>
      </Field>

      <WithTooltip
        label={
          travel.accessible
            ? "Use standard routes"
            : "Use UMD's accessible routes for every trip"
        }
      >
        <Switch
          checked={travel.accessible}
          onCheckedChange={setAccessible}
          className={cn(
            "-mx-2 items-start gap-3 px-2 py-1 hover:bg-hover",
            RADIUS.rowMulti,
          )}
        >
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 font-medium text-sm">
              <Accessibility size={13} aria-hidden />
              Accessible routes
            </span>
            <span className="mt-0.5 block text-muted text-xs">
              Ramps, elevators and accessible entrances, from UMD's campus map.
            </span>
          </span>
        </Switch>
      </WithTooltip>

      <Field label="Extra time per trip" labelId={`${id}-extra`}>
        <fieldset
          aria-labelledby={`${id}-extra`}
          className={cn(
            "grid grid-cols-3 gap-0.5 border border-hairline bg-panel p-0.5",
            RADIUS.control,
          )}
        >
          {EXTRAS.map(({ minutes, label, tip }) => {
            const on = travel.extraMinutes === minutes;
            return (
              <WithTooltip key={minutes} label={tip}>
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={minutes === 0 ? "No extra time" : label}
                  onClick={() => setExtraMinutes(minutes)}
                  className={cn(
                    "tnum h-7 text-xs transition-colors",
                    RADIUS.control,
                    on
                      ? "bg-raised text-fg shadow-xs ring-1 ring-hairline"
                      : "text-muted hover:text-fg",
                  )}
                >
                  {label}
                </button>
              </WithTooltip>
            );
          })}
        </fieldset>
      </Field>
    </div>
  );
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
      <div id={labelId} className="emph-label mb-1.5 text-xs">
        {label}
      </div>
      {children}
    </div>
  );
}
