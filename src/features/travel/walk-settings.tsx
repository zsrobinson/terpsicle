import { PanelBody } from "~/components/panel";
import { usePlanConnections, useTravel } from "~/state/hooks";
import { HowEstimate } from "./how-estimate";
import { TravelSettingsForm } from "./travel-settings";

/**
 * Walk settings (`/schedule/walk-settings`, SPEC §3.7): your pace, Accessible
 * routes and extra time, with the math they go into, drilled in from
 * Problems' Walks or a connection. The calendar updates as you change them.
 */
export function WalkSettings() {
  const { travel } = useTravel();
  const connections = usePlanConnections();
  return (
    <PanelBody className="pb-6">
      <TravelSettingsForm travel={travel} />
      <HowEstimate connections={connections} travel={travel} />
    </PanelBody>
  );
}
